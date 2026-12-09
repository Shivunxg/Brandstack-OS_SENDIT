import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

const updateSellerSchema = z.object({
  name:              z.string().min(1).optional(),
  email:             z.string().email().optional(),
  gstin:             z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}$/).optional(),
  pan:               z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/).optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc:          z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional(),
});

export const sellerRoutes: FastifyPluginAsync = async (fastify) => {

  fastify.get("/me", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const seller = await fastify.db.seller.findUniqueOrThrow({
      where: { id: sellerId },
      select: {
        id: true, name: true, email: true, phone: true,
        gstin: true, pan: true, bankAccountNumber: true, bankIfsc: true,
        kycStatus: true, createdAt: true,
      },
    });
    return { ok: true, data: seller };
  });

  fastify.patch("/me", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const parsed = updateSellerSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    const body = parsed.data as Record<string, string>;

    const seller = await fastify.db.seller.update({
      where: { id: sellerId },
      data: {
        ...body,
        ...(body.gstin && body.pan && { kycStatus: "SUBMITTED" }),
      },
    });

    return reply.send({ ok: true, data: seller });
  });
};
