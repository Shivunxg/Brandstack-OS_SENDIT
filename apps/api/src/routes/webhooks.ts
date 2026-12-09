import { FastifyPluginAsync } from "fastify";
import axios from "axios";
import crypto from "crypto";
import { triggerDeliveryActions } from "../lib/orderLifecycle.js";
import { buildMetaCampaignConfig, META_GRAPH } from "../lib/metaCampaign.js";

// Incoming webhooks from payment gateways and Meta
export const webhookRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /webhooks/razorpay — payment confirmation
  fastify.post("/razorpay", async (request, reply) => {
    const signature = request.headers["x-razorpay-signature"] as string;
    const body = JSON.stringify(request.body);
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";

    const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
    if (signature !== expected) {
      return reply.code(400).send({ ok: false, error: "Invalid signature" });
    }

    const event = request.body as RazorpayEvent;

    if (event.event === "payment.captured") {
      const paymentId    = event.payload.payment.entity.id;
      const razorpayOrderId = event.payload.payment.entity.order_id;

      // ── BrandStack order payment ──
      await fastify.db.order.updateMany({
        where: { gatewayOrderId: razorpayOrderId },
        data: {
          paymentStatus:    "PAID",
          gatewayPaymentId: paymentId,
          status:           "CONFIRMED",
        },
      });
      const order = await fastify.db.order.findFirst({ where: { gatewayOrderId: razorpayOrderId } });
      if (order) {
        fetch(`${process.env.API_URL}/whatsapp/send/order-confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id }),
        }).catch(() => {});
      }

      // ── Ad spend invoice payment → activate campaign on Meta ──
      const invoice = await fastify.db.adSpendInvoice.findFirst({
        where: { razorpayOrderId },
        include: {
          campaign: true,
          store:    { select: { metaAdAccountId: true } },
        },
      });
      if (invoice && invoice.campaign.status === "PENDING_PAYMENT") {
        await fastify.db.adSpendInvoice.update({
          where: { id: invoice.id },
          data: { status: "PAID", razorpayPaymentId: paymentId, paidAt: new Date() },
        });

        const META_TOKEN = process.env.META_SYSTEM_USER_TOKEN ?? "";
        const adAccountId = invoice.store.metaAdAccountId;
        let externalId: string | null = null;

        if (adAccountId && META_TOKEN) {
          try {
            const campaignConfig = buildMetaCampaignConfig(
              {
                name:        invoice.campaign.name,
                template:    invoice.campaign.template ?? "advantage_plus",
                dailyBudget: Number(invoice.campaign.dailyBudget ?? 0),
                platform:    String(invoice.campaign.platform),
              },
              null,
            );
            const { data } = await axios.post(
              `${META_GRAPH}/${adAccountId}/campaigns`,
              campaignConfig,
              { params: { access_token: META_TOKEN } }
            );
            externalId = data.id ?? null;
          } catch (err) {
            fastify.log.error({ err, campaignId: invoice.campaignId }, "Meta campaign activation failed after payment");
          }
        }

        await fastify.db.adCampaign.update({
          where: { id: invoice.campaignId },
          data: {
            status:     externalId ? "ACTIVE" : "DRAFT",
            externalId: externalId ?? undefined,
          },
        });
      }
    }

    if (event.event === "payment.failed") {
      await fastify.db.order.updateMany({
        where: { gatewayOrderId: event.payload.payment.entity.order_id },
        data: { paymentStatus: "FAILED", status: "CANCELLED" },
      });
    }

    return reply.send({ ok: true });
  });

  // POST /webhooks/swiftship — delivery status events from SwiftShip
  fastify.post("/swiftship", async (request, reply) => {
    const body = request.body as SwiftShipEvent;
    if (!body?.event || !body?.store_code) return reply.code(400).send({ ok: false, error: "Missing event or store_code" });

    const store = await fastify.db.store.findFirst({
      where: { swiftshipStoreCode: body.store_code },
      include: { whatsappConfig: true },
    });
    if (!store) return reply.code(200).send({ ok: true }); // ack unknown store silently

    // Verify HMAC signature when secret is configured
    if (store.swiftshipWebhookSecret) {
      const sig = request.headers["x-swiftship-signature"] as string;
      const expected = crypto
        .createHmac("sha256", store.swiftshipWebhookSecret)
        .update(JSON.stringify(body))
        .digest("hex");
      if (sig !== expected) return reply.code(400).send({ ok: false, error: "Invalid signature" });
    }

    const { event, data } = body;

    // ── order.created: manual/Instagram order placed directly in SwiftShip ──
    if (event === "order.created" && data.customer?.phone) {
      const customer = await fastify.db.customer.upsert({
        where: { storeId_phone: { storeId: store.id, phone: data.customer.phone } },
        create: { storeId: store.id, phone: data.customer.phone, name: data.customer.name ?? "Customer" },
        update: { name: data.customer.name ?? "Customer" },
      });

      const orderNum = data.reference_number ?? `SS-${data.order_id ?? Date.now()}`;
      const orderTotal = data.cod_amount ?? data.shipment_value ?? 0;
      const paymentMode = data.payment_mode === "PREPAID" ? "PREPAID" : "COD";

      await fastify.db.order.upsert({
        where: { storeId_orderNumber: { storeId: store.id, orderNumber: orderNum } },
        create: {
          storeId:         store.id,
          customerId:      customer.id,
          orderNumber:     orderNum,
          source:          "swiftship",
          status:          "CONFIRMED",
          paymentMode:     paymentMode as "COD" | "PREPAID",
          paymentStatus:   paymentMode === "PREPAID" ? "PAID" : "PENDING",
          subtotal:        orderTotal,
          total:           orderTotal,
          shippingName:    data.customer.name ?? "Customer",
          shippingPhone:   data.customer.phone,
          shippingLine1:   data.customer.address?.line1 ?? "",
          shippingCity:    data.customer.address?.city ?? "",
          shippingState:   data.customer.address?.state ?? "",
          shippingPincode: data.customer.address?.pincode ?? "",
          rtoRisk:         "MEDIUM",
        },
        update: { status: "CONFIRMED" },
      });
    }

    // ── shipment.created: AWB generated, parcel booked ──
    if (event === "shipment.created" && data.awb) {
      const order = await findOrderByRef(fastify.db, store.id, data.reference_number, data.awb);
      if (order) {
        const shipment = await fastify.db.shipment.upsert({
          where: { orderId: order.id },
          create: {
            orderId:      order.id,
            awb:          data.awb,
            courier:      data.courier ?? null,
            status:       "PICKED_UP",
            swiftshipId:  data.shipment_id ?? data.awb,
            trackingUrl:  data.tracking_url ?? null,
          },
          update: {
            awb:         data.awb,
            courier:     data.courier ?? undefined,
            status:      "PICKED_UP",
            swiftshipId: data.shipment_id ?? data.awb,
            trackingUrl: data.tracking_url ?? undefined,
          },
        });
        await fastify.db.order.update({ where: { id: order.id }, data: { status: "SHIPPED" } });
        fetch(`${process.env.API_URL ?? "http://localhost:4000"}/whatsapp/send/shipping-update`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shipmentId: shipment.id }),
        }).catch(() => {});
      }
    }

    // ── shipment.delivered: delivery confirmed ──
    if (event === "shipment.delivered" && data.awb) {
      const order = await findOrderByRef(fastify.db, store.id, data.reference_number, data.awb);
      if (order) {
        await fastify.db.order.update({ where: { id: order.id }, data: { status: "DELIVERED" } });
        await fastify.db.shipment.updateMany({
          where: { orderId: order.id },
          data: { status: "DELIVERED", deliveredAt: data.delivered_at ? new Date(data.delivered_at) : new Date() },
        });
        await triggerDeliveryActions(fastify.db, { ...order, store });
      }
    }

    // ── shipment.ndr: delivery attempt failed ──
    if (event === "shipment.ndr" && data.awb) {
      const shipment = await fastify.db.shipment.findUnique({ where: { awb: data.awb } });
      if (shipment) {
        await fastify.db.shipment.update({ where: { id: shipment.id }, data: { status: "NDR" } });
        await fastify.db.ndrEvent.create({
          data: {
            shipmentId: shipment.id,
            reason:     data.ndr_reason ?? "unspecified",
            attempt:    data.attempt_count ?? 1,
          },
        });
        fetch(`${process.env.API_URL ?? "http://localhost:4000"}/whatsapp/send/ndr-rescue`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shipmentId: shipment.id }),
        }).catch(() => {});
      }
    }

    // ── shipment.rto: return to origin initiated ──
    if (event === "shipment.rto" && data.awb) {
      const shipment = await fastify.db.shipment.findUnique({
        where: { awb: data.awb },
        select: { id: true, orderId: true },
      });
      if (shipment) {
        await fastify.db.shipment.update({ where: { id: shipment.id }, data: { status: "RTO_INITIATED", rtoAt: new Date() } });
        await fastify.db.order.update({ where: { id: shipment.orderId }, data: { status: "RTO_INITIATED" } });
      }
    }

    return reply.send({ ok: true });
  });

  // POST /webhooks/meta — Meta platform events (ad account changes, etc.)
  fastify.post("/meta", async (request, reply) => {
    // Verify hub challenge for subscription setup
    const mode      = (request.query as Record<string,string>)["hub.mode"];
    const token     = (request.query as Record<string,string>)["hub.verify_token"];
    const challenge = (request.query as Record<string,string>)["hub.challenge"];

    if (mode === "subscribe" && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
      return reply.send(challenge);
    }

    // Handle Meta platform events
    const body = request.body as { object: string; entry: Array<unknown> };
    fastify.log.info({ object: body.object }, "Meta webhook received");

    return reply.send({ ok: true });
  });
};

type RazorpayEvent = {
  event: string;
  payload: {
    payment: {
      entity: { id: string; order_id: string; amount: number };
    };
  };
};

type SwiftShipEvent = {
  event: string;
  store_code: string;
  timestamp?: string;
  data: {
    order_id?:        string;
    reference_number?: string;
    shipment_id?:     string;
    awb?:             string;
    courier?:         string;
    tracking_url?:    string;
    payment_mode?:    string;
    cod_amount?:      number;
    shipment_value?:  number;
    ndr_reason?:      string;
    attempt_count?:   number;
    delivered_at?:    string;
    customer?: {
      name?:  string;
      phone:  string;
      address?: {
        line1?:   string;
        city?:    string;
        state?:   string;
        pincode?: string;
      };
    };
  };
};

// Find an order by reference_number or awb lookup (via shipment)
async function findOrderByRef(
  db: { order: { findFirst: Function }; shipment: { findUnique: Function } },
  storeId: string,
  referenceNumber?: string,
  awb?: string
) {
  if (referenceNumber) {
    const o = await db.order.findFirst({ where: { storeId, orderNumber: referenceNumber } });
    if (o) return o;
  }
  if (awb) {
    const shipment = await db.shipment.findUnique({
      where: { awb },
      select: { orderId: true, order: { select: { id: true, storeId: true, orderNumber: true, total: true, shippingPhone: true } } },
    });
    if (shipment?.order?.storeId === storeId) return shipment.order;
  }
  return null;
}
