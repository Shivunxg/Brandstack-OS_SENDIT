import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

export const collectionRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /collections — list all collections for the seller's store
  fastify.get("/", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const collections = await fastify.db.collection.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { products: true } } },
    });
    return { ok: true, data: collections };
  });

  // POST /collections — create a collection
  fastify.post("/", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      title:       z.string().min(1).max(120),
      description: z.string().optional(),
      imageUrl:    z.string().url().optional().or(z.literal("")),
      productIds:  z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const { title, description, imageUrl, productIds = [] } = parsed.data;
    const handle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80);

    const collection = await fastify.db.collection.create({
      data: {
        storeId:     store.id,
        title,
        handle,
        description: description ?? null,
        imageUrl:    imageUrl || null,
        products: productIds.length
          ? { create: productIds.map((productId) => ({ productId })) }
          : undefined,
      },
      include: { _count: { select: { products: true } } },
    });

    return reply.code(201).send({ ok: true, data: collection });
  });

  // PATCH /collections/:id — update title / description / image
  fastify.patch("/:id", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };
    const schema = z.object({
      title:       z.string().min(1).max(120).optional(),
      description: z.string().optional(),
      imageUrl:    z.string().url().optional().or(z.literal("")),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const existing = await fastify.db.collection.findFirst({ where: { id, storeId: store.id } });
    if (!existing) throw fastify.httpErrors.notFound("Collection not found");

    const updated = await fastify.db.collection.update({
      where: { id },
      data: {
        ...(parsed.data.title       && { title: parsed.data.title }),
        ...(parsed.data.description !== undefined && { description: parsed.data.description }),
        ...(parsed.data.imageUrl    !== undefined && { imageUrl: parsed.data.imageUrl || null }),
      },
    });
    return reply.send({ ok: true, data: updated });
  });

  // DELETE /collections/:id
  fastify.delete("/:id", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const existing = await fastify.db.collection.findFirst({ where: { id, storeId: store.id } });
    if (!existing) throw fastify.httpErrors.notFound("Collection not found");

    await fastify.db.collection.delete({ where: { id } });
    return reply.send({ ok: true });
  });

  // POST /collections/:id/products — add products to a collection
  fastify.post("/:id/products", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };
    const { productIds } = request.body as { productIds: string[] };
    if (!Array.isArray(productIds) || productIds.length === 0) {
      return reply.code(400).send({ ok: false, error: "productIds array required" });
    }

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const existing = await fastify.db.collection.findFirst({ where: { id, storeId: store.id } });
    if (!existing) throw fastify.httpErrors.notFound("Collection not found");

    // Upsert to avoid duplicates
    await fastify.db.$transaction(
      productIds.map((productId) =>
        fastify.db.collectionProduct.upsert({
          where: { collectionId_productId: { collectionId: id, productId } },
          create: { collectionId: id, productId },
          update: {},
        })
      )
    );

    return reply.send({ ok: true, data: { added: productIds.length } });
  });

  // DELETE /collections/:id/products/:productId — remove product from collection
  fastify.delete("/:id/products/:productId", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id, productId } = request.params as { id: string; productId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    await fastify.db.collectionProduct.deleteMany({
      where: { collectionId: id, productId },
    });
    return reply.send({ ok: true });
  });
};
