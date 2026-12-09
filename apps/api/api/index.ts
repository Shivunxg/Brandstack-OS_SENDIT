import type { IncomingMessage, ServerResponse } from "node:http";
import type { FastifyInstance } from "fastify";

// Singleton — reused across warm Vercel invocations
let app: FastifyInstance | null = null;

async function getApp(): Promise<FastifyInstance> {
  if (!app) {
    // Lazy import so cold-start only pays the cost when first request arrives
    const { buildApp } = await import("../src/app.js");
    app = await buildApp();
  }
  return app;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const fastify = await getApp();
  fastify.server.emit("request", req, res);
}
