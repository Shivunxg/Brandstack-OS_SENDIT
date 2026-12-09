import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { requireRole } from "../plugins/requireRole.js";
import { Plan } from "@brandstack/db";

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
          fastify.db.adSpendInvoice.aggregate({
            where: storeId ? { storeId } : undefined,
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
            adSpendFees: fees._sum.totalCharged ?? 0,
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

  fastify.patch(
    "/sellers/:sellerId/plan",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async (request, reply) => {
      const { sellerId } = request.params as { sellerId: string };
      const body = z.object({ plan: z.enum(["GROWTH", "SCALE", "SELF_SERVE"]) }).safeParse(request.body);
      if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

      const seller = await fastify.db.seller.update({
        where: { id: sellerId },
        data: { plan: body.data.plan as Plan },
      });
      return { ok: true, data: seller };
    }
  );

  fastify.patch(
    "/sellers/:sellerId/store",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async (request, reply) => {
      const { sellerId } = request.params as { sellerId: string };
      const body = z.object({ isLive: z.boolean() }).safeParse(request.body);
      if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

      const store = await fastify.db.store.findUnique({ where: { sellerId } });
      if (!store) return reply.code(404).send({ ok: false, error: "Store not found" });

      const updated = await fastify.db.store.update({
        where: { id: store.id },
        data: { isLive: body.data.isLive },
      });
      return { ok: true, data: updated };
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
        fastify.db.adSpendInvoice.aggregate({ _sum: { totalCharged: true } }),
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

  // ── Platform-wide Meta Ads ────────────────────────────────

  fastify.get(
    "/ads",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async () => {
      const [campaigns, totalSpend, storesWithMeta, activeCampaigns] = await Promise.all([
        fastify.db.adCampaign.findMany({
          take: 50,
          orderBy: { createdAt: "desc" },
          include: { store: { select: { name: true, slug: true, seller: { select: { name: true } } } } },
        }),
        fastify.db.adCampaign.aggregate({ _sum: { spend: true, impressions: true, purchases: true } }),
        fastify.db.store.count({ where: { metaAdAccountId: { not: null } } }),
        fastify.db.adCampaign.count({ where: { status: "ACTIVE" } }),
      ]);

      return {
        ok: true,
        data: {
          campaigns,
          stats: {
            totalSpend: totalSpend._sum.spend ?? 0,
            totalImpressions: totalSpend._sum.impressions ?? 0,
            totalPurchases: totalSpend._sum.purchases ?? 0,
            storesWithMeta,
            activeCampaigns,
          },
        },
      };
    }
  );

  // ── Platform-wide WhatsApp ────────────────────────────────

  fastify.get(
    "/whatsapp",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async () => {
      const [configs, messageStats, byType] = await Promise.all([
        fastify.db.whatsappConfig.findMany({
          include: { store: { select: { name: true, slug: true, seller: { select: { name: true } } } } },
          orderBy: { createdAt: "desc" },
        }),
        fastify.db.whatsappMessage.aggregate({ _count: true }),
        fastify.db.whatsappMessage.groupBy({ by: ["type"], _count: { _all: true } }),
      ]);

      return {
        ok: true,
        data: {
          configs,
          stats: {
            totalMessages: messageStats._count,
            activeConfigs: configs.filter((c) => c.isActive).length,
            totalConfigs: configs.length,
            byType,
          },
        },
      };
    }
  );

  // ── Billing / ad spend invoice ledger ────────────────────────

  fastify.get(
    "/billing",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async (request) => {
      const { page = 1, limit = 50, status } =
        request.query as { page?: number; limit?: number; status?: string };

      const where = status ? { status: status as "PENDING" | "PAID" | "WAIVED" | "FAILED" } : {};

      const [invoices, total, stats, pendingSum, paidSum] = await Promise.all([
        fastify.db.adSpendInvoice.findMany({
          where,
          skip: (Number(page) - 1) * Number(limit),
          take: Number(limit),
          orderBy: { createdAt: "desc" },
          include: {
            campaign: { select: { id: true, name: true, platform: true, dailyBudget: true } },
            store:    { select: { name: true, seller: { select: { name: true } } } },
          },
        }),
        fastify.db.adSpendInvoice.count({ where }),
        fastify.db.adSpendInvoice.aggregate({
          _sum: { feeAmount: true, gstAmount: true, totalCharged: true },
          _count: true,
        }),
        fastify.db.adSpendInvoice.aggregate({
          where: { status: "PENDING" },
          _sum: { totalCharged: true },
          _count: true,
        }),
        fastify.db.adSpendInvoice.aggregate({
          where: { status: "PAID" },
          _sum: { totalCharged: true },
          _count: true,
        }),
      ]);

      return {
        ok: true,
        data: {
          invoices,
          total,
          page: Number(page),
          limit: Number(limit),
          stats: {
            totalFees:     stats._sum.feeAmount    ?? 0,
            totalGst:      stats._sum.gstAmount    ?? 0,
            totalCharged:  stats._sum.totalCharged ?? 0,
            invoiceCount:  stats._count,
            pendingAmount: pendingSum._sum.totalCharged ?? 0,
            pendingCount:  pendingSum._count,
            paidAmount:    paidSum._sum.totalCharged ?? 0,
            paidCount:     paidSum._count,
          },
        },
      };
    }
  );

  // ── Platform settings ─────────────────────────────────────

  fastify.get(
    "/settings",
    { preHandler: [fastify.authenticate, requireRole("ADMIN")] },
    async () => {
      const [sellerCount, storeCount, productCount, orderCount] = await fastify.db.$transaction([
        fastify.db.seller.count(),
        fastify.db.store.count(),
        fastify.db.product.count(),
        fastify.db.order.count(),
      ]);

      return {
        ok: true,
        data: {
          integrations: {
            meta: { connected: !!process.env.META_SYSTEM_USER_TOKEN, businessManagerId: process.env.META_BUSINESS_MANAGER_ID ?? null },
            swiftship: { connected: !!process.env.SWIFTSHIP_API_KEY },
            supabase: { connected: !!process.env.SUPABASE_URL },
          },
          plans: [
            { name: "GROWTH",    fee: "12% on ad spend",    description: "Platform + managed Meta ads — default" },
            { name: "SCALE",     fee: "₹24,999/mo + 12%",   description: "For ₹50L+/yr brands — dedicated GM" },
            { name: "SELF_SERVE",fee: "₹1,999/mo",          description: "Platform only, no managed ads" },
          ],
          counts: { sellers: sellerCount, stores: storeCount, products: productCount, orders: orderCount },
        },
      };
    }
  );
};
