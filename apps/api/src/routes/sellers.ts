import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

export const sellerRoutes: FastifyPluginAsync = async (fastify) => {

  // PATCH /sellers/me — update seller profile / KYC
  fastify.patch("/me", {
    preHandler: [fastify.authenticate],
    schema: {
      body: z.object({
        name:              z.string().min(1).optional(),
        email:             z.string().email().optional(),
        gstin:             z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}$/).optional(),
        pan:               z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/).optional(),
        bankAccountNumber: z.string().optional(),
        bankIfsc:          z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional(),
      }),
    },
  }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const body = request.body as Record<string, string>;

    const seller = await fastify.db.seller.update({
      where: { id: sellerId },
      data: {
        ...body,
        // Trigger KYC submission if GSTIN and PAN provided
        ...(body.gstin && body.pan && { kycStatus: "SUBMITTED" }),
      },
    });

    return reply.send({ ok: true, data: seller });
  });
};
