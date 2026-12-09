import { FastifyReply, FastifyRequest } from "fastify";

type Role = "SUPER_ADMIN" | "ADMIN" | "OPS" | "OWNER" | "STAFF";

/**
 * Returns a preHandler that verifies the JWT is valid AND the caller
 * has at least one of the required roles.
 *
 * Usage:
 *   fastify.get("/admin/sellers", {
 *     preHandler: [fastify.authenticate, requireRole("ADMIN")],
 *   }, handler);
 */
export function requireRole(...roles: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as { role?: string };
    if (!user?.role || !roles.includes(user.role as Role)) {
      return reply.code(403).send({ ok: false, error: "Forbidden" });
    }
  };
}
