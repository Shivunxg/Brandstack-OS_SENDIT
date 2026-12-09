import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

export const couponRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /coupons
  fastify.get("/", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const coupons = await fastify.db.coupon.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
    });
    return { ok: true, data: coupons };
  });

  // POST /coupons — create a coupon
  fastify.post("/", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      code:          z.string().min(3).max(20).toUpperCase(),
      type:          z.enum(["PERCENTAGE", "FLAT", "FREE_SHIPPING"]),
      value:         z.number().min(0),
      minOrderValue: z.number().min(0).optional(),
      maxDiscount:   z.number().positive().optional(),
      usageLimit:    z.number().int().positive().optional(),
      expiresAt:     z.string().datetime().optional(),
      isActive:      z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const { code, type, value, minOrderValue, maxDiscount, usageLimit, expiresAt, isActive } = parsed.data;

    if (type === "PERCENTAGE" && value > 100) {
      return reply.code(400).send({ ok: false, error: "Percent discount cannot exceed 100%" });
    }

    const existing = await fastify.db.coupon.findFirst({ where: { storeId: store.id, code } });
    if (existing) return reply.code(409).send({ ok: false, error: "Coupon code already exists" });

    const coupon = await fastify.db.coupon.create({
      data: {
        storeId:       store.id,
        code,
        type,
        value,
        minOrderValue: minOrderValue ?? 0,
        maxDiscount:   maxDiscount ?? null,
        usageLimit:    usageLimit ?? null,
        expiresAt:     expiresAt ? new Date(expiresAt) : null,
        isActive:      isActive ?? true,
      },
    });
    return reply.code(201).send({ ok: true, data: coupon });
  });

  // PATCH /coupons/:id — toggle active, update expiry or usage limit
  fastify.patch("/:id", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };
    const schema = z.object({
      isActive:   z.boolean().optional(),
      usageLimit: z.number().int().positive().optional(),
      expiresAt:  z.string().datetime().optional().nullable(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const existing = await fastify.db.coupon.findFirst({ where: { id, storeId: store.id } });
    if (!existing) throw fastify.httpErrors.notFound("Coupon not found");

    const updated = await fastify.db.coupon.update({
      where: { id },
      data: {
        ...(parsed.data.isActive   !== undefined && { isActive:   parsed.data.isActive }),
        ...(parsed.data.usageLimit !== undefined && { usageLimit: parsed.data.usageLimit }),
        ...(parsed.data.expiresAt  !== undefined && { expiresAt:  parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null }),
      },
    });
    return reply.send({ ok: true, data: updated });
  });

  // DELETE /coupons/:id
  fastify.delete("/:id", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    await fastify.db.coupon.deleteMany({ where: { id, storeId: store.id } });
    return reply.send({ ok: true });
  });

  // POST /coupons/apply — validate a coupon code against an order total (public, no side effects)
  // Accepts either { storeSlug } (storefront) or authenticated seller session
  fastify.post("/apply", async (request, reply) => {
    const schema = z.object({
      code:       z.string().min(1),
      orderTotal: z.number().positive(),
      storeSlug:  z.string().optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    let storeId: string;
    if (parsed.data.storeSlug) {
      const store = await fastify.db.store.findUnique({ where: { slug: parsed.data.storeSlug }, select: { id: true } });
      if (!store) return reply.code(404).send({ ok: false, error: "Store not found" });
      storeId = store.id;
    } else {
      // Fallback: authenticated seller
      try {
        await (fastify.authenticate as Function)(request, reply);
      } catch {
        return reply.code(401).send({ ok: false, error: "Provide storeSlug or authenticate" });
      }
      const { sellerId } = request.user as { sellerId: string };
      const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
      if (!store) return reply.code(404).send({ ok: false, error: "Store not found" });
      storeId = store.id;
    }

    const { code, orderTotal } = parsed.data;
    const coupon = await fastify.db.coupon.findFirst({
      where: { storeId, code, isActive: true },
    });

    if (!coupon) return reply.code(404).send({ ok: false, error: "Invalid coupon code" });
    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      return reply.code(400).send({ ok: false, error: "Coupon has expired" });
    }
    if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      return reply.code(400).send({ ok: false, error: "Coupon usage limit reached" });
    }
    if (orderTotal < Number(coupon.minOrderValue ?? 0)) {
      return reply.code(400).send({
        ok: false,
        error: `Minimum order value ₹${coupon.minOrderValue} required`,
      });
    }

    let discount = 0;
    if (coupon.type === "FREE_SHIPPING") {
      discount = 0; // shipping discount applied at checkout layer
    } else if (coupon.type === "PERCENTAGE") {
      discount = orderTotal * (Number(coupon.value) / 100);
      if (coupon.maxDiscount !== null) discount = Math.min(discount, Number(coupon.maxDiscount));
    } else {
      discount = Math.min(Number(coupon.value), orderTotal);
    }
    discount = Number(discount.toFixed(2));

    return reply.send({
      ok: true,
      data: {
        couponId:      coupon.id,
        code:          coupon.code,
        type:          coupon.type,
        discountValue: Number(coupon.value),
        discount,
        finalTotal:    Number((orderTotal - discount).toFixed(2)),
      },
    });
  });

  // POST /coupons/:id/redeem — increment usageCount (call after order confirmed)
  fastify.post("/:id/redeem", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const coupon = await fastify.db.coupon.findFirst({ where: { id, storeId: store.id } });
    if (!coupon) throw fastify.httpErrors.notFound("Coupon not found");

    await fastify.db.coupon.update({
      where: { id },
      data: { usageCount: { increment: 1 } },
    });
    return reply.send({ ok: true });
  });
};
