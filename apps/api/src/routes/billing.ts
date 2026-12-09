import { FastifyPluginAsync } from "fastify";

export const billingRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /billing/invoices — paginated ad spend invoices for the authenticated seller
  fastify.get("/invoices", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const [invoices, total] = await Promise.all([
      fastify.db.adSpendInvoice.findMany({
        where: { storeId: store.id },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
        orderBy: { createdAt: "desc" },
        include: {
          campaign: { select: { id: true, name: true, platform: true, status: true, dailyBudget: true } },
        },
      }),
      fastify.db.adSpendInvoice.count({ where: { storeId: store.id } }),
    ]);

    return { ok: true, data: { invoices, total, page: Number(page), limit: Number(limit) } };
  });

  // GET /billing/summary — totals by status for the seller's dashboard widget
  fastify.get("/summary", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const [all, pending, paid] = await Promise.all([
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id },
        _sum: { totalCharged: true },
        _count: true,
      }),
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id, status: "PENDING" },
        _sum: { totalCharged: true },
        _count: true,
      }),
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id, status: "PAID" },
        _sum: { totalCharged: true },
        _count: true,
      }),
    ]);

    return {
      ok: true,
      data: {
        totalSpend:    all._sum.totalCharged  ?? 0,
        totalCount:    all._count,
        pendingAmount: pending._sum.totalCharged ?? 0,
        pendingCount:  pending._count,
        paidAmount:    paid._sum.totalCharged    ?? 0,
        paidCount:     paid._count,
      },
    };
  });
};
