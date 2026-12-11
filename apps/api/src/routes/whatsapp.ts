import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import axios from "axios";
import type { WaMessageStatus } from "@brandstack/db";

// WhatsApp Business API layer — via BSP (Gupshup default).
// Handles transactional messages (order confirm, shipping, NDR rescue)
// and retention campaigns (cart recovery, broadcasts).
// All messages are queued in DB first, then dispatched.

export const whatsappRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /whatsapp/send/order-confirm
  fastify.post("/send/order-confirm", async (request, reply) => {
    const { orderId } = request.body as { orderId: string };

    const order = await fastify.db.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        store: { include: { whatsappConfig: true } },
      },
    });

    if (!order || !order.store.whatsappConfig?.isActive) {
      return reply.send({ ok: true, data: { skipped: true } });
    }

    const templateVars = {
      order_number: order.orderNumber,
      store_name:   order.store.name,
      total:        `₹${Number(order.total).toLocaleString("en-IN")}`,
      items_count:  order.items.length.toString(),
      payment_mode: order.paymentMode === "PREPAID" ? "Paid online" : "Cash on delivery",
    };

    const message = await fastify.db.whatsappMessage.create({
      data: {
        storeId:      order.storeId,
        to:           `+91${order.shippingPhone}`,
        type:         "ORDER_CONFIRM",
        templateName: "order_confirm",
        content:      templateVars,
      },
    });

    // Dispatch via BSP
    const sent = await dispatchViaGupshup(
      order.store.whatsappConfig,
      `+91${order.shippingPhone}`,
      "order_confirm",
      templateVars
    );

    if (sent.messageId) {
      await fastify.db.whatsappMessage.update({
        where: { id: message.id },
        data: { status: "SENT", externalId: sent.messageId, sentAt: new Date() },
      });
    }

    return reply.send({ ok: true, data: { messageId: sent.messageId } });
  });

  // POST /whatsapp/send/shipping-update
  fastify.post("/send/shipping-update", async (request, reply) => {
    const { shipmentId } = request.body as { shipmentId: string };

    const shipment = await fastify.db.shipment.findUnique({
      where: { id: shipmentId },
      include: {
        order: {
          include: { store: { include: { whatsappConfig: true } } },
        },
      },
    });

    if (!shipment || !shipment.order.store.whatsappConfig?.isActive) {
      return reply.send({ ok: true, data: { skipped: true } });
    }

    const { order } = shipment;
    const templateVars = {
      order_number:   order.orderNumber,
      store_name:     order.store.name,
      courier:        shipment.courier ?? "our courier partner",
      awb:            shipment.awb ?? "",
      tracking_url:   shipment.trackingUrl ?? `https://brandstack.in/track/${shipment.awb}`,
      status:         formatShipmentStatus(shipment.status),
    };

    await dispatchAndLog(fastify, {
      storeId:      order.storeId,
      to:           `+91${order.shippingPhone}`,
      type:         "SHIPPING_UPDATE",
      templateName: "shipping_update",
      content:      templateVars,
      config:       order.store.whatsappConfig,
    });

    return reply.send({ ok: true });
  });

  // POST /whatsapp/send/ndr-rescue — NDR failed delivery → reschedule/convert
  fastify.post("/send/ndr-rescue", async (request, reply) => {
    const { shipmentId, attempt } = request.body as { shipmentId: string; attempt: number };

    const shipment = await fastify.db.shipment.findUnique({
      where: { id: shipmentId },
      include: {
        order: { include: { store: { include: { whatsappConfig: true } } } },
      },
    });

    if (!shipment || !shipment.order.store.whatsappConfig?.isActive) {
      return reply.send({ ok: true, data: { skipped: true } });
    }

    const { order } = shipment;
    const ndrBaseUrl = process.env.NEXT_PUBLIC_API_URL;

    const templateVars = {
      order_number:       order.orderNumber,
      store_name:         order.store.name,
      attempt:            attempt.toString(),
      reschedule_url:     `${ndrBaseUrl}/ndr/${order.id}/reschedule`,
      prepaid_convert_url: `${ndrBaseUrl}/ndr/${order.id}/convert-prepaid`,
    };

    await dispatchAndLog(fastify, {
      storeId:      order.storeId,
      to:           `+91${order.shippingPhone}`,
      type:         "NDR_RESCUE",
      templateName: "ndr_rescue",
      content:      templateVars,
      config:       order.store.whatsappConfig,
    });

    // Log NDR event
    await fastify.db.ndrEvent.create({
      data: {
        shipmentId: shipment.id,
        reason:     "undelivered",
        attempt,
      },
    });

    return reply.send({ ok: true });
  });

  // POST /whatsapp/send/cart-recovery (P1 — retention)
  fastify.post("/send/cart-recovery", async (request, reply) => {
    const { customerId, storeId, cartValue, cartUrl } = request.body as CartRecoveryBody;

    const customer = await fastify.db.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw fastify.httpErrors.notFound("Customer not found");

    const config = await fastify.db.whatsappConfig.findUnique({ where: { storeId } });
    if (!config?.isActive) return reply.send({ ok: true, data: { skipped: true } });

    const templateVars = {
      customer_name: customer.name ?? "there",
      cart_value:    `₹${cartValue.toLocaleString("en-IN")}`,
      cart_url:      cartUrl,
    };

    await dispatchAndLog(fastify, {
      storeId,
      to:           customer.phone,
      type:         "CART_RECOVERY",
      templateName: "cart_recovery",
      content:      templateVars,
      config,
    });

    return reply.send({ ok: true });
  });

  // POST /whatsapp/inbound — Gupshup inbound message webhook
  // When a customer messages the seller's WhatsApp number (e.g. from a Click-to-WhatsApp ad),
  // auto-reply with the store's order capture page link.
  fastify.post("/inbound", async (request, reply) => {
    const body = request.body as {
      app?: string;
      type?: string;
      payload?: {
        source?: string;      // customer's phone
        type?:   string;      // "text" | "image" etc.
        payload?: { text?: string };
        sender?:  { phone?: string; name?: string };
      };
      // Some Gupshup plans send flat fields
      phone?: string;
      waNumber?: string;      // seller's WA number = phoneNumberId
    };

    // Identify seller's WhatsApp number from payload
    const sellerPhone = body.waNumber ?? body.app ?? null;
    const customerPhone = body.payload?.source ?? body.payload?.sender?.phone ?? null;
    if (!customerPhone) return reply.code(200).send({ ok: true });

    // Look up store by WhatsApp config phone number
    let storeSlug: string | null = null;
    if (sellerPhone) {
      const config = await fastify.db.whatsappConfig.findFirst({
        where: { phoneNumberId: sellerPhone, isActive: true },
        select: { store: { select: { slug: true } } },
      });
      storeSlug = config?.store?.slug ?? null;
    }

    if (!storeSlug) return reply.code(200).send({ ok: true });

    const storeFrontUrl = process.env.STOREFRONT_URL ?? "https://brandstack.in";
    const orderLink     = `${storeFrontUrl}/s/${storeSlug}/order?ref=wa_inbound&utm_source=whatsapp&utm_medium=inbound`;

    // Auto-reply with order link via Gupshup
    const config = await fastify.db.whatsappConfig.findFirst({
      where: { store: { slug: storeSlug }, isActive: true },
      select: { phoneNumberId: true, accessToken: true },
    });

    if (config?.phoneNumberId && config.accessToken) {
      try {
        await fetch("https://api.gupshup.io/wa/api/v1/msg", {
          method: "POST",
          headers: { apikey: config.accessToken, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            channel:     "whatsapp",
            source:      config.phoneNumberId,
            destination: customerPhone,
            message: JSON.stringify({
              type: "text",
              text: `Hi! 👋 Tap the link below to place your order instantly:\n\n${orderLink}\n\nFill in your details, pick your products, and confirm. We'll send you WhatsApp updates! 🚀`,
            }),
            "src.name": storeSlug,
          }).toString(),
          signal: AbortSignal.timeout(8_000),
        });
      } catch (err) {
        fastify.log.warn({ err, storeSlug }, "Inbound WA auto-reply failed");
      }
    }

    return reply.code(200).send({ ok: true });
  });

  // GET /whatsapp/messages — message log for a store
  // GET /whatsapp/broadcasts — list broadcast campaigns
  fastify.get("/broadcasts", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const broadcasts = await fastify.db.whatsappBroadcast.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { ok: true, data: broadcasts };
  });

  // POST /whatsapp/broadcasts — create a broadcast campaign
  fastify.post("/broadcasts", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const schema = z.object({
      name:         z.string().min(2).max(100),
      templateName: z.string().min(2).max(80),
      segment:      z.enum(["ALL", "COD_ONLY", "PREPAID_ONLY", "RTO_RISK"]).default("ALL"),
      scheduledAt:  z.string().datetime().optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const broadcast = await fastify.db.whatsappBroadcast.create({
      data: {
        storeId:      store.id,
        name:         parsed.data.name,
        templateName: parsed.data.templateName,
        segment:      parsed.data.segment,
        status:       parsed.data.scheduledAt ? "SCHEDULED" : "DRAFT",
        scheduledAt:  parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      },
    });

    return reply.code(201).send({ ok: true, data: broadcast });
  });

  // POST /whatsapp/broadcasts/:id/send — dispatch a broadcast to its customer segment
  fastify.post("/broadcasts/:id/send", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };

    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      include: { whatsappConfig: true },
    });
    if (!store) throw fastify.httpErrors.notFound("Store not found");
    if (!store.whatsappConfig?.isActive) {
      return reply.code(400).send({ ok: false, error: "WhatsApp is not configured or inactive" });
    }

    const broadcast = await fastify.db.whatsappBroadcast.findFirst({
      where: { id, storeId: store.id },
    });
    if (!broadcast) throw fastify.httpErrors.notFound("Broadcast not found");
    if (broadcast.status === "SENDING" || broadcast.status === "SENT") {
      return reply.code(400).send({ ok: false, error: `Broadcast is already ${broadcast.status.toLowerCase()}` });
    }

    // Mark sending immediately so double-clicks are rejected
    await fastify.db.whatsappBroadcast.update({ where: { id }, data: { status: "SENDING" } });

    // Fetch customers for the segment (max 1 000)
    const customers = await fastify.db.customer.findMany({
      where: buildSegmentWhere(broadcast.segment, store.id),
      select: { id: true, phone: true, name: true },
      take: 1000,
    });

    let totalSent = 0;
    let totalFailed = 0;
    const recipientRows: {
      broadcastId: string; customerId: string | null; phone: string;
      status: WaMessageStatus; sentAt: Date | null;
    }[] = [];

    for (const customer of customers) {
      const sent = await dispatchViaGupshup(
        store.whatsappConfig,
        customer.phone,
        broadcast.templateName,
        { customer_name: customer.name ?? "Customer", store_name: store.name }
      );
      if (sent.messageId) {
        totalSent++;
        recipientRows.push({ broadcastId: id, customerId: customer.id, phone: customer.phone, status: "SENT" as const, sentAt: new Date() });
      } else {
        totalFailed++;
        recipientRows.push({ broadcastId: id, customerId: customer.id, phone: customer.phone, status: "FAILED" as const, sentAt: null });
      }
    }

    await fastify.db.whatsappBroadcastRecipient.createMany({ data: recipientRows, skipDuplicates: true });
    await fastify.db.whatsappBroadcast.update({
      where: { id },
      data: {
        status:      customers.length > 0 && totalFailed === customers.length ? "FAILED" : "SENT",
        totalSent,
        totalFailed,
        sentAt:      new Date(),
      },
    });

    return reply.send({ ok: true, data: { totalSent, totalFailed, total: customers.length } });
  });

  // POST /whatsapp/send/low-balance — alert seller when wallet is running low
  fastify.post("/send/low-balance", async (request, reply) => {
    const { sellerId, balance } = request.body as { sellerId: string; balance: number };

    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      include: {
        whatsappConfig: true,
        seller: { select: { phone: true, name: true } },
      },
    });
    if (!store?.seller?.phone) return reply.send({ ok: true, data: { skipped: true } });

    const wallet = await fastify.db.sellerWallet.findUnique({ where: { sellerId } });
    if (!wallet) return reply.send({ ok: true, data: { skipped: true } });

    // Rate-limit: one alert per 24 h
    if (wallet.lowBalanceAlertSentAt) {
      const hoursSince = (Date.now() - wallet.lowBalanceAlertSentAt.getTime()) / 3_600_000;
      if (hoursSince < 24) return reply.send({ ok: true, data: { skipped: true, reason: "alerted within 24h" } });
    }

    await fastify.db.sellerWallet.update({
      where: { id: wallet.id },
      data: { lowBalanceAlertSentAt: new Date() },
    });

    const sellerPhone = `+91${store.seller.phone.replace(/\D/g, "").slice(-10)}`;
    const dashboardUrl = `${process.env.STOREFRONT_URL ?? "https://brandstack.in"}/dashboard/billing`;

    if (store.whatsappConfig?.isActive) {
      await dispatchViaGupshup(store.whatsappConfig, sellerPhone, "low_balance_alert", {
        seller_name:  store.seller.name ?? "there",
        balance:      `₹${Number(balance).toFixed(0)}`,
        topup_url:    dashboardUrl,
      });
    }

    return reply.send({ ok: true });
  });

  fastify.get("/messages", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const { type, page = "1" } = request.query as Record<string, string>;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const messages = await fastify.db.whatsappMessage.findMany({
      where: {
        storeId: store.id,
        ...(type && { type: type as never }),
      },
      orderBy: { createdAt: "desc" },
      skip:  (Number(page) - 1) * 50,
      take: 50,
    });

    return { ok: true, data: messages };
  });
};

