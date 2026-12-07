import { FastifyPluginAsync } from "fastify";
import crypto from "crypto";

// Incoming webhooks from payment gateways and Meta
export const webhookRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /webhooks/razorpay — payment confirmation
  fastify.post("/razorpay", async (request, reply) => {
    const signature = request.headers["x-razorpay-signature"] as string;
    const body = JSON.stringify(request.body);
    const secret = process.env.RAZORPAY_KEY_SECRET ?? "";

    const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
    if (signature !== expected) {
      return reply.code(400).send({ ok: false, error: "Invalid signature" });
    }

    const event = request.body as RazorpayEvent;

    if (event.event === "payment.captured") {
      const paymentId = event.payload.payment.entity.id;
      const orderId = event.payload.payment.entity.order_id;

      await fastify.db.order.updateMany({
        where: { gatewayOrderId: orderId },
        data: {
          paymentStatus:   "PAID",
          gatewayPaymentId: paymentId,
          status:          "CONFIRMED",
        },
      });

      // Queue WhatsApp order confirm
      const order = await fastify.db.order.findFirst({ where: { gatewayOrderId: orderId } });
      if (order) {
        // Fire and forget
        fetch(`${process.env.API_URL}/whatsapp/send/order-confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id }),
        }).catch(() => {});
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
