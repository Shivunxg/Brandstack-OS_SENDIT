"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Props = {
  sellerId: string;
  kycStatus: string;
  plan: string;
  isLive: boolean;
  hasStore: boolean;
};

export function SellerActionBar({ sellerId, kycStatus, plan, isLive, hasStore }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function token() {
    if (typeof document === "undefined") return "";
    return document.cookie.match(/admin_token=([^;]+)/)?.[1] ?? "";
  }

  async function patch(endpoint: string, body: Record<string, unknown>) {
    const res = await fetch(`${API}${endpoint}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error ?? "Request failed");
    }
    return res.json();
  }

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* KYC actions */}
      {kycStatus === "SUBMITTED" && (
        <>
          <button
            disabled={!!busy}
            onClick={() => run("kyc-approve", () => patch(`/admin/sellers/${sellerId}/kyc`, { kycStatus: "VERIFIED" }))}
            className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            {busy === "kyc-approve" ? "…" : "Approve KYC"}
          </button>
          <button
            disabled={!!busy}
            onClick={() => run("kyc-reject", () => patch(`/admin/sellers/${sellerId}/kyc`, { kycStatus: "REJECTED" }))}
            className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-200 disabled:opacity-50"
          >
            {busy === "kyc-reject" ? "…" : "Reject KYC"}
          </button>
        </>
      )}

      {/* Plan change */}
      <select
        value={plan}
        disabled={!!busy}
        onChange={(e) => run("plan", () => patch(`/admin/sellers/${sellerId}/plan`, { plan: e.target.value }))}
        className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:outline-none disabled:opacity-50"
      >
        <option value="GROWTH">GROWTH</option>
        <option value="SCALE">SCALE</option>
        <option value="SELF_SERVE">SELF_SERVE</option>
      </select>

      {/* Store live toggle */}
      {hasStore && (
        <button
          disabled={!!busy}
          onClick={() => run("live", () => patch(`/admin/sellers/${sellerId}/store`, { isLive: !isLive }))}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
            isLive
              ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
              : "bg-green-100 text-green-700 hover:bg-green-200"
          }`}
        >
          {busy === "live" ? "…" : isLive ? "Take Offline" : "Go Live"}
        </button>
      )}

      {error && <span className="text-xs text-red-600 ml-1">{error}</span>}
    </div>
  );
}