// ── BSP dispatch helpers ──────────────────────────────────

async function dispatchViaGupshup(
  config: { phoneNumberId: string | null; accessToken: string | null } | null,
  to: string,
  templateName: string,
  vars: Record<string, string>
): Promise<{ messageId: string | null; error: string | null }> {
  if (!config || !config.phoneNumberId || !config.accessToken) {
    return { messageId: null, error: "WhatsApp not configured" };
  }

  try {
    const { data } = await axios.post(
      "https://api.gupshup.io/wa/api/v1/template/msg",
      {
        channel: "whatsapp",
        source:  config.phoneNumberId,
        destination: to,
        template: JSON.stringify({
          id: templateName,
          params: Object.values(vars),
        }),
      },
      {
        headers: {
          apikey: config.accessToken,
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );
    return { messageId: data.messageId ?? null, error: null };
  } catch (err) {
    return { messageId: null, error: String(err) };
  }
}

async function dispatchAndLog(
  fastify: { db: { whatsappMessage: { create: Function; update: Function } } },
  opts: {
    storeId: string;
    to: string;
    type: string;
    templateName: string;
    content: Record<string, string>;
    config: { phoneNumberId: string | null; accessToken: string | null } | null;
  }
) {
  const message = await fastify.db.whatsappMessage.create({
    data: {
      storeId:      opts.storeId,
      to:           opts.to,
      type:         opts.type,
      templateName: opts.templateName,
      content:      opts.content,
    },
  });

  const sent = await dispatchViaGupshup(opts.config, opts.to, opts.templateName, opts.content);

  await fastify.db.whatsappMessage.update({
    where: { id: message.id },
    data: sent.messageId
      ? { status: "SENT", externalId: sent.messageId, sentAt: new Date() }
      : { status: "FAILED", failReason: sent.error },
  });

  return sent;
}

function formatShipmentStatus(status: string): string {
  const labels: Record<string, string> = {
    PICKED_UP:         "picked up",
    IN_TRANSIT:        "in transit",
    OUT_FOR_DELIVERY:  "out for delivery",
    DELIVERED:         "delivered",
    NDR:               "delivery attempted",
  };
  return labels[status] ?? status.toLowerCase().replace(/_/g, " ");
}

function buildSegmentWhere(segment: string, storeId: string) {
  if (segment === "COD_ONLY")     return { storeId, orders: { some: { paymentMode: "COD"     as const } } };
  if (segment === "PREPAID_ONLY") return { storeId, orders: { some: { paymentMode: "PREPAID" as const } } };
  if (segment === "RTO_RISK")     return { storeId, rtoCount: { gt: 0 } };
  return { storeId };
}

type CartRecoveryBody = {
  customerId: string;
  storeId: string;
  cartValue: number;
  cartUrl: string;
};
