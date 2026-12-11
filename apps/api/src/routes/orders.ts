import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { PaymentMode, RtoRisk } from "@brandstack/db";
import { triggerDeliveryActions } from "../lib/orderLifecycle.js";
import { autoLinkCampaign } from "../lib/campaignAttribution.js";

export const orderRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /orders — create order from storefront checkout
  fastify.post("/", {
  }, async (request, reply) => {
    const body = request.body as OrderCreateBody;

    const store = await fastify.db.store.findUnique({
      where: { slug: body.storeSlug },
    });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    // Load variants with product data
    const variants = await fastify.db.productVariant.findMany({
      where: { id: { in: body.items.map((i) => i.variantId) } },
      include: { product: true },
    });

    // Validate stock
    for (const item of body.items) {
      const variant = variants.find((v) => v.id === item.variantId);
      if (!variant) throw fastify.httpErrors.badRequest(`Variant ${item.variantId} not found`);
      if (variant.stock < item.quantity) {
        throw fastify.httpErrors.conflict(`Insufficient stock for ${variant.product.title}`);
      }
    }

    // Build line items
    const lineItems = body.items.map((item) => {
      const variant = variants.find((v) => v.id === item.variantId)!;
      return {
        variantId: item.variantId,
        productId: variant.productId,
        title: variant.product.title,
        variantTitle: variant.title !== "Default" ? variant.title : null,
        sku: variant.sku,
        price: Number(variant.price),
        quantity: item.quantity,
        imageUrl: variant.imageUrl,
      };
    });

    const subtotal = lineItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

    // Apply coupon if provided
    let discount = 0;
    let couponId: string | undefined;
    if (body.couponCode) {
      const coupon = await fastify.db.coupon.findUnique({
        where: { storeId_code: { storeId: store.id, code: body.couponCode.toUpperCase() } },
      });
      if (coupon && coupon.isActive &&
          (!coupon.expiresAt || coupon.expiresAt > new Date()) &&
          (!coupon.usageLimit || coupon.usageCount < coupon.usageLimit) &&
          (!coupon.minOrderValue || subtotal >= Number(coupon.minOrderValue))) {
        couponId = coupon.id;
        if (coupon.type === "PERCENTAGE") {
          discount = Math.round(subtotal * Number(coupon.value) / 100 * 100) / 100;
          if (coupon.maxDiscount) discount = Math.min(discount, Number(coupon.maxDiscount));
        } else if (coupon.type === "FLAT") {
          discount = Math.min(Number(coupon.value), subtotal);
        }
      }
    }

    const tax = Math.round((subtotal - discount) * 0.18 * 100) / 100;
    const total = subtotal - discount + tax;

    // RTO scoring (rules-based for P0, ML in P2)
    const { score, risk, action } = await scoreRtoRisk(fastify, {
      pincode: body.address.pincode,
      phone: body.address.phone,
      orderValue: total,
      paymentMode: body.paymentMode,
    });

    // Upsert customer
    const customer = await fastify.db.customer.upsert({
      where: { storeId_phone: { storeId: store.id, phone: body.address.phone } },
      create: {
        storeId: store.id,
        phone: body.address.phone,
        name: body.address.name,
        fbclid: body.fbclid,
      },
      update: { name: body.address.name },
    });

    // Generate order number: BS-YYMM-XXXXX
    const now = new Date();
    const prefix = `BS-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const count = await fastify.db.order.count({ where: { storeId: store.id } });
    const orderNumber = `${prefix}-${String(count + 1).padStart(5, "0")}`;

    const order = await fastify.db.order.create({
      data: {
        storeId: store.id,
        customerId: customer.id,
        orderNumber,
        paymentMode: body.paymentMode as PaymentMode,
        subtotal,
        tax,
        total,
        shippingName: body.address.name,
        shippingPhone: body.address.phone,
        shippingLine1: body.address.line1,
        shippingLine2: body.address.line2,
        shippingCity: body.address.city,
        shippingState: body.address.state,
        shippingPincode: body.address.pincode,
        discount,
        couponCode: body.couponCode?.toUpperCase() ?? null,
        couponDiscount: discount,
        rtoScore: score,
        rtoRisk: risk as RtoRisk,
        rtoAction: action,
        source:      body.source      ?? "storefront",
        fbclid:      body.fbclid      ?? null,
        gclid:       body.gclid       ?? null,
        utmSource:   body.utmSource   ?? null,
        utmMedium:   body.utmMedium   ?? null,
        utmCampaign: body.utmCampaign ?? null,
        utmContent:  body.utmContent  ?? null,
        adCampaignId: body.adCampaignId ?? null,
        items: { create: lineItems },
      },
      include: { items: true },
    });

    // Redeem coupon
    if (couponId) {
      await fastify.db.coupon.update({
        where: { id: couponId },
        data: { usageCount: { increment: 1 } },
      });
    }

    // Log RTO event
    await fastify.db.rtoEvent.create({
      data: {
        orderId: order.id,
        score,
        action,
        orderValue: total,
        pincodeRiskScore: null, // populated from SwiftShip data
      },
    });

    // Auto-attribute to campaign if not explicitly tagged
    if (!order.adCampaignId) {
      await autoLinkCampaign(
        fastify.db, store.id, order.id,
        body.utmCampaign ?? null, `+91${body.address.phone}`
      );
    }

    const API_URL = process.env.API_URL ?? "http://localhost:4000";

    // For COD orders, fire order-confirm WhatsApp immediately.
    // PREPAID orders are handled by the Razorpay payment.captured webhook.
    if (body.paymentMode !== "PREPAID") {
      fetch(`${API_URL}/whatsapp/send/order-confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      }).catch(() => {});
    }

    // Fire CAPI Purchase event (fire-and-forget — uses seller's token if set, platform token otherwise)
    fetch(`${API_URL}/ads/capi/purchase`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id }),
    }).catch(() => {});

    // For PREPAID: create a Razorpay order so the storefront can open the payment modal
    let razorpayOrderId: string | null = null;
    let razorpayKeyId: string | null = null;
    if (body.paymentMode === "PREPAID" && store.razorpayKeyId && store.razorpayKeySecret) {
      try {
        const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Basic " + Buffer.from(`${store.razorpayKeyId}:${store.razorpayKeySecret}`).toString("base64"),
          },
          body: JSON.stringify({ amount: Math.round(Number(total) * 100), currency: "INR", receipt: order.orderNumber }),
        });
        const rzData = await rzRes.json() as { id?: string };
        if (rzData.id) {
          razorpayOrderId = rzData.id;
          razorpayKeyId = store.razorpayKeyId;
        }
      } catch { /* non-fatal — storefront shows error if razorpayOrderId is null */ }
    }

    return reply.code(201).send({
      ok: true,
      data: { ...order, razorpayOrderId, razorpayKeyId, storeName: store.name },
    });
  });

  // POST /orders/manual — seller records an order that came via Instagram DM or WhatsApp
  fastify.post("/manual", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as ManualOrderBody;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    // Load products + variants
    const variantIds = body.items.map((i) => i.variantId);
    const variants = await fastify.db.productVariant.findMany({
      where: { id: { in: variantIds }, product: { storeId: store.id } },
      include: { product: true },
    });

    if (variants.length !== variantIds.length) {
      throw fastify.httpErrors.badRequest("One or more products not found in your store");
    }

    // Build line items
    const lineItems = body.items.map((item) => {
      const variant = variants.find((v) => v.id === item.variantId)!;
      return {
        variantId: item.variantId,
        productId: variant.productId,
        title: variant.product.title,
        variantTitle: variant.title !== "Default" ? variant.title : null,
        sku: variant.sku,
        price: item.price ?? Number(variant.price),
        quantity: item.quantity,
        imageUrl: variant.imageUrl,
      };
    });

    const subtotal = lineItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const total = subtotal; // manual orders: seller negotiated price, no extra tax line

    // Upsert customer
    const customer = await fastify.db.customer.upsert({
      where: { storeId_phone: { storeId: store.id, phone: body.phone } },
      create: { storeId: store.id, phone: body.phone, name: body.name },
      update: { name: body.name },
    });

    // Generate order number
    const now = new Date();
    const prefix = `BS-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const count = await fastify.db.order.count({ where: { storeId: store.id } });
    const orderNumber = `${prefix}-${String(count + 1).padStart(5, "0")}`;

    const order = await fastify.db.order.create({
      data: {
        storeId: store.id,
        customerId: customer.id,
        orderNumber,
        paymentMode: body.paymentMode as PaymentMode,
        // Instagram DM / WhatsApp COD orders are assumed confirmed by the seller
        status: "CONFIRMED",
        paymentStatus: body.paymentMode === "PREPAID" ? "PAID" : "PENDING",
        subtotal,
        tax: 0,
        total,
        shippingName: body.name,
        shippingPhone: body.phone,
        shippingLine1: body.address.line1,
        shippingLine2: body.address.line2,
        shippingCity: body.address.city,
        shippingState: body.address.state,
        shippingPincode: body.address.pincode,
        rtoRisk: "LOW", // seller vetted this customer via DM
        rtoScore: 10,
        source:       body.source       ?? "manual",
        adCampaignId: body.adCampaignId ?? null,
        notes: body.notes,
        items: { create: lineItems },
      },
      include: { items: true },
    });

    // Decrement stock
    await Promise.all(
      body.items.map((item) =>
        fastify.db.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: item.quantity } },
        })
      )
    );

    // Update customer counters
    await fastify.db.customer.update({
      where: { id: customer.id },
      data: {
        orderCount: { increment: 1 },
        totalSpend: { increment: total },
      },
    });

    return reply.code(201).send({ ok: true, data: order });
  });

  // PATCH /orders/:id/status — seller manually advances order status
  fastify.patch("/:id/status", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { sellerId } = request.user as { sellerId: string };

    const schema = z.object({
      status: z.enum(["SHIPPED", "DELIVERED", "CANCELLED"]),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const store = await fastify.db.store.findUnique({
      where: { sellerId },
      select: { id: true, slug: true, metaPixelId: true, capiAccessToken: true, seller: { select: { id: true, plan: true, phone: true } } },
    });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const order = await fastify.db.order.findFirst({
      where: { id, storeId: store.id },
      select: { id: true, orderNumber: true, status: true, total: true, shippingPhone: true, storeId: true },
    });
    if (!order) throw fastify.httpErrors.notFound("Order not found");

    const { status } = parsed.data;

    // Validate forward-only state machine
    const allowed: Record<string, string[]> = {
      PENDING:    ["CONFIRMED", "CANCELLED"],
      CONFIRMED:  ["SHIPPED", "CANCELLED"],
      PROCESSING: ["SHIPPED", "CANCELLED"],
      SHIPPED:    ["DELIVERED", "CANCELLED"],
    };
    if (!allowed[order.status]?.includes(status)) {
      return reply.code(400).send({ ok: false, error: `Cannot transition from ${order.status} to ${status}` });
    }

    await fastify.db.order.update({ where: { id: order.id }, data: { status } });

    if (status === "SHIPPED") {
      // Create a placeholder shipment so the order reflects shipped state
      await fastify.db.shipment.upsert({
        where:  { orderId: order.id },
        create: { orderId: order.id, status: "PICKED_UP" },
        update: { status: "PICKED_UP" },
      });
    }

    if (status === "DELIVERED") {
      await fastify.db.shipment.updateMany({
        where: { orderId: order.id },
        data:  { status: "DELIVERED", deliveredAt: new Date() },
      });
      await triggerDeliveryActions(fastify.db, { ...order, total: Number(order.total), store });
    }

    return reply.send({ ok: true, data: { id: order.id, status } });
  });

  // GET /orders/export — download confirmed, unshipped orders as CSV for SwiftShip bulk import
  fastify.get("/export", {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const orders = await fastify.db.order.findMany({
      where: {
        storeId: store.id,
        status: { in: ["PENDING", "CONFIRMED"] },
        shipment: null,
      },
      include: { items: true },
      orderBy: { createdAt: "asc" },
      take: 1000,
    });

    const escape = (v: string | number | null | undefined) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;

    const header = [
      "orderNumber", "customerName", "phone",
      "addressLine1", "city", "state", "pincode",
      "paymentMode", "codAmount", "orderAmount", "items",
    ].join(",");

    const rows = orders.map((o) => {
      const cod = o.paymentMode === "COD" ? Number(o.total).toFixed(2) : "0.00";
      const itemsSummary = o.items
        .map((i) => `${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""} x${i.quantity}`)
        .join("; ");
      return [
        o.orderNumber,
        o.shippingName,
        o.shippingPhone,
        o.shippingLine1,
        o.shippingCity,
        o.shippingState,
        o.shippingPincode,
        o.paymentMode,
        cod,
        Number(o.total).toFixed(2),
        itemsSummary,
      ].map(escape).join(",");
    });

    const csv = [header, ...rows].join("\n");
    const date = new Date().toISOString().slice(0, 10);
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="swiftship-orders-${date}.csv"`);
    return reply.send(csv);
  });

  // GET /orders/ndr — NDR (failed delivery) shipments for the store
  fastify.get("/ndr", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const shipments = await fastify.db.shipment.findMany({
      where: { status: "NDR", order: { storeId: store.id } },
      include: {
        order: {
          select: {
            id: true, orderNumber: true, shippingName: true,
            shippingPhone: true, total: true,
          },
        },
        ndrEvents: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });

    return { ok: true, data: shipments };
  });

  // GET /orders/:id — seller fetches order detail
  fastify.get("/:id", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { sellerId } = request.user as { sellerId: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const order = await fastify.db.order.findFirst({
      where: { id, storeId: store.id },
      include: {
        items: true,
        customer: true,
        shipment: true,
        rtoEvents: { orderBy: { scoreAt: "desc" }, take: 1 },
        fee: true,
      },
    });

    if (!order) throw fastify.httpErrors.notFound("Order not found");

    return { ok: true, data: order };
  });

  // GET /orders — seller lists orders with filters
  fastify.get("/", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const {
      status, paymentMode, page = "1", limit = "50"
    } = request.query as Record<string, string>;

    const store = await fastify.db.store.findUnique({ where: { sellerId } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const where = {
      storeId: store.id,
      ...(status && { status: status as never }),
      ...(paymentMode && { paymentMode: paymentMode as never }),
    };

    const [orders, total] = await fastify.db.$transaction([
      fastify.db.order.findMany({
        where,
        include: { items: true, shipment: { select: { awb: true, status: true, courier: true } } },
        orderBy: { createdAt: "desc" },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      fastify.db.order.count({ where }),
    ]);

    return { ok: true, data: { orders, total } };
  });
};

// Rules-based RTO scoring (P0) — to be replaced by ML model in P2
async function scoreRtoRisk(
  fastify: { db: { pincodeRisk: { findUnique: Function } } },
  input: { pincode: string; phone: string; orderValue: number; paymentMode: string }
) {
  let score = 50; // base score

  // Pincode risk from SwiftShip data
  const pincodeData = await fastify.db.pincodeRisk.findUnique({
    where: { pincode: input.pincode },
  });

  if (pincodeData) {
    const pincodeScore = Math.round(Number(pincodeData.rtoRate) * 100);
    score = Math.round((score + pincodeScore) / 2);
  }

  // High order value = lower risk (committed buyer)
  if (input.orderValue > 2000) score -= 10;
  if (input.orderValue > 5000) score -= 10;

  // Low order value COD = higher risk
  if (input.orderValue < 300 && input.paymentMode === "COD") score += 15;

  // Prepaid = no RTO risk
  if (input.paymentMode === "PREPAID") return { score: 0, risk: "LOW", action: "confirm" };

  score = Math.max(0, Math.min(100, score));

  const risk = score <= 30 ? "LOW" : score <= 70 ? "MEDIUM" : "HIGH";
  const action =
    risk === "LOW" ? "confirm" :
    risk === "MEDIUM" ? "whatsapp_confirm" :
    "partial_cod";

  return { score, risk, action };
}

type ManualOrderBody = {
  source: "instagram_dm" | "whatsapp" | "manual";
  name: string;
  phone: string;
  address: {
    line1: string; line2?: string;
    city: string; state: string; pincode: string;
  };
  paymentMode: "PREPAID" | "COD" | "PARTIAL_COD";
  items: Array<{ variantId: string; quantity: number; price?: number }>;
  notes?: string;
  adCampaignId?: string;
};

type OrderCreateBody = {
  storeSlug: string;
  items: Array<{ variantId: string; quantity: number }>;
  address: {
    name: string; phone: string; line1: string;
    line2?: string; city: string; state: string; pincode: string;
  };
  paymentMode: "PREPAID" | "COD" | "PARTIAL_COD";
  couponCode?: string;
  fbclid?: string;
  gclid?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  source?: string;        // "storefront" | "whatsapp" | "instagram" — defaults to "storefront"
  adCampaignId?: string;
};
