import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { PaymentMode, RtoRisk } from "@brandstack/db";

export const orderRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /orders — create order from storefront checkout
  fastify.post("/", {
    schema: {
      body: z.object({
        storeSlug: z.string(),
        items: z.array(z.object({
          variantId: z.string(),
          quantity: z.number().int().positive(),
        })).min(1),
        address: z.object({
          name: z.string().min(1),
          phone: z.string().regex(/^[6-9]\d{9}$/),
          line1: z.string().min(1),
          line2: z.string().optional(),
          city: z.string().min(1),
          state: z.string().min(1),
          pincode: z.string().regex(/^\d{6}$/),
        }),
        paymentMode: z.enum(["PREPAID", "COD", "PARTIAL_COD"]),
        couponCode: z.string().optional(),
        fbclid: z.string().optional(),
        utmSource: z.string().optional(),
        utmCampaign: z.string().optional(),
      }),
    },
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
    const tax = Math.round(subtotal * 0.18 * 100) / 100;
    const total = subtotal + tax;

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
        rtoScore: score,
        rtoRisk: risk as RtoRisk,
        rtoAction: action,
        fbclid: body.fbclid,
        utmSource: body.utmSource,
        utmCampaign: body.utmCampaign,
        items: { create: lineItems },
      },
      include: { items: true },
    });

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

    // Trigger WhatsApp COD confirm if HIGH risk
    if (body.paymentMode === "COD" && risk === "HIGH") {
      // TODO: queue WhatsApp OTP confirm message
    }

    return reply.code(201).send({ ok: true, data: order });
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
  utmSource?: string;
  utmCampaign?: string;
};
