import fp from "fastify-plugin";
import { FastifyPluginAsync, FastifyRequest } from "fastify";

declare module "fastify" {
  interface FastifyRequest {
    storeSlug: string | null;
  }
}

// Resolves the store slug from the request:
//   - Header: X-Store-Slug (for storefront Next.js server requests)
//   - Query param: ?store=slug (for quick lookups)
//   - Decoded from JWT seller session for dashboard routes
const tenantPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest("storeSlug", null);

  fastify.addHook("onRequest", async (request: FastifyRequest) => {
    const headerSlug = request.headers["x-store-slug"];
    if (headerSlug && typeof headerSlug === "string") {
      request.storeSlug = headerSlug;
      return;
    }
    const querySlug = (request.query as Record<string, string>)["store"];
    if (querySlug) {
      request.storeSlug = querySlug;
    }
  });
};

export default fp(tenantPlugin);
export { tenantPlugin };
