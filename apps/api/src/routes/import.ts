import { FastifyPluginAsync } from "fastify";

export const importRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /import/instagram?url=https://www.instagram.com/p/shortcode/
  // Server-side scrape of OG meta tags from a public Instagram post.
  // Returns { title, description, imageUrl } pre-filled from the post caption and image.
  fastify.get("/instagram", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { url } = request.query as { url?: string };

    if (!url) throw fastify.httpErrors.badRequest("url query param required");

    // Validate it looks like an Instagram post URL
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
      // Match both property= and name= variants, content can be before or after
      const m =
        html.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, "i")) ??
        html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${property}"`, "i"));
      return m ? decodeHtmlEntities(m[1] ?? "") : "";
    };

    const rawDescription = meta("og:description");
    const imageUrl = meta("og:image");

    // Caption is usually the first line; rest is hashtags/emoji clutter
    const lines = rawDescription.split("\n").map((l) => l.trim()).filter(Boolean);
    const title = lines[0]?.replace(/^[^a-zA-Z0-9₹ऀ-ॿ]+/, "").slice(0, 120) ?? "";
    const description = lines.slice(0, 4).join(" ").replace(/#\S+/g, "").replace(/\s+/g, " ").trim();

    return reply.send({
      ok: true,
      data: {
        title,
        description,
        imageUrl,
        sourceUrl: url,
        sourceType: "instagram",
      },
    });
  });
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}
