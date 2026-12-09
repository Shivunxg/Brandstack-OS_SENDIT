import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";

import { authRoutes } from "./routes/auth.js";
import { sellerRoutes } from "./routes/sellers.js";
import { storeRoutes } from "./routes/stores.js";
import { productRoutes } from "./routes/products.js";
import { orderRoutes } from "./routes/orders.js";
import { shippingRoutes } from "./routes/shipping.js";
import { adsRoutes } from "./routes/ads.js";
import { whatsappRoutes } from "./routes/whatsapp.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { adminRoutes } from "./routes/admin.js";
import { opsRoutes } from "./routes/ops.js";
import { importRoutes } from "./routes/import.js";
import { tenantPlugin } from "./plugins/tenant.js";
import { prismaPlugin } from "./plugins/prisma.js";
import { supabasePlugin } from "./plugins/supabase.js";

const app = Fastify({
  logger: process.env.NODE_ENV !== "production"
    ? { level: "info", transport: { target: "pino-pretty" } }
    : { level: "warn" },
});

async function bootstrap() {
  // ── Plugins ──────────────────────────────────────────────
  await app.register(cors, {
    origin:
      process.env.NODE_ENV === "production"
        ? ["https://brandstack.in", "https://dashboard.brandstack.in"]
        : true,
    credentials: true,
  });

  await app.register(sensible);
  await app.register(supabasePlugin);

  // Decorate authenticate — verifies Supabase JWT and attaches seller/platform user to request
  app.decorate("authenticate", async (request: import("fastify").FastifyRequest, reply: import("fastify").FastifyReply) => {
    try {
      const authHeader = request.headers.authorization;
      if (!authHeader?.startsWith("Bearer ")) throw new Error("No token");
      const token = authHeader.slice(7);

      const { data: { user }, error } = await app.supabase.auth.getUser(token);
      if (error || !user) throw new Error("Invalid token");

      const metaRole = (user.app_metadata?.role as string) ?? "SELLER";

      if (metaRole === "ADMIN" || metaRole === "OPS" || metaRole === "SUPER_ADMIN") {
        const platformUser = await app.db.platformUser.findUnique({ where: { supabaseId: user.id } });
        if (!platformUser || !platformUser.isActive) throw new Error("Platform user not found");
        (request as any).user = {
          supabaseId: user.id,
          sellerId: platformUser.id,
          role: platformUser.role,
          email: platformUser.email,
        };
      } else {
        // Seller (OWNER or STAFF)
        let seller = await app.db.seller.findUnique({ where: { supabaseId: user.id } });
        if (!seller) {
          // Auto-create on first visit (phone OTP flow — seller created by auth route already)
          throw new Error("Seller profile not found");
        }
        (request as any).user = {
          supabaseId: user.id,
          sellerId: seller.id,
          role: seller.role,
          phone: seller.phone ?? undefined,
          email: seller.email ?? undefined,
        };
      }
    } catch (err) {
      reply.code(401).send({ ok: false, error: "Unauthorized" });
    }
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    // Higher limit for storefront read routes
    keyGenerator: (request) =>
      request.headers["x-forwarded-for"]?.toString() ?? request.ip,
  });

  await app.register(prismaPlugin);
  await app.register(tenantPlugin);

  // ── Routes ───────────────────────────────────────────────
  await app.register(authRoutes,     { prefix: "/auth" });
  await app.register(sellerRoutes,   { prefix: "/sellers" });
  await app.register(storeRoutes,    { prefix: "/stores" });
  await app.register(productRoutes,  { prefix: "/products" });
  await app.register(orderRoutes,    { prefix: "/orders" });
  await app.register(shippingRoutes, { prefix: "/shipping" });
  await app.register(adsRoutes,      { prefix: "/ads" });
  await app.register(whatsappRoutes, { prefix: "/whatsapp" });
  await app.register(webhookRoutes,  { prefix: "/webhooks" });
  await app.register(adminRoutes,    { prefix: "/admin" });
  await app.register(opsRoutes,      { prefix: "/ops" });
  await app.register(importRoutes,   { prefix: "/import" });

  // ── Health check ─────────────────────────────────────────
  app.get("/health", async () => ({
    status: "ok",
    env: process.env.NODE_ENV,
    ts: new Date().toISOString(),
  }));

  // ── Start ────────────────────────────────────────────────
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`API listening on :${port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
