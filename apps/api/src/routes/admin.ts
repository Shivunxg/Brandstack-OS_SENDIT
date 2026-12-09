import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { requireRole } from "../plugins/requireRole.js";

export const adminRoutes: FastifyPluginAsync = async (fastify) => {

  // ── Auth ──────────────────────────────────────────────────
  // Platform users now authenticate via POST /auth/email/login (Supabase).
  // This /auth/me endpoint validates the token and returns the platform user profile.

  fastify.get(
    "/auth/me",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS", "SUPER_ADMIN")] },
    async (request) => {
      const { sellerId } = request.user;  // sellerId holds platformUser.id for platform users
      const user = await fastify.db.platformUser.findUniqueOrThrow({
        where: { id: sellerId },
        select: { id: true, name: true, email: true, role: true },
      });
      return { ok: true, data: user };
    }
  );

  // ── Sellers (admin-only) ──────────────────────────────────

  fastify.get(
    "/sellers",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request) => {
      const { page = 1, limit = 50, kycStatus, plan } =
        request.query as { page?: number; limit?: number; kycStatus?: string; plan?: string };

      const where = {
        ...(kycStatus && { kycStatus: kycStatus as never }),
        ...(plan && { plan: plan as never }),
      };

      const [sellers, total] = await fastify.db.$transaction([
        fastify.db.seller.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            store: {
              select: { id: true, slug: true, name: true, isLive: true, currency: true },
            },
          },
        }),
        fastify.db.seller.count({ where }),
      ]);

      return { ok: true, data: { sellers, total, page, limit } };
    }
  );

  fastify.get(
    "/sellers/:id",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const seller = await fastify.db.seller.findUnique({
        where: { id },
        include: { store: true },
      });
      if (!seller) return reply.code(404).send({ ok: false, error: "Seller not found" });

      const storeId = seller.store?.id;
      const storeWhere = storeId ? { storeId } : { id: "never" };

      const [orders, orderCount, deliveredCount, products, adCampaigns, whatsappConfig, waCount, fees] =
        await Promise.all([
          fastify.db.order.findMany({
            where: storeWhere,
            take: 25,
            orderBy: { createdAt: "desc" },
            include: { shipment: { select: { awb: true, status: true, courier: true } } },
          }),
          fastify.db.order.aggregate({ where: storeWhere, _count: true, _sum: { total: true } }),
          fastify.db.order.count({ where: { ...storeWhere, status: "DELIVERED" } }),
          fastify.db.product.findMany({
            where: storeWhere,
            take: 25,
            orderBy: { createdAt: "desc" },
            select: {
              id: true, title: true, status: true, price: true, createdAt: true,
              _count: { select: { variants: true } },
            },
          }),
          fastify.db.adCampaign.findMany({
            where: storeWhere,
            take: 25,
            orderBy: { createdAt: "desc" },
          }),
          storeId ? fastify.db.whatsappConfig.findUnique({ where: { storeId } }) : null,
          storeId ? fastify.db.whatsappMessage.count({ where: { storeId } }) : 0,
          fastify.db.platformFee.aggregate({
            where: storeId ? { order: { storeId } } : undefined,
            _sum: { totalCharged: true },
          }),
        ]);

      return {
        ok: true,
        data: {
          seller,
          orders,
          products,
          adCampaigns,
          whatsappConfig,
          stats: {
            totalOrders: orderCount._count,
            gmv: orderCount._sum.total ?? 0,
            deliveredOrders: deliveredCount,
            deliveryRate: orderCount._count > 0
              ? Math.round((deliveredCount / orderCount._count) * 100)
              : 0,
            platformFees: fees._sum.totalCharged ?? 0,
            waMessages: waCount,
            adCampaigns: adCampaigns.length,
            totalAdSpend: adCampaigns.reduce((s, c) => s + Number(c.spend), 0),
          },
        },
      };
    }
  );

  fastify.patch(
    "/sellers/:sellerId/kyc",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async (request, reply) => {
      const { sellerId } = request.params as { sellerId: string };
      const body = z.object({ kycStatus: z.enum(["VERIFIED", "REJECTED"]) }).safeParse(request.body);
      if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

      const seller = await fastify.db.seller.update({
        where: { id: sellerId },
        data: { kycStatus: body.data.kycStatus },
      });
      return { ok: true, data: seller };
    }
  );

  // ── Orders (cross-seller) ─────────────────────────────────

  fastify.get(
    "/orders",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request) => {
      const { page = 1, limit = 50, status, storeId } =
        request.query as { page?: number; limit?: number; status?: string; storeId?: string };

      const where = {
        ...(status && { status: status as never }),
        ...(storeId && { storeId }),
      };

      const [orders, total] = await fastify.db.$transaction([
        fastify.db.order.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            store: { select: { slug: true, name: true } },
            customer: { select: { phone: true, name: true } },
            shipment: { select: { awb: true, status: true, courier: true } },
          },
        }),
        fastify.db.order.count({ where }),
      ]);

      return { ok: true, data: { orders, total, page, limit } };
    }
  );

  // ── Platform metrics ──────────────────────────────────────

  fastify.get(
    "/metrics",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async () => {
      const [
        totalSellers,
        activeSellers,
        pendingKyc,
        totalOrders,
        deliveredOrders,
        totalRevenue,
        totalFees,
      ] = await fastify.db.$transaction([
        fastify.db.seller.count(),
        fastify.db.seller.count({ where: { store: { isLive: true } } }),
        fastify.db.seller.count({ where: { kycStatus: "SUBMITTED" } }),
        fastify.db.order.count(),
        fastify.db.order.count({ where: { status: "DELIVERED" } }),
        fastify.db.order.aggregate({ _sum: { total: true } }),
        fastify.db.platformFee.aggregate({ _sum: { totalCharged: true } }),
      ]);

      return {
        ok: true,
        data: {
          totalSellers,
          activeSellers,
          pendingKyc,
          totalOrders,
          deliveredOrders,
          deliveryRate: totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0,
          totalRevenue: totalRevenue._sum.total ?? 0,
          totalFees: totalFees._sum.totalCharged ?? 0,
        },
      };
    }
  );

  // ── Platform users management (admin-only) ────────────────

  fastify.post(
    "/users",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async (request, reply) => {
      const body = z.object({
        email: z.string().email(),
        password: z.string().min(8),
        name: z.string().min(2),
        role: z.enum(["ADMIN", "OPS"]),
      }).safeParse(request.body);
      if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

      const passwordHash = await bcrypt.hash(body.data.password, 10);
      const user = await fastify.db.platformUser.create({
        data: { email: body.data.email, name: body.data.name, role: body.data.role, passwordHash },
        select: { id: true, email: true, name: true, role: true },
      });
      return reply.code(201).send({ ok: true, data: user });
    }
  );

  fastify.get(
    "/users",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async () => {
      const users = await fastify.db.platformUser.findMany({
        select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      });
      return { ok: true, data: users };
    }
  );
};
