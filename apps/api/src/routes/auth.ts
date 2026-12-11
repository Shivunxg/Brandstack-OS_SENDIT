import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

const phoneSchema  = z.object({ phone: z.string().regex(/^[6-9]\d{9}$/, "Invalid Indian mobile number") });
const verifySchema = z.object({ phone: z.string(), otp: z.string().length(6) });
const emailSignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(1),
});
const emailLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const authRoutes: FastifyPluginAsync = async (fastify) => {

  // ── PHONE OTP ────────────────────────────────────────────────

  // POST /auth/phone/send  — trigger SMS OTP via Supabase
  fastify.post("/phone/send", async (request, reply) => {
    const parsed = phoneSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const { phone } = parsed.data;
    const e164 = "+91" + phone;

    const { error } = await fastify.supabase.auth.signInWithOtp({
      phone: e164,
      options: { channel: "sms" },
    });

    if (error) {
      fastify.log.error({ error }, "Supabase OTP send failed");
      return reply.code(502).send({ ok: false, error: "Failed to send OTP. Try again." });
    }

    return reply.send({ ok: true, data: { message: "OTP sent to " + e164 } });
  });

  // POST /auth/phone/verify  — verify OTP, get session token
  fastify.post("/phone/verify", async (request, reply) => {
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const { phone, otp } = parsed.data;
    const e164 = "+91" + phone;

    const { data, error } = await fastify.supabase.auth.verifyOtp({
      phone: e164,
      token: otp,
      type: "sms",
    });

    if (error || !data.user) {
      return reply.code(401).send({ ok: false, error: "Invalid or expired OTP." });
    }

    const { user, session } = data;

    // Set role in app_metadata if not already set
    const currentRole = user.app_metadata?.role;
    if (!currentRole) {
      await fastify.supabase.auth.admin.updateUserById(user.id, {
        app_metadata: { role: "SELLER" },
      });
    }

    // Upsert seller record
    const seller = await fastify.db.seller.upsert({
      where: { supabaseId: user.id },
      create: { supabaseId: user.id, phone, name: "", role: "OWNER" },
      update: { phone },
      include: { store: { select: { id: true, slug: true, name: true, isLive: true } } },
    });

    return reply.send({
      ok: true,
      data: {
        token: session!.access_token,
        refreshToken: session!.refresh_token,
        seller: {
          id: seller.id,
          phone: seller.phone,
          name: seller.name,
          kycStatus: seller.kycStatus,
          plan: seller.plan,
          role: seller.role,
          hasStore: !!seller.store,
          store: seller.store,
        },
      },
    });
  });

  // ── EMAIL / PASSWORD ─────────────────────────────────────────

  // POST /auth/email/signup  — create seller with email+password
  fastify.post("/email/signup", async (request, reply) => {
    const parsed = emailSignupSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const { email, password, name } = parsed.data;

    const { data, error } = await fastify.supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,  // skip confirmation email in dev
      app_metadata: { role: "SELLER" },
    });

    if (error) {
      if (error.message.includes("already")) {
        return reply.code(409).send({ ok: false, error: "Email already registered." });
      }
      return reply.code(502).send({ ok: false, error: "Could not create account.", debug: error.message });
    }

    // Create seller record
    const seller = await fastify.db.seller.create({
      data: { supabaseId: data.user.id, email, name, role: "OWNER" },
    });

    // Sign in to get a session token
    const { data: signIn } = await fastify.supabase.auth.signInWithPassword({ email, password });

    return reply.code(201).send({
      ok: true,
      data: {
        token: signIn.session?.access_token,
        refreshToken: signIn.session?.refresh_token,
        seller: {
          id: seller.id,
          email: seller.email,
          name: seller.name,
          kycStatus: seller.kycStatus,
          plan: seller.plan,
          role: seller.role,
          hasStore: false,
        },
      },
    });
  });

  // POST /auth/email/login
  fastify.post("/email/login", async (request, reply) => {
    const parsed = emailLoginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const { email, password } = parsed.data;

    const { data, error } = await fastify.supabaseAuth.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      return reply.code(401).send({ ok: false, error: "Invalid email or password." });
    }

    const { user, session } = data;

    // Check platform_users table first — more reliable than JWT app_metadata claims
    const platformUser = await fastify.db.platformUser.findUnique({ where: { email } });
    if (platformUser) {
      // Keep supabaseId in sync if it changed (e.g. user was recreated)
      if (platformUser.supabaseId !== user.id) {
        await fastify.db.platformUser.update({ where: { email }, data: { supabaseId: user.id } });
      }
      return reply.send({
        ok: true,
        data: {
          token: session!.access_token,
          refreshToken: session!.refresh_token,
          user: {
            id: platformUser.id,
            email: platformUser.email,
            name: platformUser.name,
            role: platformUser.role,
          },
          userType: "platform",
        },
      });
    }

    // Seller
    const seller = await fastify.db.seller.findUnique({
      where: { supabaseId: user.id },
      include: { store: { select: { id: true, slug: true, name: true, isLive: true } } },
    });

    if (!seller) {
      // Auto-create seller (edge case: Supabase user exists but no DB record)
      const newSeller = await fastify.db.seller.create({
        data: { supabaseId: user.id, email: email || null, name: email.split("@").at(0) ?? "Seller", role: "OWNER" },
      });
      return reply.send({
        ok: true,
        data: {
          token: session!.access_token,
          refreshToken: session!.refresh_token,
          seller: { ...newSeller, hasStore: false },
          userType: "seller",
        },
      });
    }

    return reply.send({
      ok: true,
      data: {
        token: session!.access_token,
        refreshToken: session!.refresh_token,
        seller: {
          id: seller.id,
          email: seller.email,
          name: seller.name,
          kycStatus: seller.kycStatus,
          plan: seller.plan,
          role: seller.role,
          hasStore: !!seller.store,
          store: seller.store,
        },
        userType: "seller",
      },
    });
  });

  // POST /auth/refresh  — exchange refresh token for new access token
  fastify.post("/refresh", async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    if (!refreshToken) return reply.code(400).send({ ok: false });

    const { data, error } = await fastify.supabase.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) return reply.code(401).send({ ok: false, error: "Session expired." });

    return reply.send({ ok: true, data: { token: data.session.access_token, refreshToken: data.session.refresh_token } });
  });

  // GET /auth/me
  fastify.get("/me", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId, role } = request.user;

    if (role === "ADMIN" || role === "OPS" || role === "SUPER_ADMIN") {
      const user = await fastify.db.platformUser.findUniqueOrThrow({
        where: { id: sellerId },
        select: { id: true, email: true, name: true, role: true, isActive: true },
      });
      return { ok: true, data: { userType: "platform", user } };
    }

    const seller = await fastify.db.seller.findUniqueOrThrow({
      where: { id: sellerId },
      include: { store: { select: { id: true, slug: true, name: true, isLive: true } } },
    });
    return { ok: true, data: { userType: "seller", seller } };
  });
};
