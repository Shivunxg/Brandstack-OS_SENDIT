import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

// Phone OTP auth — no passwords, matches PRD §5.3 "phone-OTP login"
export const authRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /auth/otp/send
  fastify.post("/otp/send", {
    schema: {
      body: z.object({ phone: z.string().regex(/^[6-9]\d{9}$/, "Invalid Indian mobile number") }),
    },
  }, async (request, reply) => {
    const { phone } = request.body as { phone: string };

    // TODO: integrate SMS provider (Twilio / MSG91)
    // For dev: return OTP in response body (never in production)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Store OTP in Redis with 5-min TTL
    // await redis.setex(`otp:${phone}`, 300, otp);

    fastify.log.info({ phone, otp }, "OTP generated (dev only)");

    return reply.code(200).send({
      ok: true,
      data: {
        message: "OTP sent",
        ...(process.env.NODE_ENV !== "production" && { otp }),
      },
    });
  });

  // POST /auth/otp/verify
  fastify.post("/otp/verify", {
    schema: {
      body: z.object({
        phone: z.string(),
        otp: z.string().length(6),
      }),
    },
  }, async (request, reply) => {
    const { phone, otp } = request.body as { phone: string; otp: string };

    // TODO: const stored = await redis.get(`otp:${phone}`);
    // if (stored !== otp) return reply.code(401).send({ ok: false, error: { code: "INVALID_OTP" } });

    // Upsert seller on first login
    const seller = await fastify.db.seller.upsert({
      where: { phone },
      create: { phone, name: "" },
      update: {},
      include: { store: true },
    });

    const token = fastify.jwt.sign({ sellerId: seller.id, phone });

    return reply.send({
      ok: true,
      data: {
        token,
        seller: {
          id: seller.id,
          phone: seller.phone,
          name: seller.name,
          kycStatus: seller.kycStatus,
          plan: seller.plan,
          hasStore: !!seller.store,
        },
      },
    });
  });

  // GET /auth/me — requires JWT
  fastify.get("/me", {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };

    const seller = await fastify.db.seller.findUniqueOrThrow({
      where: { id: sellerId },
      include: { store: { select: { id: true, slug: true, name: true, isLive: true } } },
    });

    return { ok: true, data: seller };
  });
};
