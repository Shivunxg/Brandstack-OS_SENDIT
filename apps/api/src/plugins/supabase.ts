import fp from "fastify-plugin";
import { FastifyPluginAsync } from "fastify";
import { createClient, SupabaseClient, User } from "@supabase/supabase-js";

declare module "fastify" {
  interface FastifyInstance {
    supabase: SupabaseClient;
  }
  interface FastifyRequest {
    user: {
      supabaseId: string;
      sellerId: string;
      role: string;        // SellerRole or UserRole
      phone?: string;
      email?: string;
    };
    supabaseUser: User;
  }
}

const supabasePlugin: FastifyPluginAsync = async (fastify) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;

  if (!url || !key) {
    fastify.log.warn("SUPABASE_URL or SUPABASE_SERVICE_KEY not set — auth will reject all requests");
  }

  const supabase = createClient(url ?? "", key ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  fastify.decorate("supabase", supabase);
};

export default fp(supabasePlugin);
export { supabasePlugin };
