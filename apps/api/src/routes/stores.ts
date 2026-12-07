import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

export const storeRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /stores — create store (part of onboarding wizard)
  fastify.post("/", {
    preHandler: [fastify.authenticate],
    schema: {
      body: z.object({
        name:        z.string().min(2),
        slug:        z.string().regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, and hyphens"),
        description: z.string().optional(),
        themeId:     z.string().default("minimal"),
      }),
    },
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as StoreCreateBody;

    // Check if seller already has a store
    const existing = await fastify.db.store.findUnique({ where: { sellerId } });
    if (existing) throw fastify.httpErrors.conflict("Seller already has a store");

    // Check slug availability
    const slugTaken = await fastify.db.store.findUnique({ where: { slug: body.slug } });
    if (slugTaken) throw fastify.httpErrors.conflict("This URL is already taken");

    const store = await fastify.db.store.create({
      data: {
        sellerId,
        name:        body.name,
        slug:        body.slug,
        description: body.description,
        themeId:     body.themeId,
      },
    });

    return reply.code(201).send({ ok: true, data: store });
  });

  // GET /stores/:slug — public storefront config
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

  // PATCH /stores/me — update store settings
  fastify.patch("/me", {
    preHandler: [fastify.authenticate],
    schema: {
      body: z.object({
        name:             z.string().min(2).optional(),
        description:      z.string().optional(),
        themeId:          z.string().optional(),
        themeConfig:      z.record(z.unknown()).optional(),
        metaTitle:        z.string().optional(),
        metaDescription:  z.string().optional(),
        ga4MeasurementId: z.string().optional(),
        isLive:           z.boolean().optional(),
        pickupName:       z.string().optional(),
        pickupPhone:      z.string().optional(),
        pickupLine1:      z.string().optional(),
        pickupCity:       z.string().optional(),
        pickupState:      z.string().optional(),
        pickupPincode:    z.string().regex(/^\d{6}$/).optional(),
      }),
    },
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as Record<string, unknown>;

    const store = await fastify.db.store.update({
      where: { sellerId },
      data: body,
    });

    // Mark shipping done in onboarding checklist if pickup address set
    if (body.pickupPincode) {
      await fastify.db.store.update({
        where: { sellerId },
        data: { shippingDone: true },
      });
    }

    return reply.send({ ok: true, data: store });
  });
};

type StoreCreateBody = {
  name: string;
  slug: string;
  description?: string;
  themeId: string;
};
