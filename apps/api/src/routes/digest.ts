import { FastifyPluginAsync } from "fastify";

// Weekly P&L digest — called by an external cron (e.g. Railway cron, GitHub Actions schedule)
// every Monday at 09:00 IST via POST /digest/weekly with header X-Cron-Secret: <CRON_SECRET>.
// For each store with WhatsApp active it:
//   1. Aggregates last week's GMV, delivered orders, platform fees, NDRs, RTOs, top product
//   2. Sends a WhatsApp template message to the seller's registered phone via Gupshup
//   3. Logs to WhatsappMessage table as type=WEEKLY_DIGEST

export const digestRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /digest/weekly/preview?storeId=<id>  — returns digest data without sending (dev/testing)
  fastify.get("/weekly/preview", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      select: { id: true, name: true },
    });
    if (!store) throw fastify.httpErrors.notFound("Store not found");
    const digest = await buildDigest(fastify.db, store.id);
    return { ok: true, data: { store: store.name, ...digest } };
  });

  // POST /digest/weekly — triggered by cron, sends to all active WA stores
  fastify.post("/weekly", async (request, reply) => {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const provided = request.headers["x-cron-secret"];
      if (provided !== cronSecret) return reply.code(401).send({ ok: false, error: "Unauthorized" });
    }

    const stores = await fastify.db.store.findMany({
      where: { whatsappConfig: { isActive: true } },
      select: {
        id:   true,
        name: true,
        seller:         { select: { phone: true, name: true } },
        whatsappConfig: { select: { phoneNumberId: true, accessToken: true, isActive: true } },
      },
    });

    const templateName = process.env.DIGEST_TEMPLATE_NAME ?? "weekly_pnl_digest";
    let sent = 0, skipped = 0;
    const errors: string[] = [];

    for (const store of stores) {
      const sellerPhone = store.seller?.phone;
      const config      = store.whatsappConfig;
      if (!sellerPhone || !config?.isActive || !config.phoneNumberId || !config.accessToken) {
        skipped++;
        continue;
      }
      const activeConfig = { phoneNumberId: config.phoneNumberId, accessToken: config.accessToken };

      try {
        const digest = await buildDigest(fastify.db, store.id);

        // Template params (positional, matches Gupshup template):
        // {{1}} seller name  {{2}} store name   {{3}} week label
        // {{4}} orders       {{5}} GMV (₹)      {{6}} fee (₹)
        // {{7}} NDR count    {{8}} RTO count     {{9}} top product name
        const params: Record<string, string> = {
          "1": store.seller?.name ?? "Seller",
          "2": store.name,
          "3": digest.weekLabel,
          "4": String(digest.deliveredCount),
          "5": fmt(digest.gmv),
          "6": fmt(digest.platformFeeTotal),
          "7": String(digest.ndrCount),
          "8": String(digest.rtoCount),
          "9": digest.topProduct ?? "—",
        };

        const result = await dispatchViaGupshup(activeConfig, sellerPhone, templateName, params);

        await (fastify.db.whatsappMessage as any).create({
          data: {
            storeId:      store.id,
            to:           sellerPhone,
            type:         "WEEKLY_DIGEST",
            templateName: templateName,
            content:      params,
            status:       result.messageId ? "SENT" : "FAILED",
            externalId:   result.messageId ?? undefined,
            failReason:   result.error ?? undefined,
            sentAt:       result.messageId ? new Date() : undefined,
          },
        });

        if (result.messageId) sent++;
        else { skipped++; errors.push(`${store.name}: ${result.error}`); }
      } catch (err) {
        skipped++;
        errors.push(`${store.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    fastify.log.info({ sent, skipped, errors: errors.length }, "Weekly digest run complete");
    return reply.send({ ok: true, data: { sent, skipped, errors } });
  });
};

// ── Digest calculation ────────────────────────────────────────────────────────

type Db = {
  order: { findMany: Function; count: Function; aggregate: Function };
  platformFee: { aggregate: Function };
  ndrEvent: { count: Function };
  orderItem: { groupBy: Function };
};

async function buildDigest(db: Db, storeId: string) {
  // Last full calendar week: Mon 00:00 → Sun 23:59:59 (IST = UTC+5:30)
  const now     = new Date();
  const dayOfWeek = now.getUTCDay(); // 0=Sun, 1=Mon...
  // Days since last Monday
  const daysToLastMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const lastMon = new Date(now);
  lastMon.setUTCDate(now.getUTCDate() - daysToLastMon - 7);
  lastMon.setUTCHours(0, 0, 0, 0);
  const lastSun = new Date(lastMon);
  lastSun.setUTCDate(lastMon.getUTCDate() + 6);
  lastSun.setUTCHours(23, 59, 59, 999);

  // IST offset: subtract 5h30m from UTC for display label
  const toIST = (d: Date) =>
    new Date(d.getTime() + 5.5 * 60 * 60 * 1000)
      .toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

  const weekLabel = `${toIST(lastMon)} – ${toIST(lastSun)}`;

  const dateFilter = { gte: lastMon, lte: lastSun };

  // Delivered orders + GMV
  const [deliveredOrders, gmvAgg] = await Promise.all([
    db.order.count({ where: { storeId, status: "DELIVERED", updatedAt: dateFilter } }),
    db.order.aggregate({
      where: { storeId, status: "DELIVERED", updatedAt: dateFilter },
      _sum: { total: true },
    }),
  ]);

  // Platform fees in period
  const feeAgg = await db.platformFee.aggregate({
    where: {
      createdAt: dateFilter,
      order: { storeId } as never,
    },
    _sum: { totalCharged: true },
  });

  // NDR events in period
  const ndrCount = await db.ndrEvent.count({
    where: {
      createdAt: dateFilter,
      shipment: { order: { storeId } } as never,
    },
  });

  // RTO count
  const rtoCount = await db.order.count({
    where: { storeId, status: "RTO_INITIATED", updatedAt: dateFilter },
  });

  // Top product by order count this week
  let topProduct: string | null = null;
  try {
    const grouped = await db.orderItem.groupBy({
      by: ["productId"],
      where: {
        order: { storeId, status: "DELIVERED", updatedAt: dateFilter } as never,
      },
      _count: { productId: true },
      orderBy: { _count: { productId: "desc" } } as never,
      take: 1,
    });
    if (grouped?.[0]) {
      const item = grouped[0] as { productId: string; _count: { productId: number } };
      const product = await (db as any).product.findUnique({
        where: { id: item.productId },
        select: { title: true },
      });
      topProduct = product?.title ?? null;
    }
  } catch { /* orderItem.groupBy may not exist in all schema versions — degrade gracefully */ }

  return {
    weekLabel,
    deliveredCount:    deliveredOrders,
    gmv:               Number(gmvAgg._sum?.total ?? 0),
    platformFeeTotal:  Number(feeAgg._sum?.totalCharged ?? 0),
    ndrCount,
    rtoCount,
    topProduct,
  };
}

function fmt(n: number): string {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

async function dispatchViaGupshup(
  config: { phoneNumberId: string; accessToken: string },
  to: string,
  templateName: string,
  vars: Record<string, string>
): Promise<{ messageId: string | null; error: string | null }> {
  try {
    const res = await fetch("https://api.gupshup.io/wa/api/v1/template/msg", {
      method: "POST",
      headers: {
        apikey: config.accessToken,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        channel:     "whatsapp",
        source:      config.phoneNumberId,
        destination: to,
        template: JSON.stringify({
          id:     templateName,
          params: Object.values(vars),
        }),
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json() as { messageId?: string; status?: string };
    if (!res.ok) throw new Error(`Gupshup HTTP ${res.status}`);
    return { messageId: data.messageId ?? null, error: null };
  } catch (err) {
    return { messageId: null, error: err instanceof Error ? err.message : String(err) };
  }
}
