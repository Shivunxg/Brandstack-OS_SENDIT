import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

const statusColor: Record<string, string> = {
  DRAFT:   "bg-gray-100 text-gray-500",
  ACTIVE:  "bg-green-100 text-green-700",
  PAUSED:  "bg-amber-100 text-amber-700",
  ENDED:   "bg-gray-100 text-gray-400",
};

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

export default async function AdminAdsPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let data: any = null;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: any }>("/admin/ads", token);
    data = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  const stats = data?.stats ?? {};
  const campaigns: any[] = data?.campaigns ?? [];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Meta Ads</h1>
        <p className="text-sm text-gray-500 mt-0.5">Platform-wide campaign performance across all sellers</p>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">{err}</div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatTile label="Total Spend" value={`₹${Number(stats.totalSpend ?? 0).toLocaleString("en-IN")}`} />
        <StatTile label="Impressions" value={Number(stats.totalImpressions ?? 0).toLocaleString()} />
        <StatTile label="Purchases" value={Number(stats.totalPurchases ?? 0).toLocaleString()} />
        <StatTile label="Stores Connected" value={String(stats.storesWithMeta ?? 0)} sub="Meta ad accounts" />
        <StatTile label="Active Campaigns" value={String(stats.activeCampaigns ?? 0)} />
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <span className="font-semibold text-gray-800 text-sm">{campaigns.length} campaigns</span>
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
            <tr>
              {["Seller / Store", "Campaign", "Status", "Spend", "Impressions", "Purchases", "ROAS", "Created"].map(h => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {campaigns.length === 0 && !err ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400">No campaigns yet</td></tr>
            ) : campaigns.map((c: any) => (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900 text-xs">{c.store?.seller?.name || "—"}</div>
                  <div className="text-gray-400 text-xs">{c.store?.name}</div>
                </td>
                <td className="px-4 py-3 text-gray-700 max-w-[180px] truncate">{c.name}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor[c.status] ?? "bg-gray-100 text-gray-500"}`}>
                    {c.status}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums font-medium">₹{Number(c.spend).toLocaleString("en-IN")}</td>
                <td className="px-4 py-3 tabular-nums text-gray-500">{Number(c.impressions).toLocaleString()}</td>
                <td className="px-4 py-3 tabular-nums">{c.purchases}</td>
                <td className="px-4 py-3 tabular-nums font-medium text-amber-700">
                  {c.deliveredRoas ? `${Number(c.deliveredRoas).toFixed(2)}x` : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-gray-400">{new Date(c.createdAt).toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
