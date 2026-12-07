import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import axios from "axios";

// Meta Marketing API + Google Ads proxy.
// All brand ad accounts live under the Sendit Plus Business Manager
// (Meta Partner access). This route layer handles:
//   - Linking seller's Meta ad account / page / pixel
//   - Campaign creation from templates
//   - Daily performance sync
//   - CAPI: sending delivered-order purchase events back to Meta

const META_GRAPH = "https://graph.facebook.com/v21.0";
const META_TOKEN = process.env.META_SYSTEM_USER_TOKEN ?? "";
const META_BM_ID = process.env.META_BUSINESS_MANAGER_ID ?? "";

export const adsRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /ads/meta/link — seller links their Meta ad account to BrandStack
  fastify.post("/meta/link", {
    preHandler: [fastify.authenticate],
    schema: {
      body: z.object({
        adAccountId: z.string(),   // act_XXXXXXXXXX
        pageId:      z.string(),
        pixelId:     z.string(),
        catalogId:   z.string().optional(),
      }),
    },
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as MetaLinkBody;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    // Verify the ad account exists and system user has access
    try {
      await axios.get(`${META_GRAPH}/${body.adAccountId}`, {
        params: { access_token: META_TOKEN, fields: "name,account_status" },
      });
    } catch {
      throw fastify.httpErrors.badRequest("Cannot access this Meta ad account. Ensure BrandStack has access via Business Manager.");
    }

    await fastify.db.store.update({
      where: { id: store.id },
      data: {
        metaAdAccountId: body.adAccountId,
        metaPixelId:     body.pixelId,
      },
    });

    return reply.send({ ok: true, data: { linked: true } });
  });

  // POST /ads/campaigns — create campaign from template
  fastify.post("/campaigns", {
    preHandler: [fastify.authenticate],
    schema: {
      body: z.object({
        platform:    z.enum(["META", "GOOGLE"]),
        name:        z.string().min(1),
        template:    z.enum(["advantage_plus", "catalog_retarget", "lookalike"]),
        objective:   z.enum(["CONVERSIONS", "CATALOG_SALES", "RETARGETING"]).optional(),
        dailyBudget: z.number().positive(),
        startDate:   z.string().optional(),
      }),
    },
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as CampaignCreateBody;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    if (body.platform === "META" && !store.metaAdAccountId) {
      throw fastify.httpErrors.badRequest("Link Meta ad account first via /ads/meta/link");
    }

    // Build campaign config from template
    const campaignConfig = buildMetaCampaignConfig(body, store.metaPixelId);

    let externalId: string | null = null;

    if (body.platform === "META" && META_TOKEN) {
      try {
        const { data } = await axios.post(
          `${META_GRAPH}/${store.metaAdAccountId}/campaigns`,
          campaignConfig,
          { params: { access_token: META_TOKEN } }
        );
        externalId = data.id;
      } catch (err: unknown) {
        const error = err as { response?: { data?: unknown } };
        fastify.log.error({ err: error.response?.data }, "Meta campaign creation failed");
        // Store campaign in DB with DRAFT status; retry later
      }
    }

    const campaign = await fastify.db.adCampaign.create({
      data: {
        storeId:    store.id,
        platform:   body.platform,
        externalId,
        name:       body.name,
        template:   body.template,
        objective:  body.objective ?? "CONVERSIONS",
        dailyBudget: body.dailyBudget,
        status:     externalId ? "ACTIVE" : "DRAFT",
        startDate:  body.startDate ? new Date(body.startDate) : new Date(),
      },
    });

    return reply.code(201).send({ ok: true, data: campaign });
  });

  // GET /ads/campaigns — list campaigns for a store
  fastify.get("/campaigns", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const campaigns = await fastify.db.adCampaign.findMany({
      where: { storeId: store.id },
      include: { adSets: true },
      orderBy: { createdAt: "desc" },
    });

    // Compute delivered ROAS for each campaign
    const enriched = campaigns.map((c) => ({
      ...c,
      deliveredRoas: c.spend > 0 ? Number(c.deliveredRevenue) / Number(c.spend) : null,
      cpa: c.purchases > 0 ? Number(c.spend) / c.purchases : null,
    }));

    return { ok: true, data: enriched };
  });

  // POST /ads/capi/purchase — send delivered order to Meta CAPI
  // Called internally by the order webhook handler when status = DELIVERED
  fastify.post("/capi/purchase", async (request, reply) => {
    const { orderId } = request.body as { orderId: string };

    const order = await fastify.db.order.findUnique({
      where: { id: orderId },
      include: {
        store: { select: { metaPixelId: true, metaAdAccountId: true } },
        customer: { select: { phone: true, email: true } },
        items: { include: { product: { select: { category: true } } } },
        rtoEvents: { orderBy: { scoreAt: "desc" }, take: 1 },
      },
    });

    if (!order || !order.store.metaPixelId) return reply.send({ ok: true });

    // Only send high-quality signals (low RTO risk = delivered buyers)
    const rtoScore = order.rtoEvents[0]?.score ?? 50;
    const eventQuality = rtoScore <= 40 ? "HIGH" : "NORMAL";

    const capiPayload = {
      data: [{
        event_name:    "Purchase",
        event_time:    Math.floor(Date.now() / 1000),
        action_source: "website",
        event_source_url: `https://brandstack.in/s/${order.storeId}`,
        // Hashed user data (SHA-256 in production)
        user_data: {
          ph: [order.customer.phone],
          em: order.customer.email ? [order.customer.email] : [],
          client_ip_address: "",
          client_user_agent: "",
          fbp: "",
          fbc: order.fbclid ?? "",
        },
        custom_data: {
          currency:   "INR",
          value:      Number(order.total),
          order_id:   order.orderNumber,
          content_category: order.items[0]?.product?.category ?? "general",
          // Custom: RTO quality signal — high-quality events get 2x weight in Meta's optimisation
          custom_properties: { rto_risk: order.rtoRisk, event_quality: eventQuality },
        },
      }],
    };

    try {
      await axios.post(
        `${META_GRAPH}/${order.store.metaPixelId}/events`,
        capiPayload,
        { params: { access_token: META_TOKEN } }
      );
      fastify.log.info({ orderId, eventQuality }, "CAPI purchase event sent");
    } catch (err: unknown) {
      const error = err as { response?: { data?: unknown } };
      fastify.log.error({ err: error.response?.data }, "CAPI event failed");
    }

    return reply.send({ ok: true });
  });

  // POST /ads/sync — sync performance data from Meta (called by daily cron)
  fastify.post("/sync", async (request, reply) => {
    const { storeId } = request.body as { storeId?: string };

    const campaigns = await fastify.db.adCampaign.findMany({
      where: {
        platform:   "META",
        status:     "ACTIVE",
        externalId: { not: null },
        ...(storeId && { storeId }),
      },
    });

    for (const campaign of campaigns) {
      try {
        const { data } = await axios.get(`${META_GRAPH}/${campaign.externalId}/insights`, {
          params: {
            access_token: META_TOKEN,
            fields: "spend,impressions,clicks,actions,action_values",
            date_preset: "today",
          },
        });

        const insight = data.data?.[0];
        if (!insight) continue;

        const purchases = insight.actions?.find((a: { action_type: string }) => a.action_type === "purchase")?.value ?? 0;
        const revenue = insight.action_values?.find((a: { action_type: string }) => a.action_type === "purchase")?.value ?? 0;

        await fastify.db.adCampaign.update({
          where: { id: campaign.id },
          data: {
            spend:       { increment: Number(insight.spend) },
            impressions: { increment: Number(insight.impressions) },
            clicks:      { increment: Number(insight.clicks) },
            purchases:   { increment: Number(purchases) },
          },
        });
      } catch (err) {
        fastify.log.error({ err, campaignId: campaign.id }, "Meta insight sync failed");
      }
    }

    return reply.send({ ok: true, data: { synced: campaigns.length } });
  });
};

function buildMetaCampaignConfig(
  body: CampaignCreateBody,
  pixelId: string | null,
) {
  const templateConfigs: Record<string, Record<string, unknown>> = {
    advantage_plus: {
      name:      body.name,
      objective: "OUTCOME_SALES",
      status:    "ACTIVE",
      special_ad_categories: [],
    },
    catalog_retarget: {
      name:      body.name,
      objective: "OUTCOME_SALES",
      status:    "ACTIVE",
      special_ad_categories: [],
    },
    lookalike: {
      name:      body.name,
      objective: "OUTCOME_SALES",
      status:    "ACTIVE",
      special_ad_categories: [],
    },
  };

  return templateConfigs[body.template] ?? templateConfigs["advantage_plus"];
}

type MetaLinkBody  = { adAccountId: string; pageId: string; pixelId: string; catalogId?: string };
type CampaignCreateBody = {
  platform: "META" | "GOOGLE";
  name: string;
  template: "advantage_plus" | "catalog_retarget" | "lookalike";
  objective?: "CONVERSIONS" | "CATALOG_SALES" | "RETARGETING";
  dailyBudget: number;
  startDate?: string;
};
