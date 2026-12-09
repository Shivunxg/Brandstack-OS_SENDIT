import fp from "fastify-plugin";
import { FastifyPluginAsync } from "fastify";
import { createClient, SupabaseClient, User } from "@supabase/supabase-js";

declare module "fastify" {
  interface FastifyInstance {
    supabase: SupabaseClient;
    supabaseAuth: SupabaseClient; // anon-key client for signInWithPassword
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
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    fastify.log.warn("SUPABASE_URL or SUPABASE_SERVICE_KEY not set — auth will reject all requests");
  }

  // Service-role client — for admin DB/auth operations (bypasses RLS)
  const supabase = createClient(url ?? "", key ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Anon client — required for signInWithPassword (service role key cannot sign in users)
  const supabaseAuth = createClient(url ?? "", anonKey ?? key ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  fastify.decorate("supabase", supabase);
  fastify.decorate("supabaseAuth", supabaseAuth);
};

export default fp(supabasePlugin);
export { supabasePlugin };
