import { FastifyPluginAsync } from "fastify";
import axios from "axios";
import crypto from "crypto";
import { triggerDeliveryActions, triggerNdrOpsAlert } from "../lib/orderLifecycle.js";
import { buildMetaCampaignConfig, META_GRAPH } from "../lib/metaCampaign.js";
import { autoLinkCampaign } from "../lib/campaignAttribution.js";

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

      // ── Wallet top-up ──
      const walletTx = await fastify.db.walletTransaction.findFirst({
        where: { razorpayOrderId, razorpayPaymentId: null, type: "TOPUP" },
        select: { id: true, walletId: true, amount: true, wallet: { select: { id: true, balance: true } } },
      });
      if (walletTx) {
        const newBalance = (Number(walletTx.wallet.balance) + Number(walletTx.amount)).toFixed(2);
        await fastify.db.$transaction([
          fastify.db.walletTransaction.update({
            where: { id: walletTx.id },
            data: { razorpayPaymentId: paymentId, balanceAfter: newBalance },
          }),
          fastify.db.sellerWallet.update({
            where: { id: walletTx.walletId },
            data: { balance: newBalance, graceUntil: Number(newBalance) > 0 ? null : undefined },
          }),
        ]);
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
  // Store is identified by ?store=<storeId> query param set when registering the webhook URL.
  fastify.post("/swiftship", async (request, reply) => {
    const { store: storeId } = request.query as Record<string, string>;
    const body = request.body as SwiftShipEvent;

    if (!body?.event) return reply.code(400).send({ ok: false, error: "Missing event" });

    // Look up store by query param storeId, or fall back to swiftshipStoreCode from legacy payload
    const store = await fastify.db.store.findFirst({
      where: storeId
        ? { id: storeId }
        : { swiftshipStoreCode: (body as unknown as { store_code?: string }).store_code ?? "" },
      include: { whatsappConfig: true, seller: { select: { plan: true } } },
    });
    if (!store) return reply.code(200).send({ ok: true }); // ack unknown store silently

    // HMAC verification: SwiftShip signs timestamp + "." + rawBody with whsec_... secret
    if (store.swiftshipWebhookSecret) {
      const sig       = request.headers["x-swiftship-signature"] as string;
      const timestamp = request.headers["x-swiftship-timestamp"] as string;
      const rawBody   = JSON.stringify(body);
      const signed    = timestamp ? `${timestamp}.${rawBody}` : rawBody;
      const expected  = crypto
        .createHmac("sha256", store.swiftshipWebhookSecret)
        .update(signed)
        .digest("hex");
      if (!sig || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        return reply.code(400).send({ ok: false, error: "Invalid signature" });
      }
    }

    const { event, eventId, data } = body;
    const awb = data.awbNumber ?? data.awb;

    // ── order.created: new shipment booked in SwiftShip ──────────────────────
    if (event === "order.created") {
      const phone = data.receiver?.phone ?? data.customer?.phone;
      if (!phone) return reply.code(200).send({ ok: true });

      const customerName = data.receiver?.name ?? data.customer?.name ?? "Customer";
      const customer = await fastify.db.customer.upsert({
        where: { storeId_phone: { storeId: store.id, phone } },
        create: { storeId: store.id, phone, name: customerName },
        update: { name: customerName },
      });

      const orderNum    = data.orderNumber ?? data.reference_number ?? `SS-${data.orderId ?? Date.now()}`;
      const orderTotal  = data.codAmount ?? data.cod_amount ?? data.orderAmount ?? data.shipment_value ?? 0;
      const paymentMode = (data.paymentMethod ?? data.payment_mode) === "PREPAID" ? "PREPAID" : "COD";

      const upsertedOrder = await fastify.db.order.upsert({
        where: { storeId_orderNumber: { storeId: store.id, orderNumber: orderNum } },
        create: {
          storeId:         store.id,
          customerId:      customer.id,
          orderNumber:     orderNum,
          source:          data.channel     ?? "swiftship",
          status:          "CONFIRMED",
          paymentMode:     paymentMode as "COD" | "PREPAID",
          paymentStatus:   paymentMode === "PREPAID" ? "PAID" : "PENDING",
          subtotal:        orderTotal,
          total:           orderTotal,
          shippingName:    customerName,
          shippingPhone:   phone,
          shippingLine1:   data.receiver?.address ?? data.customer?.address?.line1 ?? "",
          shippingCity:    data.receiver?.city    ?? data.customer?.address?.city ?? "",
          shippingState:   data.receiver?.state   ?? data.customer?.address?.state ?? "",
          shippingPincode: data.receiver?.pincode ?? data.customer?.address?.pincode ?? "",
          rtoRisk:         "MEDIUM",
          // Attribution — populated when SwiftShip forwards UTM data from Shopify/external storefronts
          utmSource:   data.utmSource   ?? null,
          utmMedium:   data.utmMedium   ?? null,
          utmCampaign: data.utmCampaign ?? null,
          utmContent:  data.utmContent  ?? null,
          fbclid:      data.fbclid      ?? null,
          gclid:       data.gclid       ?? null,
          landingSite: data.landingSite ?? null,
        },
        update: { status: "CONFIRMED" },
      });

      // Auto-attribute to campaign if not already set
      if (!upsertedOrder.adCampaignId) {
        await autoLinkCampaign(
          fastify.db, store.id, upsertedOrder.id,
          upsertedOrder.utmCampaign, `+91${phone}`
        );
      }
    }

    // ── shipment.created: AWB assigned, parcel manifested ────────────────────
    if (event === "shipment.created" && awb) {
      const orderNum = data.orderNumber ?? data.reference_number;
      const order = await findOrderByRef(fastify.db, store.id, orderNum, awb);
      if (order) {
        const shipment = await fastify.db.shipment.upsert({
          where: { orderId: order.id },
          create: {
            orderId:      order.id,
            awb,
            courier:      data.courierPartner ?? data.courier ?? null,
            status:       "PICKED_UP",
            swiftshipId:  data.shipment_id ?? awb,
            trackingUrl:  data.tracking_url ?? null,
          },
          update: {
            awb,
            courier:     data.courierPartner ?? data.courier ?? undefined,
            status:      "PICKED_UP",
            swiftshipId: data.shipment_id ?? awb,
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

    // ── shipment.delivered: delivery confirmed ───────────────────────────────
    if (event === "shipment.delivered" && awb) {
      const orderNum = data.orderNumber ?? data.reference_number;
      const order = await findOrderByRef(fastify.db, store.id, orderNum, awb);
      if (order) {
        await fastify.db.order.update({ where: { id: order.id }, data: { status: "DELIVERED" } });
        await fastify.db.shipment.updateMany({
          where: { orderId: order.id },
          data: {
            status:      "DELIVERED",
            deliveredAt: data.deliveredAt ?? data.delivered_at
              ? new Date(data.deliveredAt ?? data.delivered_at!)
              : new Date(),
          },
        });
        await triggerDeliveryActions(fastify.db, { ...order, store });
      }
    }

    // ── shipment.ndr: failed delivery attempt ────────────────────────────────
    if (event === "shipment.ndr" && awb) {
      const shipment = await fastify.db.shipment.findUnique({
        where: { awb },
        include: { order: { select: { id: true, storeId: true, orderNumber: true } } },
      });
      if (shipment) {
        const attempt = data.attemptCount ?? data.attempt_count ?? 1;
        const reason  = data.ndrReason ?? data.ndr_reason ?? "unspecified";
        await fastify.db.shipment.update({ where: { id: shipment.id }, data: { status: "NDR" } });
        await fastify.db.ndrEvent.create({
          data: { shipmentId: shipment.id, reason, attempt },
        });
        fetch(`${process.env.API_URL ?? "http://localhost:4000"}/whatsapp/send/ndr-rescue`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shipmentId: shipment.id, attempt }),
        }).catch(() => {});
        if (shipment.order) {
          triggerNdrOpsAlert({
            storeId:     shipment.order.storeId,
            orderId:     shipment.order.id,
            orderNumber: shipment.order.orderNumber,
            awb,
            reason,
            attempt,
          });
        }
      }
    }

    // ── shipment.rto: return to origin ───────────────────────────────────────
    if (event === "shipment.rto" && awb) {
      const shipment = await fastify.db.shipment.findUnique({
        where: { awb },
        select: { id: true, orderId: true },
      });
      if (shipment) {
        await fastify.db.shipment.update({ where: { id: shipment.id }, data: { status: "RTO_INITIATED", rtoAt: new Date() } });
        await fastify.db.order.update({ where: { id: shipment.orderId }, data: { status: "RTO_INITIATED" } });
      }
    }

    // Always ACK with 200 — SwiftShip retries on non-200
    void eventId; // idempotency key available for future dedup table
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

// SwiftShip webhook payload — matches their v1 schema (Dec 2026)
type SwiftShipEvent = {
  event:     string;
  eventId?:  string;      // idempotency key
  timestamp?: string;
  data: {
    // order identifiers (camelCase = current API; snake_case = legacy fallback)
    orderId?:         string;
    orderNumber?:     string;
    merchantId?:      string;
    // legacy snake_case equivalents
    order_id?:        string;
    reference_number?: string;
    shipment_id?:     string;

    // shipment fields
    awbNumber?:       string; // current API
    awb?:             string; // legacy
    courierPartner?:  string;
    courier?:         string; // legacy
    tracking_url?:    string;

    // order financials
    orderAmount?:     number;
    codAmount?:       number;
    paymentMethod?:   string;
    // legacy
    payment_mode?:    string;
    cod_amount?:      number;
    shipment_value?:  number;

    // receiver / customer
    receiver?: {
      name?:    string;
      phone:    string;
      address?: string;
      city?:    string;
      state?:   string;
      pincode?: string;
    };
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

    // NDR / delivery
    ndrReason?:    string;
    attemptCount?: number;
    deliveredAt?:  string;
    // legacy
    ndr_reason?:   string;
    attempt_count?: number;
    delivered_at?: string;
    rtoInitiatedAt?: string;
    rtoReason?:    string;

    // Attribution — forwarded from Shopify/external storefront landing_site
    channel?:     string;   // "shopify" | "woocommerce" | "swiftship" | "manual" | "whatsapp"
    utmSource?:   string;
    utmMedium?:   string;
    utmCampaign?: string;
    utmContent?:  string;
    fbclid?:      string;
    gclid?:       string;
    landingSite?: string;

    status?: string;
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
