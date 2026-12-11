"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function AdminAuthCallback() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    async function handle() {
      // Supabase puts the session in the URL hash after OAuth redirect
      const { data: { session }, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !session) {
        setError("Could not retrieve session. Please try again.");
        return;
      }

      const token = session.access_token;

      // Verify this user is an admin platform user
      try {
        const res = await fetch(`${API}/admin/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error ?? "Not authorized");
        if (!["ADMIN", "SUPER_ADMIN", "OPS"].includes(data.data.user?.role))
          throw new Error("Not authorized for admin portal");

        document.cookie = `admin_token=${token}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
        router.replace("/admin/overview");
      } catch (err) {
        await supabase.auth.signOut();
        setError((err as Error).message);
      }
    }

    handle();
  }, [router]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50">
        <div className="bg-white rounded-2xl shadow-lg p-8 border border-red-100 max-w-sm w-full text-center">
          <p className="text-red-600 font-medium mb-4">{error}</p>
          <a href="/admin/login" className="text-sm text-amber-600 hover:underline">
            ← Back to login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-amber-50">
      <div className="text-sm text-gray-400">Signing you in…</div>
    </div>
  );
}
