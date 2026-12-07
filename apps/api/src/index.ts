import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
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
import { tenantPlugin } from "./plugins/tenant.js";
import { prismaPlugin } from "./plugins/prisma.js";

const app = Fastify({
  logger: {
    level: process.env.NODE_ENV === "production" ? "warn" : "info",
    transport:
      process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty" }
        : undefined,
  },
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

  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? "dev_secret_change_in_prod",
    sign: { expiresIn: "30d" },
  });

  await app.register(sensible);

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
