import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireRole } from "../plugins/requireRole.js";

export const opsRoutes: FastifyPluginAsync = async (fastify) => {

  // ── NDR Queue ─────────────────────────────────────────────

  fastify.get(
    "/ndr",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request) => {
      const { page = 1, limit = 50, reason } =
        request.query as { page?: number; limit?: number; reason?: string };

      const where = {
        status: "NDR" as never,
        ...(reason && { ndrEvents: { some: { reason } } }),
      };

      const [shipments, total] = await fastify.db.$transaction([
        fastify.db.shipment.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { updatedAt: "desc" },
          include: {
            order: {
              select: {
                orderNumber: true,
                total: true,
                paymentMode: true,
                rtoRisk: true,
                shippingName: true,
                shippingPhone: true,
                shippingCity: true,
                shippingState: true,
                shippingPincode: true,
                store: { select: { slug: true, name: true } },
              },
            },
            ndrEvents: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        }),
        fastify.db.shipment.count({ where }),
      ]);

      return { ok: true, data: { shipments, total, page, limit } };
    }
  );

  fastify.post(
    "/ndr/:shipmentId/resolve",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request, reply) => {
      const { shipmentId } = request.params as { shipmentId: string };
      const body = z.object({
        resolvedVia: z.enum(["whatsapp_confirm", "reschedule", "prepaid_convert", "rto"]),
        courierNote: z.string().optional(),
      }).safeParse(request.body);
      if (!body.success) return reply.code(400).send({ ok: false, error: body.error.flatten() });

      const shipment = await fastify.db.shipment.findUniqueOrThrow({
        where: { id: shipmentId },
        include: { ndrEvents: { orderBy: { createdAt: "desc" }, take: 1 } },
      });

      const latestNdr = shipment.ndrEvents[0];
      if (!latestNdr) return reply.code(404).send({ ok: false, error: "No NDR event found" });

      await fastify.db.$transaction([
        fastify.db.ndrEvent.update({
          where: { id: latestNdr.id },
          data: {
            resolvedVia: body.data.resolvedVia,
            resolvedAt: new Date(),
            ...(body.data.courierNote && { courierNote: body.data.courierNote }),
          },
        }),
        ...(body.data.resolvedVia === "rto"
          ? [fastify.db.shipment.update({
              where: { id: shipmentId },
              data: { status: "RTO_INITIATED" },
            })]
          : []),
      ]);

      return { ok: true };
    }
  );

  // ── Shipments (cross-seller view) ─────────────────────────

  fastify.get(
    "/shipments",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request) => {
      const { page = 1, limit = 50, status, courier, storeId } =
        request.query as { page?: number; limit?: number; status?: string; courier?: string; storeId?: string };

      const where = {
        ...(status && { status: status as never }),
        ...(courier && { courier }),
        ...(storeId && { order: { storeId } }),
      };

      const [shipments, total] = await fastify.db.$transaction([
        fastify.db.shipment.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            order: {
              select: {
                orderNumber: true,
                total: true,
                paymentMode: true,
                rtoRisk: true,
                store: { select: { slug: true, name: true } },
              },
            },
          },
        }),
        fastify.db.shipment.count({ where }),
      ]);

      return { ok: true, data: { shipments, total, page, limit } };
    }
  );

  // ── Escalations (high-RTO + NDR cross-seller) ─────────────

  fastify.get(
    "/escalations",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async () => {
      const orders = await fastify.db.order.findMany({
        where: {
          rtoRisk: "HIGH",
          status: { in: ["PENDING", "CONFIRMED", "PROCESSING"] },
        },
        take: 100,
        orderBy: { createdAt: "desc" },
        include: {
          store: { select: { slug: true, name: true } },
          customer: { select: { phone: true, name: true, rtoCount: true, orderCount: true } },
          shipment: { select: { status: true, awb: true, courier: true } },
        },
      });

      return { ok: true, data: { orders } };
    }
  );

  // ── COD remittance tracking ───────────────────────────────

  fastify.get(
    "/cod-remittance",
    { preHandler: [fastify.authenticate, requireRole("ADMIN", "OPS")] },
    async (request) => {
      const { storeId, remitted } =
        request.query as { storeId?: string; remitted?: string };

      const where = {
        status: "DELIVERED" as never,
        order: { paymentMode: "COD" as never, ...(storeId && { storeId }) },
        codCollected: true,
        ...(remitted !== undefined && { codRemitted: remitted === "true" }),
      };

      const shipments = await fastify.db.shipment.findMany({
        where,
        take: 200,
        orderBy: { deliveredAt: "desc" },
        include: {
          order: {
            select: {
              orderNumber: true,
              total: true,
              store: { select: { slug: true, name: true } },
              customer: { select: { name: true, phone: true } },
            },
          },
        },
      });

      const pending = shipments.filter((s) => !s.codRemitted);
      const pendingTotal = pending.reduce((acc, s) => acc + Number(s.codAmount ?? 0), 0);

      return { ok: true, data: { shipments, pendingCount: pending.length, pendingTotal } };
    }
  );
};
