import fp from "fastify-plugin";
import { FastifyPluginAsync } from "fastify";
import { db } from "@brandstack/db";

declare module "fastify" {
  interface FastifyInstance {
    db: typeof db;
  }
}

const prismaPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorate("db", db);

  fastify.addHook("onClose", async () => {
    await db.$disconnect();
  });
};

export default fp(prismaPlugin);
export { prismaPlugin };
