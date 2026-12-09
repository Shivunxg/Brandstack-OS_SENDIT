import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import axios from "axios";

// SwiftShip proxy — all Sendit logistics calls go through here.
// SwiftShip is the native shipping engine; this layer adds auth,
// per-brand tracking, and COD remittance reconciliation.

const SWIFTSHIP_BASE = process.env.SWIFTSHIP_API_URL ?? "https://api.swiftship.sendit.co.in";
const SWIFTSHIP_KEY  = process.env.SWIFTSHIP_API_KEY ?? "";

const swiftship = axios.create({
  baseURL: SWIFTSHIP_BASE,
  headers: {
    Authorization: `Bearer ${SWIFTSHIP_KEY}`,
    "Content-Type": "application/json",
  },
  timeout: 10_000,
});

export const shippingRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /shipping/rates — rate shopping for checkout
  fastify.post("/rates", {
  }, async (request, reply) => {
    const body = request.body as RateRequest;

    // Get store pickup pincode
    const store = await fastify.db.store.findUnique({ where: { slug: body.storeSlug } });
    if (!store?.pickupPincode) throw fastify.httpErrors.badRequest("Store pickup address not configured");

    // Check pincode risk data for COD availability
    const pincodeRisk = await fastify.db.pincodeRisk.findUnique({
      where: { pincode: body.deliveryPincode },
    });

    let swiftshipRates: ShippingRate[];

    try {
      const { data } = await swiftship.post("/v1/rates", {
        pickup_pincode:   store.pickupPincode,
        delivery_pincode: body.deliveryPincode,
        weight:           body.weight,
        length:           body.length ?? 10,
        breadth:          body.breadth ?? 10,
        height:           body.height ?? 10,
        cod_amount:       body.codAmount ?? 0,
      });
      swiftshipRates = data.rates ?? [];
    } catch {
      // Fallback: return estimated rates if SwiftShip is unreachable
      fastify.log.warn("SwiftShip rate API unreachable, using fallback estimates");
      swiftshipRates = fallbackRates(body.deliveryPincode);
    }

    // Annotate with COD availability from pincode risk data
    const rates = swiftshipRates.map((rate) => ({
      ...rate,
      codAvailable: rate.codAvailable && (pincodeRisk?.codAvailable ?? true),
    }));

    return reply.send({ ok: true, data: { rates, pincodeRisk: pincodeRisk ?? null } });
  });

  // POST /shipping/create — create shipment after order confirm
  fastify.post("/create", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { orderId, courier } = request.body as { orderId: string; courier: string };
    const { sellerId } = request.user as { sellerId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const order = await fastify.db.order.findFirst({
      where: { id: orderId, storeId: store.id },
      include: { items: true },
    });
    if (!order) throw fastify.httpErrors.notFound("Order not found");

    // Call SwiftShip to create shipment
    let swiftshipResponse;
    try {
      const { data } = await swiftship.post("/v1/shipments", {
        order_id:  order.id,
        courier,
        pickup_address: {
          name:    store.pickupName,
          phone:   store.pickupPhone,
          address: store.pickupLine1,
          pincode: store.pickupPincode,
          city:    store.pickupCity,
          state:   store.pickupState,
        },
        delivery_address: {
          name:    order.shippingName,
          phone:   order.shippingPhone,
          address: `${order.shippingLine1}${order.shippingLine2 ? ", " + order.shippingLine2 : ""}`,
          pincode: order.shippingPincode,
          city:    order.shippingCity,
          state:   order.shippingState,
        },
        items: order.items.map((item) => ({
          name:     item.title,
          sku:      item.sku ?? "SKU",
          quantity: item.quantity,
          price:    Number(item.price),
        })),
        payment_mode: order.paymentMode,
        cod_amount:   order.paymentMode !== "PREPAID" ? Number(order.total) : 0,
        weight:       0.5, // TODO: sum from product variants
      });
      swiftshipResponse = data;
    } catch (err) {
      fastify.log.error(err, "SwiftShip create shipment failed");
      throw fastify.httpErrors.serviceUnavailable("Shipping service unavailable");
    }

    // Persist shipment record
    const shipment = await fastify.db.shipment.create({
      data: {
        orderId:      order.id,
        swiftshipId:  swiftshipResponse.shipment_id,
        awb:          swiftshipResponse.awb,
        courier,
        status:       "LABEL_CREATED",
        shippingCost: swiftshipResponse.rate,
        codAmount:    order.paymentMode !== "PREPAID" ? Number(order.total) : null,
        labelUrl:     swiftshipResponse.label_url,
        trackingUrl:  swiftshipResponse.tracking_url,
      },
    });

    // Update order status
    await fastify.db.order.update({
      where: { id: order.id },
      data: { status: "PROCESSING" },
    });

    // Fire WhatsApp shipping update (fire-and-forget)
    const API_URL = process.env.API_URL ?? "http://localhost:4000";
    fetch(`${API_URL}/whatsapp/send/shipping-update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shipmentId: shipment.id }),
    }).catch(() => {});

    return reply.code(201).send({ ok: true, data: shipment });
  });

  // GET /shipping/track/:awb — public tracking
  fastify.get("/track/:awb", async (request, reply) => {
    const { awb } = request.params as { awb: string };

    const shipment = await fastify.db.shipment.findUnique({
      where: { awb },
      include: { order: { select: { orderNumber: true, storeId: true, store: { select: { name: true, logoUrl: true } } } } },
    });

    if (!shipment) throw fastify.httpErrors.notFound("Shipment not found");

    // Fetch live status from SwiftShip
    try {
      const { data } = await swiftship.get(`/v1/tracking/${awb}`);
      return reply.send({ ok: true, data: { shipment, tracking: data } });
    } catch {
      return reply.send({ ok: true, data: { shipment, tracking: null } });
    }
  });

  // POST /shipping/webhooks/swiftship — receive SwiftShip tracking events
  fastify.post("/webhooks/swiftship", async (request, reply) => {
    const event = request.body as SwiftShipWebhookEvent;

    const shipment = await fastify.db.shipment.findUnique({ where: { awb: event.awb } });
    if (!shipment) return reply.code(200).send({ ok: true });

    const statusMap: Record<string, string> = {
      "PICKED_UP": "PICKED_UP",
      "IN_TRANSIT": "IN_TRANSIT",
      "OUT_FOR_DELIVERY": "OUT_FOR_DELIVERY",
      "DELIVERED": "DELIVERED",
      "UNDELIVERED": "NDR",
      "RTO_INITIATED": "RTO_INITIATED",
      "RTO_DELIVERED": "RTO_DELIVERED",
    };

    const newStatus = statusMap[event.status] ?? shipment.status;

    await fastify.db.shipment.update({
      where: { awb: event.awb },
      data: {
        status:      newStatus as never,
        deliveredAt: event.status === "DELIVERED" ? new Date() : undefined,
        rtoAt:       event.status === "RTO_DELIVERED" ? new Date() : undefined,
        codCollected: event.status === "DELIVERED" && shipment.codAmount ? true : undefined,
      },
    });

    const API_URL = process.env.API_URL ?? "http://localhost:4000";

    if (event.status === "DELIVERED") {
      await fastify.db.order.update({
        where: { id: shipment.orderId },
        data: { status: "DELIVERED" },
      });
      // Fire CAPI Purchase event for delivery confirmation (better signal quality than order-create)
      fetch(`${API_URL}/ads/capi/purchase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: shipment.orderId }),
      }).catch(() => {});
    }

    if (event.status === "UNDELIVERED") {
      // NDR — fire WhatsApp rescue message
      const updatedShipment = await fastify.db.shipment.findUnique({
        where: { awb: event.awb },
        include: { ndrEvents: true },
      });
      const attempt = (updatedShipment?.ndrEvents?.length ?? 0) + 1;
      fetch(`${API_URL}/whatsapp/send/ndr-rescue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId: shipment.id, attempt }),
      }).catch(() => {});
    }

    if (event.status === "RTO_INITIATED") {
      await fastify.db.order.update({
        where: { id: shipment.orderId },
        data: { status: "RTO_INITIATED" },
      });
    }

    return reply.send({ ok: true });
  });
};

function fallbackRates(pincode: string): ShippingRate[] {
  return [
    { courier: "delhivery", courierDisplayName: "Delhivery", serviceType: "Surface", price: 60, estimatedDays: 4, codAvailable: true },
    { courier: "xpressbees", courierDisplayName: "Xpressbees", serviceType: "Air", price: 85, estimatedDays: 2, codAvailable: true },
  ];
}

type RateRequest = {
  storeSlug: string;
  deliveryPincode: string;
  weight: number;
  length?: number;
  breadth?: number;
  height?: number;
  codAmount?: number;
};

type ShippingRate = {
  courier: string;
  courierDisplayName: string;
  serviceType: string;
  price: number;
  estimatedDays: number;
  codAvailable: boolean;
};

type SwiftShipWebhookEvent = {
  awb: string;
  status: string;
  timestamp: string;
  location?: string;
  remarks?: string;
};
