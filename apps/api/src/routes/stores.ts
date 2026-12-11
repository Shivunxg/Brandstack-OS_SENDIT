import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { sendCapiTestEvent } from "../lib/capi.js";

const createStoreSchema = z.object({
  name:        z.string().min(2),
  slug:        z.string().regex(/^[a-z0-9-]+$/),
  description: z.string().optional(),
  themeId:     z.string().default("minimal"),
});

const updateStoreSchema = z.object({
  name:             z.string().min(2).optional(),
  tagline:          z.string().optional(),
  category:         z.string().optional(),
  whatsappPhone:    z.string().optional(),
  description:      z.string().optional(),
  themeId:          z.string().optional(),
  themeConfig:      z.record(z.unknown()).optional(),
  metaTitle:        z.string().optional(),
  metaDescription:  z.string().optional(),
  ga4MeasurementId: z.string().optional(),
  isLive:           z.boolean().optional(),
  razorpayKeyId:    z.string().optional(),
  razorpayKeySecret: z.string().optional(),
  pickupName:       z.string().optional(),
  pickupPhone:      z.string().optional(),
  pickupLine1:      z.string().optional(),
  pickupCity:       z.string().optional(),
  pickupState:      z.string().optional(),
  pickupPincode:    z.string().regex(/^\d{6}$/).optional(),
});

export const storeRoutes: FastifyPluginAsync = async (fastify) => {

  fastify.post("/", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const parsed = createStoreSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    const body = parsed.data;

    const existing = await fastify.db.store.findUnique({ where: { sellerId } });
    if (existing) throw fastify.httpErrors.conflict("Seller already has a store");

    const slugTaken = await fastify.db.store.findUnique({ where: { slug: body.slug } });
    if (slugTaken) throw fastify.httpErrors.conflict("This URL is already taken");

    const store = await fastify.db.store.create({
      data: { sellerId, name: body.name, slug: body.slug, description: body.description, themeId: body.themeId },
    });

    return reply.code(201).send({ ok: true, data: store });
  });

  fastify.get("/:slug", async (request) => {
    const { slug } = request.params as { slug: string };
    const store = await fastify.db.store.findUnique({
      where: { slug },
      select: {
        id: true, slug: true, name: true, description: true,
        logoUrl: true, coverUrl: true, themeId: true, themeConfig: true,
        currency: true, metaTitle: true, metaDescription: true,
        metaPixelId: true, ga4MeasurementId: true, isLive: true,
      },
    });
    if (!store || !store.isLive) throw fastify.httpErrors.notFound("Store not found");
    return { ok: true, data: store };
  });

  // GET /stores/me — seller reads own store + connection status
  fastify.get("/me", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      include: { whatsappConfig: true },
    });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    return {
      ok: true,
      data: {
        ...store,
        capiAccessToken:        store.capiAccessToken        ? "***configured***" : null,
        swiftshipApiKey:        store.swiftshipApiKey        ? "***configured***" : null,
        swiftshipWebhookSecret: store.swiftshipWebhookSecret ? "***configured***" : null,
        metaUserAccessToken:    store.metaUserAccessToken    ? "***configured***" : null,
        capiConnected:          !!(store.metaPixelId && store.capiAccessToken),
        whatsappConnected:      !!(store.whatsappConfig?.isActive),
        swiftshipConnected:     !!(store.swiftshipApiKey && store.swiftshipStoreCode),
        metaConnected:          !!(store.metaAdAccountId),
      },
    };
  });

  // POST /stores/me/capi — save Meta CAPI pixel + access token
  fastify.post("/me/capi", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      pixelId:         z.string().min(5),
      capiAccessToken: z.string().min(10),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.update({
      where: { sellerId },
      data: {
        metaPixelId:     parsed.data.pixelId,
        capiAccessToken: parsed.data.capiAccessToken,
        adsDone:         true,
      },
    });

    return reply.send({ ok: true, data: { pixelId: store.metaPixelId, connected: true } });
  });

  // POST /stores/me/capi/test — fire a test Lead event to verify token
  fastify.post("/me/capi/test", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store?.metaPixelId) throw fastify.httpErrors.badRequest("CAPI pixel not configured");

    const result = await sendCapiTestEvent(store.metaPixelId, store.capiAccessToken);
    return reply.send({ ok: result.ok, data: result });
  });

  // POST /stores/me/whatsapp — upsert WhatsApp BSP config
  fastify.post("/me/whatsapp", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      phoneNumberId: z.string().min(5),
      accessToken:   z.string().min(10),
      wabaId:        z.string().optional(),
      templates:     z.record(z.string()).optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const config = await fastify.db.whatsappConfig.upsert({
      where: { storeId: store.id },
      create: {
        storeId:       store.id,
        phoneNumberId: parsed.data.phoneNumberId,
        accessToken:   parsed.data.accessToken,
        wabaId:        parsed.data.wabaId,
        templates:     parsed.data.templates ?? {},
        isActive:      true,
      },
      update: {
        phoneNumberId: parsed.data.phoneNumberId,
        accessToken:   parsed.data.accessToken,
        ...(parsed.data.wabaId && { wabaId: parsed.data.wabaId }),
        ...(parsed.data.templates && { templates: parsed.data.templates }),
        isActive:      true,
      },
    });

    return reply.send({ ok: true, data: { isActive: config.isActive, phoneNumberId: config.phoneNumberId } });
  });

  // POST /stores/me/swiftship — save SwiftShip API key + store code
  fastify.post("/me/swiftship", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      apiKey:        z.string().min(10),
      storeCode:     z.string().min(2),
      webhookSecret: z.string().min(6).optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.update({
      where: { sellerId },
      data: {
        swiftshipApiKey:        parsed.data.apiKey,
        swiftshipStoreCode:     parsed.data.storeCode,
        ...(parsed.data.webhookSecret && { swiftshipWebhookSecret: parsed.data.webhookSecret }),
      },
    });

    return reply.send({ ok: true, data: { storeCode: store.swiftshipStoreCode, connected: true } });
  });

  // POST /stores/me/google-ads — save Google Ads Customer ID
  fastify.post("/me/google-ads", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({ customerId: z.string().min(6).max(20) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const cleanId = parsed.data.customerId.replace(/[^0-9]/g, "");
    await fastify.db.store.update({
      where: { sellerId },
      data: { googleAdsCustomerId: cleanId, googleAdsConnected: true },
    });

    return reply.send({ ok: true, data: { customerId: cleanId, connected: true } });
  });

  fastify.patch("/me", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const parsed = updateStoreSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    const body = parsed.data as Record<string, unknown>;

    const existing = await fastify.db.store.findUnique({ where: { sellerId } });

    let store;
    if (!existing) {
      // First time — create the store with an auto-generated slug
      if (!body.name) return reply.code(400).send({ ok: false, error: "Store name is required" });
      const base = String(body.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
      const suffix = Math.random().toString(36).slice(2, 6);
      const slug = `${base}-${suffix}`;
      store = await fastify.db.store.create({
        data: { sellerId, slug, name: String(body.name), ...(body as object) },
      });
    } else {
      store = await fastify.db.store.update({ where: { sellerId }, data: body });
    }

    if (body.pickupPincode) {
      await fastify.db.store.update({ where: { sellerId }, data: { shippingDone: true } });
    }
    if (body.razorpayKeyId) {
      await fastify.db.store.update({ where: { sellerId }, data: { paymentDone: true } });
    }

    return reply.send({ ok: true, data: store });
  });
};
