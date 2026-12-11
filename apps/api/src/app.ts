import "dotenv/config";
import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import rateLimit from "@fastify/rate-limit";
import { jwtVerify } from "jose";

import { authRoutes }     from "./routes/auth.js";
import { sellerRoutes }   from "./routes/sellers.js";
import { storeRoutes }    from "./routes/stores.js";
import { productRoutes }  from "./routes/products.js";
import { orderRoutes }    from "./routes/orders.js";
import { shippingRoutes } from "./routes/shipping.js";
import { adsRoutes }      from "./routes/ads.js";
import { whatsappRoutes } from "./routes/whatsapp.js";
import { webhookRoutes }  from "./routes/webhooks.js";
import { adminRoutes }    from "./routes/admin.js";
import { billingRoutes }     from "./routes/billing.js";
import { collectionRoutes }  from "./routes/collections.js";
import { couponRoutes }      from "./routes/coupons.js";
import { opsRoutes }         from "./routes/ops.js";
import { importRoutes }   from "./routes/import.js";
import { digestRoutes }   from "./routes/digest.js";
import { creativeRoutes } from "./routes/creative.js";
import { tenantPlugin }   from "./plugins/tenant.js";
import { prismaPlugin }   from "./plugins/prisma.js";
import { supabasePlugin } from "./plugins/supabase.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV !== "production"
      ? { level: "info", transport: { target: "pino-pretty" } }
      : { level: "warn" },
  });

  // ── CORS ─────────────────────────────────────────────────────
  // In production set CORS_ORIGINS="https://dash.brandstack.in,https://brandstack.in"
  const rawOrigins = process.env.CORS_ORIGINS;
  const origins: string[] | true = rawOrigins
    ? rawOrigins.split(",").map((o) => o.trim())
    : true; // allow all in dev

  await app.register(cors, { origin: origins, credentials: true });
  await app.register(sensible);
  await app.register(supabasePlugin);

  // ── Authenticate decorator ───────────────────────────────────
  const jwtSecret = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET ?? "");

  app.decorate("authenticate", async (
    request: import("fastify").FastifyRequest,
    reply:   import("fastify").FastifyReply,
  ) => {
    try {
      const authHeader = request.headers.authorization;
      if (!authHeader?.startsWith("Bearer ")) throw new Error("No token");
      const token = authHeader.slice(7);

      // Verify JWT locally — avoids a Supabase Auth network round-trip per request
      let supabaseId: string;
      if (process.env.SUPABASE_JWT_SECRET) {
        const { payload } = await jwtVerify(token, jwtSecret);
        supabaseId = payload.sub as string;
      } else {
        // Fallback: remote verification (dev without secret set)
        const { data: { user }, error } = await app.supabase.auth.getUser(token);
        if (error || !user) throw new Error("Invalid token");
        supabaseId = user.id;
      }

      // Check platform_users first (more reliable than app_metadata JWT claims)
      const platformUser = await app.db.platformUser.findUnique({ where: { supabaseId } });
      if (platformUser) {
        if (!platformUser.isActive) throw new Error("Account inactive");
        (request as any).user = {
          supabaseId,
          sellerId: platformUser.id,
          role:     platformUser.role,
          email:    platformUser.email,
        };
      } else {
        const seller = await app.db.seller.findUnique({ where: { supabaseId } });
        if (!seller) throw new Error("Seller profile not found");
        (request as any).user = {
          supabaseId,
          sellerId: seller.id,
          role:     seller.role,
          phone:    seller.phone ?? undefined,
          email:    seller.email ?? undefined,
        };
      }
    } catch {
      reply.code(401).send({ ok: false, error: "Unauthorized" });
    }
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    keyGenerator: (req) => req.headers["x-forwarded-for"]?.toString() ?? req.ip,
  });

  await app.register(prismaPlugin);
  await app.register(tenantPlugin);

  // ── Routes ───────────────────────────────────────────────────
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
  await app.register(billingRoutes,    { prefix: "/billing" });
  await app.register(collectionRoutes, { prefix: "/collections" });
  await app.register(couponRoutes,     { prefix: "/coupons" });
  await app.register(opsRoutes,        { prefix: "/ops" });
  await app.register(importRoutes,   { prefix: "/import" });
  await app.register(digestRoutes,   { prefix: "/digest" });
  await app.register(creativeRoutes, { prefix: "/creative" });

  app.get("/health", async () => ({
    status: "ok",
    env: process.env.NODE_ENV,
    ts: new Date().toISOString(),
  }));

  await app.ready();
  return app;
}
