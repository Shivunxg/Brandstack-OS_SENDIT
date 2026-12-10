import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import axios from "axios";
import crypto from "crypto";
import { sendCapiPurchase } from "../lib/capi.js";
import { buildMetaCampaignConfig, META_GRAPH } from "../lib/metaCampaign.js";

// Meta Marketing API + Google Ads proxy.
const META_TOKEN = process.env.META_SYSTEM_USER_TOKEN ?? "";
const META_BM_ID = process.env.META_BUSINESS_MANAGER_ID ?? "";
const FEE_RATE   = 0.12; // 12% of monthly ad spend
const GST_RATE   = 0.18;

export const adsRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /ads/meta/oauth/url — returns signed Meta OAuth URL; dashboard redirects there
  fastify.get("/meta/oauth/url", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const APP_ID = process.env.META_APP_ID ?? "";
    const API_URL = process.env.API_URL ?? "http://localhost:4000";
    const REDIRECT_URI = `${API_URL}/ads/meta/oauth/callback`;

    // Signed state: storeId.timestamp.hmac(first 16 chars) encoded as base64url
    const payload = `${store.id}.${Date.now()}`;
    const sig = crypto.createHmac("sha256", process.env.META_APP_SECRET ?? "dev_secret")
      .update(payload).digest("hex").slice(0, 16);
    const state = Buffer.from(`${payload}.${sig}`).toString("base64url");

    const url = `https://www.facebook.com/v21.0/dialog/oauth?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=ads_read&response_type=code&state=${state}`;
    return reply.send({ ok: true, data: { url } });
  });

  // GET /ads/meta/oauth/callback — Meta redirects here after consent
  // No JWT auth — seller identified via signed state
  fastify.get("/meta/oauth/callback", async (request, reply) => {
    const { code, state, error } = request.query as Record<string, string | undefined>;
    const DASHBOARD_URL = process.env.DASHBOARD_URL ?? "http://localhost:3002";

    if (error || !code || !state) {
      return reply.redirect(`${DASHBOARD_URL}/dashboard/connections?meta_error=${error ?? "cancelled"}`);
    }

    let storeId: string;
    try {
      const decoded = Buffer.from(state, "base64url").toString();
      const lastDot = decoded.lastIndexOf(".");
      const payload = decoded.slice(0, lastDot);
      const sig = decoded.slice(lastDot + 1);
      const parts = payload.split(".");
      if (parts.length < 2) throw new Error("malformed");
      const [id, tsStr] = parts as [string, string];
      if (Date.now() - parseInt(tsStr, 10) > 10 * 60 * 1000) throw new Error("expired");
      const expected = crypto.createHmac("sha256", process.env.META_APP_SECRET ?? "dev_secret")
        .update(payload).digest("hex").slice(0, 16);
      if (sig !== expected) throw new Error("invalid");
      storeId = id;
    } catch {
      return reply.redirect(`${DASHBOARD_URL}/dashboard/connections?meta_error=invalid_state`);
    }

    const APP_ID = process.env.META_APP_ID ?? "";
    const APP_SECRET = process.env.META_APP_SECRET ?? "";
    const API_URL = process.env.API_URL ?? "http://localhost:4000";
    const REDIRECT_URI = `${API_URL}/ads/meta/oauth/callback`;

    try {
      const tokenRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&client_secret=${APP_SECRET}&code=${code}`
      );
      const tokenData = await tokenRes.json() as { access_token?: string };
      if (!tokenData.access_token) throw new Error("no token");
      await fastify.db.store.update({
        where: { id: storeId },
        data: { metaUserAccessToken: tokenData.access_token },
      });
    } catch {
      return reply.redirect(`${DASHBOARD_URL}/dashboard/connections?meta_error=token_failed`);
    }

    return reply.redirect(`${DASHBOARD_URL}/dashboard/connections?meta_connected=1`);
  });

  // GET /ads/meta/accounts — list seller's ad accounts from Marketing API
  fastify.get("/meta/accounts", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      select: { metaUserAccessToken: true, metaAdAccountId: true },
    });
    if (!store?.metaUserAccessToken) throw fastify.httpErrors.badRequest("Meta not connected");

    const res = await fetch(
      `https://graph.facebook.com/v21.0/me/adaccounts?fields=id,name,account_status,currency&access_token=${store.metaUserAccessToken}`
    );
    const data = await res.json() as { data?: unknown[]; error?: { message: string } };
    if (data.error) throw fastify.httpErrors.badGateway(data.error.message);

    return { ok: true, data: { accounts: data.data ?? [], selectedId: store.metaAdAccountId } };
  });

  // POST /ads/meta/account — save selected ad account ID
  fastify.post("/meta/account", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({ adAccountId: z.string().min(3) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    await fastify.db.store.update({ where: { sellerId }, data: { metaAdAccountId: parsed.data.adAccountId } });
    return reply.send({ ok: true });
  });

  // GET /ads/meta/insights — 30-day performance for the connected ad account
  fastify.get("/meta/insights", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      select: { metaUserAccessToken: true, metaAdAccountId: true },
    });
    if (!store?.metaUserAccessToken || !store?.metaAdAccountId) {
      throw fastify.httpErrors.badRequest("Meta Ad Account not connected");
    }

    const accountId = store.metaAdAccountId.startsWith("act_")
      ? store.metaAdAccountId
      : `act_${store.metaAdAccountId}`;

    const [iRes, cRes] = await Promise.all([
      fetch(`https://graph.facebook.com/v21.0/${accountId}/insights?fields=spend,impressions,clicks,actions,action_values&date_preset=last_30d&access_token=${store.metaUserAccessToken}`),
      fetch(`https://graph.facebook.com/v21.0/${accountId}/campaigns?fields=id,name,status,objective,insights.date_preset(last_30d){spend,impressions,clicks}&effective_status=["ACTIVE","PAUSED"]&limit=10&access_token=${store.metaUserAccessToken}`),
    ]);
    const [iData, cData] = await Promise.all([
      iRes.json() as Promise<{ data?: unknown[]; error?: { message: string } }>,
      cRes.json() as Promise<{ data?: unknown[]; error?: { message: string } }>,
    ]);
    if (iData.error) throw fastify.httpErrors.badGateway(iData.error.message);

    return { ok: true, data: { insights: iData.data?.[0] ?? null, campaigns: cData.data ?? [] } };
  });

  // DELETE /ads/meta/disconnect — revoke stored OAuth tokens
  fastify.delete("/meta/disconnect", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    await fastify.db.store.update({
      where: { sellerId },
      data: { metaUserAccessToken: null, metaAdAccountId: null },
    });
    return reply.send({ ok: true });
  });

  // POST /ads/meta/link — seller links their Meta ad account to BrandStack
  fastify.post("/meta/link", {
    preHandler: [fastify.authenticate],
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

  // POST /ads/campaigns — calculate fee, create Razorpay order, store as PENDING_PAYMENT
  fastify.post("/campaigns", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as CampaignCreateBody;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    if (body.platform === "META" && !store.metaAdAccountId) {
      throw fastify.httpErrors.badRequest("Link Meta ad account first via /ads/meta/link");
    }

    // Fee calculation (all amounts in INR, Razorpay expects paise = ×100)
    const monthlyBudget = body.dailyBudget * 30;
    const feeAmount     = monthlyBudget * FEE_RATE;
    const gstAmount     = feeAmount * GST_RATE;
    const totalCharged  = feeAmount + gstAmount;

    const RAZORPAY_KEY_ID     = process.env.RAZORPAY_KEY_ID ?? "";
    const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";

    // Create Razorpay order
    let razorpayOrderId: string;
    try {
      const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Basic " + Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64"),
        },
        body: JSON.stringify({
          amount:   Math.round(totalCharged * 100), // paise
          currency: "INR",
          receipt:  `ads_${Date.now()}`,
          notes:    { storeId: store.id, type: "ad_spend_fee" },
        }),
      });
      const rzData = await rzRes.json() as { id?: string; error?: { description: string } };
      if (!rzRes.ok || !rzData.id) {
        fastify.log.error({ rzData }, "Razorpay order creation failed");
        throw fastify.httpErrors.badGateway("Payment gateway error. Try again.");
      }
      razorpayOrderId = rzData.id;
    } catch (err: unknown) {
      if ((err as { statusCode?: number }).statusCode) throw err;
      throw fastify.httpErrors.badGateway("Could not reach payment gateway.");
    }

    // Persist campaign + invoice in a transaction
    const [campaign] = await fastify.db.$transaction([
      fastify.db.adCampaign.create({
        data: {
          storeId:     store.id,
          platform:    body.platform,
          externalId:  null,
          name:        body.name,
          template:    body.template,
          objective:   body.objective ?? "CONVERSIONS",
          dailyBudget: body.dailyBudget,
          status:      "PENDING_PAYMENT",
          startDate:   body.startDate ? new Date(body.startDate) : new Date(),
        },
      }),
    ]);

    await fastify.db.adSpendInvoice.create({
      data: {
        storeId:        store.id,
        campaignId:     campaign.id,
        monthlyBudget,
        feeRate:        FEE_RATE,
        feeAmount,
        gstAmount,
        totalCharged,
        status:         "PENDING",
        razorpayOrderId,
      },
    });

    const invoice = await fastify.db.adSpendInvoice.findFirst({
      where: { storeId: store.id, campaignId: campaign.id },
      select: { id: true },
    });

    return reply.code(201).send({
      ok: true,
      data: {
        campaign,
        payment: {
          invoiceId:      invoice?.id ?? null,
          razorpayOrderId,
          razorpayKeyId: RAZORPAY_KEY_ID,
          amount: Math.round(totalCharged * 100),
          feeBreakdown: {
            monthlyBudget:  Number(monthlyBudget.toFixed(2)),
            feeRate:        FEE_RATE,
            feeAmount:      Number(feeAmount.toFixed(2)),
            gstAmount:      Number(gstAmount.toFixed(2)),
            totalCharged:   Number(totalCharged.toFixed(2)),
          },
        },
      },
    });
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
      deliveredRoas: Number(c.spend) > 0 ? Number(c.deliveredRevenue) / Number(c.spend) : null,
      cpa: c.purchases > 0 ? Number(c.spend) / c.purchases : null,
    }));

    return { ok: true, data: enriched };
  });

  // POST /ads/capi/purchase — send order Purchase event to Meta CAPI
  // Called by orders.ts (on order creation) and shipping webhook (on delivery)
  fastify.post("/capi/purchase", async (request, reply) => {
    const { orderId } = request.body as { orderId: string };

    const order = await fastify.db.order.findUnique({
      where: { id: orderId },
      include: {
        store: { select: { slug: true, metaPixelId: true, capiAccessToken: true } },
        customer: { select: { phone: true, email: true } },
        items: { include: { product: { select: { category: true } } } },
      },
    });

    if (!order || !order.store.metaPixelId) return reply.send({ ok: true });

    const result = await sendCapiPurchase({
      pixelId:      order.store.metaPixelId,
      accessToken:  order.store.capiAccessToken,
      orderId:      order.id,
      orderNumber:  order.orderNumber,
      storeSlug:    order.store.slug,
      total:        Number(order.total),
      phone:        order.customer.phone,
      email:        order.customer.email,
      fbclid:       order.fbclid,
      rtoRisk:      order.rtoRisk,
      category:     order.items[0]?.product?.category ?? undefined,
    });

    if (result.ok) {
      fastify.log.info({ orderId }, "CAPI purchase event sent");
    } else {
      fastify.log.error({ orderId, error: result.error }, "CAPI event failed");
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

  // PATCH /ads/campaigns/:id — pause or resume a campaign
  fastify.patch("/campaigns/:id", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };
    const { action } = request.body as { action: "pause" | "resume" };

    if (!["pause", "resume"].includes(action)) {
      return reply.code(400).send({ ok: false, error: "action must be pause or resume" });
    }

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const campaign = await fastify.db.adCampaign.findFirst({
      where: { id, storeId: store.id },
    });
    if (!campaign) throw fastify.httpErrors.notFound("Campaign not found");

    if (campaign.status === "PENDING_PAYMENT") {
      return reply.code(400).send({ ok: false, error: "Cannot pause a campaign awaiting payment" });
    }

    const targetStatus = action === "pause" ? "PAUSED" : "ACTIVE";
    const metaStatus   = action === "pause" ? "PAUSED" : "ACTIVE";

    // Mirror on Meta if the campaign is live
    if (campaign.externalId && META_TOKEN) {
      try {
        await axios.post(
          `${META_GRAPH}/${campaign.externalId}`,
          { status: metaStatus },
          { params: { access_token: META_TOKEN } }
        );
      } catch (err: unknown) {
        const e = err as { response?: { data?: unknown } };
        fastify.log.error({ err: e.response?.data, campaignId: id }, "Meta campaign status update failed");
      }
    }

    const updated = await fastify.db.adCampaign.update({
      where: { id },
      data: { status: targetStatus },
    });

    return reply.send({ ok: true, data: updated });
  });
};

type MetaLinkBody  = { adAccountId: string; pageId: string; pixelId: string; catalogId?: string };
type CampaignCreateBody = {
  platform: "META" | "GOOGLE";
  name: string;
  template: "advantage_plus" | "catalog_retarget" | "lookalike";
  objective?: "CONVERSIONS" | "CATALOG_SALES" | "RETARGETING";
  dailyBudget: number;
  startDate?: string;
};
