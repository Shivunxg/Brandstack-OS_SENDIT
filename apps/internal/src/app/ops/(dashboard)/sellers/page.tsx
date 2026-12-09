import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

interface Seller {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  kycStatus: string;
  plan: string;
  createdAt: string;
  store: { slug: string; name: string; isLive: boolean } | null;
}

const kycColor: Record<string, string> = {
  PENDING:   "bg-gray-700 text-gray-300",
  SUBMITTED: "bg-amber-900/40 text-amber-400",
  VERIFIED:  "bg-green-900/40 text-green-400",
  REJECTED:  "bg-red-900/40 text-red-400",
};

export default async function OpsSellersPage({
  searchParams,
}: {
  searchParams: { kycStatus?: string };
}) {
  const token = cookies().get("ops_token")?.value ?? "";
  const qs = new URLSearchParams();
  if (searchParams.kycStatus) qs.set("kycStatus", searchParams.kycStatus);

  let sellers: Seller[] = [];
  let total = 0;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: { sellers: Seller[]; total: number } }>(
      `/admin/sellers?${qs}`,
      token
    );
    sellers = res.data.sellers;
    total = res.data.total;
  } catch (e) {
    err = (e as Error).message;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Sellers</h1>
          <p className="text-sm text-slate-400 mt-0.5">{total.toLocaleString()} total</p>
        </div>
        <div className="flex gap-2">
          {["SUBMITTED", "VERIFIED", "REJECTED"].map((s) => (
            <a
              key={s}
              href={`/ops/sellers?kycStatus=${s}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                searchParams.kycStatus === s
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500"
              }`}
            >
              {s}
            </a>
          ))}
          <a
            href="/ops/sellers"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700 hover:border-slate-500"
          >
            All
          </a>
        </div>
      </div>

      {err && (
        <div className="mb-4 bg-red-900/30 border border-red-800 text-red-400 text-sm px-4 py-3 rounded-lg">
          {err}
        </div>
      )}

      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-700 text-xs text-slate-400 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">Seller</th>
              <th className="px-4 py-3">Phone</th>
              <th className="px-4 py-3">Store</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">KYC</th>
              <th className="px-4 py-3">Joined</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700">
            {sellers.map((s) => (
              <tr key={s.id} className="hover:bg-slate-700/50 transition-colors">
                <td className="px-4 py-3 font-medium text-white">{s.name || "—"}</td>
                <td className="px-4 py-3 text-slate-400 font-mono">{s.phone}</td>
                <td className="px-4 py-3 text-slate-300">
                  {s.store ? (
                    <span className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${s.store.isLive ? "bg-green-400" : "bg-slate-500"}`} />
                      {s.store.name}
                    </span>
                  ) : (
                    <span className="text-slate-500">No store</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-700 text-slate-300">
                    {s.plan}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${kycColor[s.kycStatus] ?? ""}`}>
                    {s.kycStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">
                  {new Date(s.createdAt).toLocaleDateString("en-IN")}
                </td>
                <td className="px-4 py-3">
                  <a
                    href={`/ops/sellers/${s.id}`}
                    className="text-amber-400 hover:underline text-xs font-medium"
                  >
                    View →
                  </a>
                </td>
              </tr>
            ))}
            {sellers.length === 0 && !err && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No sellers found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
