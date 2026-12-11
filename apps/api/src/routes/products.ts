import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { ProductStatus } from "@brandstack/db";

export const productRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /products/mine — seller dashboard listing (authenticated)
  fastify.get("/mine", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const { status, q, page = "1", limit = "50" } = request.query as Record<string, string>;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const skip = (Number(page) - 1) * Number(limit);
    const where = {
      storeId: store.id,
      ...(status && { status: status as never }),
      ...(q && {
        OR: [
          { title: { contains: q, mode: "insensitive" as never } },
          { handle: { contains: q, mode: "insensitive" as never } },
        ],
      }),
    };

    const [products, total] = await fastify.db.$transaction([
      fastify.db.product.findMany({
        where,
        include: { variants: true, collections: { select: { collectionId: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: Number(limit),
      }),
      fastify.db.product.count({ where }),
    ]);

    return { ok: true, data: { products, total, page: Number(page), limit: Number(limit), storeSlug: store.slug } };
  });

  // GET /products?store=slug — public storefront listing
  fastify.get("/", async (request) => {
    const { store, collection, page = "1", limit = "24" } = request.query as Record<string, string>;

    if (!store) throw fastify.httpErrors.badRequest("store slug required");

    const storeRecord = await fastify.db.store.findUnique({ where: { slug: store } });
    if (!storeRecord) throw fastify.httpErrors.notFound("Store not found");

    const skip = (Number(page) - 1) * Number(limit);

    const where = {
      storeId: storeRecord.id,
      status: ProductStatus.ACTIVE,
      ...(collection && {
        collections: { some: { collection: { handle: collection } } },
      }),
    };

    const [products, total] = await fastify.db.$transaction([
      fastify.db.product.findMany({
        where,
        include: { variants: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: Number(limit),
      }),
      fastify.db.product.count({ where }),
    ]);

    return { ok: true, data: { products, total, page: Number(page), limit: Number(limit) } };
  });

  // GET /products/:handle?store=slug
  fastify.get("/:handle", async (request) => {
    const { handle } = request.params as { handle: string };
    const { store } = request.query as { store: string };

    if (!store) throw fastify.httpErrors.badRequest("store slug required");

    const storeRecord = await fastify.db.store.findUnique({ where: { slug: store } });
    if (!storeRecord) throw fastify.httpErrors.notFound("Store not found");

    const product = await fastify.db.product.findUnique({
      where: { storeId_handle: { storeId: storeRecord.id, handle } },
      include: { variants: true, collections: { include: { collection: true } } },
    });

    if (!product || product.status !== ProductStatus.ACTIVE) {
      throw fastify.httpErrors.notFound("Product not found");
    }

    return { ok: true, data: product };
  });

  // POST /products — seller creates product (authenticated)
  fastify.post("/", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as z.infer<typeof productBodySchema>;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    // Generate handle from title
    const baseHandle = body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    // Ensure uniqueness
    const existing = await fastify.db.product.count({
      where: { storeId: store.id, handle: { startsWith: baseHandle } },
    });
    const handle = existing > 0 ? `${baseHandle}-${existing + 1}` : baseHandle;

    const product = await fastify.db.product.create({
      data: {
        storeId: store.id,
        handle,
        title: body.title,
        description: body.description,
        price: body.price,
        compareAt: body.compareAt,
        images: body.images,
        tags: body.tags,
        hsnCode: body.hsnCode,
        taxRate: body.taxRate,
        category: body.category,
        weight: body.weight,
        variants: {
          create: body.variants.length > 0
            ? body.variants
            : [{ title: "Default", price: body.price, stock: 0 }],
        },
      },
      include: { variants: true },
    });

    return reply.code(201).send({ ok: true, data: product });
  });

  // PATCH /products/:id
  fastify.patch("/:id", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as Partial<Record<string, unknown>>;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const product = await fastify.db.product.findFirst({
      where: { id, storeId: store.id },
    });
    if (!product) throw fastify.httpErrors.notFound("Product not found");

    const updated = await fastify.db.product.update({
      where: { id },
      data: body,
      include: { variants: true },
    });

    return reply.send({ ok: true, data: updated });
  });

  // POST /products/:id/variants
  fastify.post("/:id/variants", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");
    const product = await fastify.db.product.findFirst({ where: { id, storeId: store.id } });
    if (!product) throw fastify.httpErrors.notFound("Product not found");

    const body = z.object({
      title: z.string().min(1),
      sku: z.string().optional(),
      price: z.number().positive(),
      stock: z.number().int().min(0).default(0),
      option1: z.string().optional(),
      option2: z.string().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

    const variant = await fastify.db.productVariant.create({
      data: { productId: id, ...body.data },
    });
    return reply.code(201).send({ ok: true, data: variant });
  });

  // PATCH /products/:id/variants/:variantId
  fastify.patch("/:id/variants/:variantId", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id, variantId } = request.params as { id: string; variantId: string };
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");
    const product = await fastify.db.product.findFirst({ where: { id, storeId: store.id } });
    if (!product) throw fastify.httpErrors.notFound("Product not found");

    const body = z.object({
      title: z.string().min(1).optional(),
      sku: z.string().nullable().optional(),
      price: z.number().positive().optional(),
      stock: z.number().int().min(0).optional(),
      option1: z.string().nullable().optional(),
      option2: z.string().nullable().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

    const variant = await fastify.db.productVariant.update({
      where: { id: variantId },
      data: body.data,
    });
    return { ok: true, data: variant };
  });

  // DELETE /products/:id/variants/:variantId
  fastify.delete("/:id/variants/:variantId", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id, variantId } = request.params as { id: string; variantId: string };
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");
    const product = await fastify.db.product.findFirst({ where: { id, storeId: store.id } });
    if (!product) throw fastify.httpErrors.notFound("Product not found");

    const count = await fastify.db.productVariant.count({ where: { productId: id } });
    if (count <= 1) return reply.code(400).send({ ok: false, error: "Cannot delete the last variant" });

    await fastify.db.productVariant.delete({ where: { id: variantId } });
    return { ok: true, data: { deleted: true } };
  });

  // DELETE /products/:id
  fastify.delete("/:id", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { sellerId } = request.user as { sellerId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    await fastify.db.product.deleteMany({ where: { id, storeId: store.id } });

    return reply.send({ ok: true, data: { deleted: true } });
  });
};

const productBodySchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  price: z.number().positive(),
  compareAt: z.number().positive().optional(),
  images: z.array(z.object({ url: z.string(), alt: z.string().optional(), position: z.number() })).default([]),
  tags: z.array(z.string()).default([]),
  hsnCode: z.string().optional(),
  taxRate: z.number().min(0).max(28).default(18),
  category: z.string().optional(),
  weight: z.number().positive().optional(),
  variants: z.array(z.object({
    title: z.string(),
    sku: z.string().optional(),
    price: z.number().positive(),
    stock: z.number().int().min(0).default(0),
    option1: z.string().optional(),
    option2: z.string().optional(),
  })).default([]),
});
