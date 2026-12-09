import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

const statusColor: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  PAID:    "bg-green-100 text-green-700",
  WAIVED:  "bg-gray-100 text-gray-400",
  FAILED:  "bg-red-100 text-red-700",
};

function fmt(n: number) {
  return `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function StatTile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border p-5 ${accent ? "bg-amber-50 border-amber-200" : "bg-white border-gray-200"}`}>
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-2xl font-bold ${accent ? "text-amber-700" : "text-gray-900"}`}>{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

export default async function AdminBillingPage({
  searchParams,
}: {
  searchParams: { status?: string; page?: string };
}) {
  const token  = cookies().get("admin_token")?.value ?? "";
  const status = searchParams.status ?? "";
  const page   = Number(searchParams.page ?? 1);

  let data: any = null;
  let err = "";

  try {
    const qs = new URLSearchParams({ page: String(page), limit: "50" });
    if (status) qs.set("status", status);
    const res = await apiFetch<{ ok: boolean; data: any }>(`/admin/billing?${qs}`, token);
    data = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  const stats: any      = data?.stats ?? {};
  const invoices: any[] = data?.invoices ?? [];
  const total: number   = data?.total ?? 0;
  const totalPages      = Math.ceil(total / 50);

  const filters = [
    { label: "All",     value: "" },
    { label: "Pending", value: "PENDING" },
    { label: "Paid",    value: "PAID" },
    { label: "Waived",  value: "WAIVED" },
    { label: "Failed",  value: "FAILED" },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
        <p className="text-sm text-gray-500 mt-0.5">Ad spend invoice ledger — 12% upfront platform fee on monthly campaign budget</p>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">{err}</div>
      )}

      {/* Stat tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatTile label="Total Charged"      value={fmt(stats.totalCharged  ?? 0)} sub={`${stats.invoiceCount ?? 0} invoices`} accent />
        <StatTile label="Collected (Paid)"   value={fmt(stats.paidAmount    ?? 0)} sub={`${stats.paidCount    ?? 0} invoices`} />
        <StatTile label="Pending Payment"    value={fmt(stats.pendingAmount ?? 0)} sub={`${stats.pendingCount ?? 0} campaigns awaiting`} />
        <StatTile label="GST Collected"      value={fmt(stats.totalGst      ?? 0)} sub="18% on platform fee" />
      </div>

      {/* Fee rate tile */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 flex items-center justify-between mb-6">
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Platform Fee (excl. GST)</p>
          <p className="text-xl font-bold text-gray-900 mt-1">{fmt(stats.totalFees ?? 0)}</p>
        </div>
        <span className="text-sm font-semibold text-amber-600 bg-amber-50 px-3 py-1 rounded-full">
          12% of monthly ad spend
        </span>
      </div>

      {/* Invoice table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-wrap gap-3">
          <span className="font-semibold text-gray-800 text-sm">{total.toLocaleString()} invoices</span>
          <div className="flex gap-1.5">
            {filters.map((f) => (
              <a
                key={f.value}
                href={`/admin/billing${f.value ? `?status=${f.value}` : ""}`}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  status === f.value
                    ? "bg-amber-500 text-white"
                    : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                }`}
              >
                {f.label}
              </a>
            ))}
          </div>
        </div>

        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
            <tr>
              {["Seller / Store", "Campaign", "Monthly Budget", "Fee (12%)", "GST", "Total", "Status", "Date"].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {invoices.length === 0 && !err ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                  No invoices yet — fees are created when sellers launch campaigns.
                </td>
              </tr>
            ) : invoices.map((inv: any) => (
              <tr key={inv.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900 text-xs">{inv.store?.seller?.name ?? "—"}</div>
                  <div className="text-gray-400 text-xs">{inv.store?.name}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-700 text-xs">{inv.campaign?.name ?? "—"}</div>
                  <div className="text-xs text-gray-400">{inv.campaign?.platform} · ₹{inv.campaign?.dailyBudget}/day</div>
                </td>
                <td className="px-4 py-3 tabular-nums font-medium">{fmt(inv.monthlyBudget)}</td>
                <td className="px-4 py-3 tabular-nums text-gray-600">{fmt(inv.feeAmount)}</td>
                <td className="px-4 py-3 tabular-nums text-gray-500">{fmt(inv.gstAmount)}</td>
                <td className="px-4 py-3 tabular-nums font-semibold text-gray-900">{fmt(inv.totalCharged)}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor[inv.status] ?? "bg-gray-100 text-gray-500"}`}>
                    {inv.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-gray-400">
                  {new Date(inv.paidAt ?? inv.createdAt).toLocaleDateString("en-IN")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-between">
            <span className="text-xs text-gray-400">
              Page {page} of {totalPages} · {total} entries
            </span>
            <div className="flex gap-2">
              {page > 1 && (
                <a href={`/admin/billing?${new URLSearchParams({ ...(status && { status }), page: String(page - 1) })}`}
                  className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">← Prev</a>
              )}
              {page < totalPages && (
                <a href={`/admin/billing?${new URLSearchParams({ ...(status && { status }), page: String(page + 1) })}`}
                  className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Next →</a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
