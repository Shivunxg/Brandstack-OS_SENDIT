"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = void 0;

const generated = require("./src/generated");

// Re-export all named exports from the Prisma generated client
for (const key of Object.keys(generated)) {
  if (key !== "__esModule" && key !== "default") {
    Object.defineProperty(exports, key, {
      enumerable: true,
      get: () => generated[key],
    });
  }
}

// PrismaClient singleton — avoids multiple connections in Next.js dev hot-reload
const db =
  globalThis.prisma ??
  new generated.PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });
exports.db = db;

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = db;
}
