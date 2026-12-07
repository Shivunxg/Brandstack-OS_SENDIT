import { PrismaClient } from "./generated";

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

// Singleton pattern — avoids multiple connections in Next.js dev hot-reload
export const db =
  globalThis.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = db;
}

export * from "./generated";
export type { PrismaClient } from "./generated";
