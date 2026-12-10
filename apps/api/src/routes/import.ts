import { FastifyPluginAsync } from "fastify";

export const importRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /import/products — bulk upload products from a CSV file
  // Expected columns (header row required):
  //   title, description, price, comparePrice, sku, category, imageUrl, status
  // Returns { created, skipped, errors[] }
  fastify.post("/products", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    // Accept raw CSV body (Content-Type: text/csv) or multipart (file field "csv")
    let csvText: string;
    const ct = request.headers["content-type"] ?? "";
    if (ct.includes("text/csv") || ct.includes("text/plain")) {
      csvText = request.body as string;
    } else if (ct.includes("multipart/form-data")) {
      const data = await (request as any).file();
      if (!data) return reply.code(400).send({ ok: false, error: "No file uploaded" });
      const chunks: Buffer[] = [];
      for await (const chunk of data.file as AsyncIterable<Buffer>) chunks.push(chunk);
      csvText = Buffer.concat(chunks).toString("utf-8");
    } else {
      return reply.code(400).send({ ok: false, error: "Send CSV as text/csv body or multipart file field 'csv'" });
    }

    const lines = csvText.trim().split(/\r?\n/);
    if (lines.length < 2) return reply.code(400).send({ ok: false, error: "CSV must have a header row and at least one data row" });

    const header = (lines[0] ?? "").split(",").map((h) => h.trim().toLowerCase().replace(/[^a-z]+/g, ""));
    const idx = (col: string) => header.indexOf(col);

    if (idx("title") === -1 || idx("price") === -1) {
      return reply.code(400).send({ ok: false, error: "CSV must have 'title' and 'price' columns" });
    }

    let created = 0, skipped = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const raw = (lines[i] ?? "").trim();
      if (!raw) continue;

      const cells = parseCSVRow(raw);

      const title = cells[idx("title")]?.trim() ?? "";
      const rawPrice = Number(cells[idx("price")]?.replace(/[^0-9.]/g, "") ?? "0");

      if (!title || isNaN(rawPrice) || rawPrice <= 0) {
        errors.push({ row: i + 1, message: `Missing title or invalid price: "${raw.slice(0, 60)}"` });
        skipped++;
        continue;
      }

      const handle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80);
      const status = (cells[idx("status")]?.trim().toUpperCase() ?? "DRAFT") as "DRAFT" | "ACTIVE";
      const imageUrl = cells[idx("imageurl")]?.trim();
      const compareAtRaw = idx("compareprice") >= 0 ? (Number(cells[idx("compareprice")]?.replace(/[^0-9.]/g, "")) || null) : null;

      try {
        const existing = await fastify.db.product.findFirst({ where: { storeId: store.id, handle } });
        if (existing) { skipped++; continue; }

        await fastify.db.product.create({
          data: {
            storeId:     store.id,
            title,
            handle,
            description: cells[idx("description")]?.trim() || null,
            price:       rawPrice,
            compareAt:   compareAtRaw,
            category:    cells[idx("category")]?.trim() || null,
            images:      imageUrl ? [{ url: imageUrl, alt: title, position: 0 }] : [],
            status:      (["ACTIVE", "DRAFT", "ARCHIVED"] as string[]).includes(status) ? status : "DRAFT",
            sourceType:  "csv",
          },
        });
        created++;
      } catch (err) {
        errors.push({ row: i + 1, message: err instanceof Error ? err.message : "Unknown error" });
        skipped++;
      }
    }

    return reply.send({ ok: true, data: { created, skipped, errors } });
  });

  // GET /import/instagram?url=https://www.instagram.com/p/shortcode/
  // Server-side scrape of OG meta tags from a public Instagram post.
  fastify.get("/instagram", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { url } = request.query as { url?: string };

    if (!url) throw fastify.httpErrors.badRequest("url query param required");

    const isInstagram = /instagram\.com\/(p|reel|tv)\/[A-Za-z0-9_-]+/.test(url);
    if (!isInstagram) throw fastify.httpErrors.badRequest("Not a valid Instagram post URL");

    let html: string;
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.5",
          "Accept-Encoding": "identity",
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      html = await res.text();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(422).send({ ok: false, error: `Could not fetch post: ${msg}` });
    }

    const meta = (property: string): string => {
      const m =
        html.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, "i")) ??
        html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${property}"`, "i"));
      return m ? decodeHtmlEntities(m[1] ?? "") : "";
    };

    const rawDescription = meta("og:description");
    const imageUrl = meta("og:image");

    const lines = rawDescription.split("\n").map((l) => l.trim()).filter(Boolean);
    const title = lines[0]?.replace(/^[^a-zA-Z0-9₹ऀ-ॿ]+/, "").slice(0, 120) ?? "";
    const description = lines.slice(0, 4).join(" ").replace(/#\S+/g, "").replace(/\s+/g, " ").trim();

    return reply.send({
      ok: true,
      data: { title, description, imageUrl, sourceUrl: url, sourceType: "instagram" },
    });
  });

  // GET /import/marketplace?url=<amazon|flipkart|meesho listing URL>
  // Scrapes OG meta + JSON-LD for product title, description, price, image.
  // Returns { title, description, price, imageUrl, sourceUrl, sourceType }
  fastify.get("/marketplace", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { url } = request.query as { url?: string };
    if (!url) return reply.code(400).send({ ok: false, error: "url query param required" });

    const isMarketplace = /amazon\.(in|com)|flipkart\.com|meesho\.com/.test(url);
    if (!isMarketplace) {
      return reply.code(400).send({ ok: false, error: "URL must be from Amazon, Flipkart, or Meesho" });
    }

    let html: string;
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-IN,en;q=0.9",
          "Accept-Encoding": "identity",
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      html = await res.text();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(422).send({ ok: false, error: `Could not fetch page: ${msg}` });
    }

    const meta = (prop: string) => {
      const m =
        html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, "i")) ??
        html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${prop}"`, "i"));
      return m ? decodeHtmlEntities(m[1] ?? "") : "";
    };

    const rawTitle = meta("og:title") || meta("twitter:title");
    const rawDesc  = meta("og:description") || meta("twitter:description");
    const imageUrl = meta("og:image") || meta("twitter:image");

    // Try JSON-LD for structured price
    let price: number | null = null;
    const jsonLdMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
    if (jsonLdMatch) {
      try {
        const ld = JSON.parse(jsonLdMatch[1] ?? "{}") as Record<string, unknown>;
        const offers = ld["offers"] as Record<string, unknown> | undefined;
        if (typeof offers?.price === "number") price = offers.price;
        else if (typeof offers?.price === "string") price = parseFloat(offers.price) || null;
      } catch { /* ignore */ }
    }
    if (!price) {
      const priceStr = meta("og:price:amount") || meta("product:price:amount");
      if (priceStr) price = parseFloat(priceStr.replace(/[^0-9.]/g, "")) || null;
    }

    const title = rawTitle
      .replace(/\s*[-|]\s*(Amazon\.in|Amazon\.com|Flipkart|Meesho|Buy Online|Shop Online|Online Shopping).*$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 150);

    const description = rawDesc
      .replace(/<[^>]+>/g, "")
      .replace(/\s{2,}/g, " ")
      .split(/[.!?]/)
      .slice(0, 3)
      .join(". ")
      .trim()
      .slice(0, 500);

    const sourceType = /amazon/.test(url) ? "amazon" : /flipkart/.test(url) ? "flipkart" : "meesho";

    return reply.send({
      ok: true,
      data: { title, description, price, imageUrl, sourceUrl: url, sourceType },
    });
  });
};

function parseCSVRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "", inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuote = !inQuote;
    } else if (ch === "," && !inQuote) {
      cells.push(cur); cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}
