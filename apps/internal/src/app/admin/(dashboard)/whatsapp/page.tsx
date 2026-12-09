import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

const msgTypeLabel: Record<string, string> = {
  ORDER_CONFIRM:   "Order Confirm",
  SHIPPING_UPDATE: "Shipping Update",
  NDR_RESCUE:      "NDR Rescue",
  CART_RECOVERY:   "Cart Recovery",
  COD_CONFIRM:     "COD Confirm",
  BROADCAST:       "Broadcast",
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

export default async function AdminWhatsAppPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let data: any = null;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: any }>("/admin/whatsapp", token);
    data = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  const stats = data?.stats ?? {};
  const configs: any[] = data?.configs ?? [];
  const byType: any[] = data?.stats?.byType ?? [];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">WhatsApp</h1>
        <p className="text-sm text-gray-500 mt-0.5">Platform-wide WhatsApp Business messaging</p>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">{err}</div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        <StatTile label="Total Messages" value={Number(stats.totalMessages ?? 0).toLocaleString()} />
        <StatTile label="Connected Sellers" value={String(stats.activeConfigs ?? 0)} sub="WhatsApp active" />
        <StatTile label="Configured" value={String(stats.totalConfigs ?? 0)} sub="total setups" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Message type breakdown */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Messages by Type</h2>
          {byType.length === 0 ? (
            <p className="text-sm text-gray-400">No messages yet</p>
          ) : (
            <ul className="space-y-2">
              {byType.map((t: any) => (
                <li key={t.type} className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">{msgTypeLabel[t.type] ?? t.type}</span>
                  <span className="font-semibold tabular-nums text-gray-900">{t._count._all.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Connected sellers */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <span className="font-semibold text-gray-800 text-sm">{configs.length} WhatsApp configs</span>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                {["Seller", "Store", "BSP", "Status", "Connected"].map(h => (
                  <th key={h} className="px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {configs.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No sellers connected yet</td></tr>
              ) : configs.map((c: any) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{c.store?.seller?.name || "—"}</td>
                  <td className="px-4 py-3 text-gray-500">{c.store?.name}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700 uppercase">
                      {c.bsp}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {c.isActive
                      ? <span className="flex items-center gap-1.5 text-green-600 text-xs"><span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />Active</span>
                      : <span className="flex items-center gap-1.5 text-gray-400 text-xs"><span className="w-1.5 h-1.5 rounded-full bg-gray-300 inline-block" />Inactive</span>
                    }
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {new Date(c.createdAt).toLocaleDateString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
