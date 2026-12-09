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
  PENDING:   "bg-gray-100 text-gray-600",
  SUBMITTED: "bg-amber-100 text-amber-700",
  VERIFIED:  "bg-green-100 text-green-700",
  REJECTED:  "bg-red-100 text-red-700",
};

export default async function SellersPage({
  searchParams,
}: {
  searchParams: { kycStatus?: string; plan?: string };
}) {
  const token = cookies().get("admin_token")?.value ?? "";
  const qs = new URLSearchParams();
  if (searchParams.kycStatus) qs.set("kycStatus", searchParams.kycStatus);
  if (searchParams.plan) qs.set("plan", searchParams.plan);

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
          <h1 className="text-2xl font-bold text-gray-900">Sellers</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total.toLocaleString()} total</p>
        </div>
        <div className="flex gap-2">
          {["SUBMITTED", "VERIFIED", "REJECTED"].map((s) => (
            <a
              key={s}
              href={`/admin/sellers?kycStatus=${s}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                searchParams.kycStatus === s
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
              }`}
            >
              {s}
            </a>
          ))}
          <a
            href="/admin/sellers"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-gray-600 border border-gray-200 hover:border-gray-400"
          >
            All
          </a>
        </div>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          {err}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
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
          <tbody className="divide-y divide-gray-100">
            {sellers.map((s) => (
              <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-medium text-gray-900">{s.name || "—"}</td>
                <td className="px-4 py-3 text-gray-500 font-mono">{s.phone}</td>
                <td className="px-4 py-3">
                  {s.store ? (
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${s.store.isLive ? "bg-green-500" : "bg-gray-300"}`}
                      />
                      {s.store.name}
                    </span>
                  ) : (
                    <span className="text-gray-400">No store</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
                    {s.plan}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${kycColor[s.kycStatus] ?? ""}`}>
                    {s.kycStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400 text-xs">
                  {new Date(s.createdAt).toLocaleDateString("en-IN")}
                </td>
                <td className="px-4 py-3">
                  <a
                    href={`/admin/sellers/${s.id}`}
                    className="text-amber-600 hover:underline text-xs font-medium"
                  >
                    View →
                  </a>
                </td>
              </tr>
            ))}
            {sellers.length === 0 && !err && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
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
