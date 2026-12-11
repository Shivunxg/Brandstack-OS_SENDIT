"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type SellerDetail = {
  id: string; name: string; phone: string; email: string | null;
  kycStatus: string; plan: string; createdAt: string;
  store: {
    id: string; slug: string; name: string; isLive: boolean;
    razorpayKeyId: string | null; swiftshipStoreCode: string | null;
  } | null;
};
type Stats = {
  totalOrders: number; gmv: number; deliveredOrders: number;
  deliveryRate: number; waMessages: number; adCampaigns: number;
};
type Order = { id: string; orderNumber: string; status: string; total: string; createdAt: string };

function token() {
  return document.cookie.split("; ").find((r) => r.startsWith("admin_token="))?.split("=")[1] ?? "";
}

async function adminFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
  return res.json();
}

const KYC_COLOR: Record<string, string> = {
  PENDING:   "bg-gray-100 text-gray-600",
  SUBMITTED: "bg-amber-100 text-amber-700",
  VERIFIED:  "bg-green-100 text-green-700",
  REJECTED:  "bg-red-100 text-red-700",
};

export default function SellerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();

  const [seller, setSeller]   = useState<SellerDetail | null>(null);
  const [stats, setStats]     = useState<Stats | null>(null);
  const [orders, setOrders]   = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr]         = useState("");

  const [kycBusy, setKycBusy]   = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [liveBusy, setLiveBusy] = useState(false);
  const [flash, setFlash]       = useState("");

  function showFlash(msg: string) {
    setFlash(msg);
    setTimeout(() => setFlash(""), 3000);
  }

  useEffect(() => {
    adminFetch(`/admin/sellers/${id}`)
      .then(({ data }) => {
        setSeller(data.seller);
        setStats(data.stats);
        setOrders(data.orders ?? []);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function updateKyc(status: "VERIFIED" | "REJECTED") {
    if (!seller) return;
    setKycBusy(true);
    try {
      await adminFetch(`/admin/sellers/${id}/kyc`, {
        method: "PATCH", body: JSON.stringify({ kycStatus: status }),
      });
      setSeller((s) => s ? { ...s, kycStatus: status } : s);
      showFlash(`KYC ${status === "VERIFIED" ? "verified" : "rejected"}`);
    } catch (e) { showFlash((e as Error).message); }
    finally { setKycBusy(false); }
  }

  async function updatePlan(plan: string) {
    if (!seller) return;
    setPlanBusy(true);
    try {
      await adminFetch(`/admin/sellers/${id}/plan`, {
        method: "PATCH", body: JSON.stringify({ plan }),
      });
      setSeller((s) => s ? { ...s, plan } : s);
      showFlash(`Plan updated to ${plan}`);
    } catch (e) { showFlash((e as Error).message); }
    finally { setPlanBusy(false); }
  }

  async function toggleLive(isLive: boolean) {
    if (!seller) return;
    setLiveBusy(true);
    try {
      await adminFetch(`/admin/sellers/${id}/store`, {
        method: "PATCH", body: JSON.stringify({ isLive }),
      });
      setSeller((s) => s && s.store ? { ...s, store: { ...s.store, isLive } } : s);
      showFlash(isLive ? "Storefront enabled" : "Storefront disabled");
    } catch (e) { showFlash((e as Error).message); }
    finally { setLiveBusy(false); }
  }

  if (loading) return <div className="p-10 text-sm text-gray-400">Loading…</div>;
  if (err) return <div className="p-10 text-sm text-red-600">{err}</div>;
  if (!seller) return null;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Flash */}
      {flash && (
        <div className="fixed top-5 right-5 z-50 bg-gray-900 text-white text-sm font-medium px-4 py-2.5 rounded-full shadow-lg">
          {flash}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-8 gap-4">
        <div>
          <button onClick={() => router.back()} className="text-sm text-gray-400 hover:text-gray-700 mb-2">
            ← Sellers
          </button>
          <h1 className="text-2xl font-bold text-gray-900">{seller.name || "—"}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{seller.phone}{seller.email ? ` · ${seller.email}` : ""}</p>
          <p className="text-xs text-gray-400 mt-0.5">Joined {new Date(seller.createdAt).toLocaleDateString("en-IN")}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${KYC_COLOR[seller.kycStatus] ?? ""}`}>
            {seller.kycStatus}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 text-xs font-semibold">
            {seller.plan}
          </span>
        </div>
      </div>

      {/* Stats strip */}
      {stats && (
        <div className="grid grid-cols-5 divide-x divide-gray-100 rounded-xl border border-gray-100 bg-white mb-6">
          {[
            ["Orders", stats.totalOrders],
            ["GMV", `₹${Number(stats.gmv).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`],
            ["Delivered", stats.deliveredOrders],
            ["Del. Rate", `${stats.deliveryRate}%`],
            ["WA Msgs", stats.waMessages],
          ].map(([label, val]) => (
            <div key={label as string} className="px-5 py-4">
              <p className="text-xs text-gray-400 mb-1">{label}</p>
              <p className="text-xl font-semibold text-gray-900 tabular-nums">{val}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

        {/* Controls */}
        <div className="space-y-4">

          {/* Storefront toggle */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Storefront</h2>
            {seller.store ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{seller.store.name}</p>
                    <p className="text-xs text-gray-400">/s/{seller.store.slug}</p>
                  </div>
                  <span className={`w-2.5 h-2.5 rounded-full ${seller.store.isLive ? "bg-green-500" : "bg-gray-300"}`} />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => toggleLive(true)}
                    disabled={liveBusy || seller.store!.isLive}
                    className="flex-1 py-2 text-xs font-semibold rounded-lg bg-green-600 hover:bg-green-700 text-white disabled:opacity-40 transition-colors"
                  >
                    Enable
                  </button>
                  <button
                    onClick={() => toggleLive(false)}
                    disabled={liveBusy || !seller.store!.isLive}
                    className="flex-1 py-2 text-xs font-semibold rounded-lg bg-red-100 hover:bg-red-200 text-red-700 disabled:opacity-40 transition-colors"
                  >
                    Disable
                  </button>
                </div>
                <div className="text-xs text-gray-400 space-y-1 pt-1 border-t border-gray-100">
                  <p>Razorpay: {seller.store.razorpayKeyId ? "✓ Connected" : "✗ Not set"}</p>
                  <p>SwiftShip: {seller.store.swiftshipStoreCode ? "✓ Connected" : "✗ Not set"}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-400">No store created yet</p>
            )}
          </div>

          {/* Plan */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Subscription Plan</h2>
            <div className="space-y-2">
              {["GROWTH", "SCALE", "SELF_SERVE"].map((p) => (
                <button
                  key={p}
                  onClick={() => updatePlan(p)}
                  disabled={planBusy || seller.plan === p}
                  className={`w-full py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    seller.plan === p
                      ? "bg-gray-900 text-white border-gray-900"
                      : "bg-white text-gray-600 border-gray-200 hover:border-gray-400 disabled:opacity-40"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* KYC */}
          <div className="bg-white rounded-xl border border-gray-100 p-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">KYC</h2>
            <p className="text-xs text-gray-500 mb-3">Current: <strong>{seller.kycStatus}</strong></p>
            <div className="flex gap-2">
              <button
                onClick={() => updateKyc("VERIFIED")}
                disabled={kycBusy || seller.kycStatus === "VERIFIED"}
                className="flex-1 py-2 text-xs font-semibold rounded-lg bg-green-600 hover:bg-green-700 text-white disabled:opacity-40 transition-colors"
              >
                Verify
              </button>
              <button
                onClick={() => updateKyc("REJECTED")}
                disabled={kycBusy || seller.kycStatus === "REJECTED"}
                className="flex-1 py-2 text-xs font-semibold rounded-lg bg-red-100 hover:bg-red-200 text-red-700 disabled:opacity-40 transition-colors"
              >
                Reject
              </button>
            </div>
          </div>
        </div>

        {/* Recent orders */}
        <div className="md:col-span-2 bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-gray-700">Recent Orders</h2>
          </div>
          {orders.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-400">No orders yet</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-400">Order</th>
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-400">Status</th>
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-400">Date</th>
                  <th className="px-5 py-3 text-right text-xs font-medium text-gray-400">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3 font-medium text-gray-900">{o.orderNumber}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-600">
                        {o.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-gray-400">
                      {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums font-medium text-gray-900">
                      ₹{Number(o.total).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
