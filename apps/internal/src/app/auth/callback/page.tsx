"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function AuthCallback() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    async function handle() {
      // Support both PKCE (code param) and implicit (hash) flows
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");

      let session = null;

      if (code) {
        // PKCE flow — exchange code for session
        const { data, error: exchErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exchErr || !data.session) {
          setError("Could not complete sign-in. Please try again.");
          return;
        }
        session = data.session;
      } else {
        // Implicit flow — session already in hash, getSession reads it
        const { data, error: sessErr } = await supabase.auth.getSession();
        if (sessErr || !data.session) {
          setError("Could not retrieve session. Please try again.");
          return;
        }
        session = data.session;
      }

      const token = session.access_token;

      // Check if admin
      try {
        const r = await fetch(`${API}/admin/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const d = await r.json();
          if (["ADMIN", "SUPER_ADMIN", "OPS"].includes(d.data?.user?.role)) {
            document.cookie = `admin_token=${token}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
            router.replace("/admin/overview");
            return;
          }
        }
      } catch {}

      // Check if seller
      try {
        const r = await fetch(`${API}/stores/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json();
        const seller = d.data?.store ?? d.data;
        localStorage.setItem("bs_token", token);
        if (seller) localStorage.setItem("bs_seller", JSON.stringify(seller));
        document.cookie = `bs_token=${token}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`;
        router.replace(seller ? "/dashboard" : "/dashboard/onboarding");
      } catch {
        setError("Account not found. Please sign up first.");
      }
    }

    handle();
  }, [router]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="bg-white rounded-2xl shadow-sm p-8 border border-red-100 max-w-sm w-full text-center">
          <p className="text-red-600 font-medium mb-4">{error}</p>
          <a href="/login" className="text-sm text-brand-600 hover:underline">← Back to login</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <p className="text-sm text-gray-400">Signing you in…</p>
    </div>
  );
}
