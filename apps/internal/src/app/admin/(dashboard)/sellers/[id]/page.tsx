import { cookies } from "next/headers";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { SellerActionBar } from "./SellerActionBar";

const TABS = ["overview", "orders", "products", "ads", "whatsapp"] as const;
type Tab = (typeof TABS)[number];

const statusColor: Record<string, string> = {
  PENDING:        "bg-gray-100 text-gray-600",
  SUBMITTED:      "bg-amber-100 text-amber-700",
  VERIFIED:       "bg-green-100 text-green-700",
  REJECTED:       "bg-red-100 text-red-700",
  ACTIVE:         "bg-green-100 text-green-700",
  DRAFT:          "bg-gray-100 text-gray-600",
  ARCHIVED:       "bg-gray-100 text-gray-400",
  DELIVERED:      "bg-green-100 text-green-700",
  SHIPPED:        "bg-blue-100 text-blue-700",
  CANCELLED:      "bg-red-100 text-red-700",
  PROCESSING:     "bg-amber-100 text-amber-700",
  CONFIRMED:      "bg-amber-100 text-amber-700",
  RTO_INITIATED:  "bg-orange-100 text-orange-700",
  RTO_DELIVERED:  "bg-orange-100 text-orange-700",
  LIVE:           "bg-green-100 text-green-700",
  PAUSED:         "bg-gray-100 text-gray-500",
};

function Badge({ value }: { value: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor[value] ?? "bg-gray-100 text-gray-600"}`}>
      {value}
    </span>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

export default async function AdminSellerDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string };
}) {
  const token = cookies().get("admin_token")?.value ?? "";
  const tab: Tab = (TABS.includes(searchParams.tab as Tab) ? searchParams.tab : "overview") as Tab;

  let data: any = null;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: any }>(`/admin/sellers/${params.id}`, token);
    data = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  if (err || !data) {
    return (
      <div className="p-8">
        <Link href="/admin/sellers" className="text-sm text-amber-600 hover:underline">← Sellers</Link>
        <div className="mt-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          {err || "Seller not found"}
        </div>
      </div>
    );
  }

  const { seller, orders, products, adCampaigns, whatsappConfig, stats } = data;

  const basePath = `/admin/sellers/${params.id}`;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-5">
        <Link href="/admin/sellers" className="hover:text-amber-600 transition-colors">Sellers</Link>
        <span>/</span>
        <span className="text-gray-700 font-medium">{seller.name || seller.phone}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{seller.name || "—"}</h1>
          <div className="flex items-center gap-3 mt-1 text-sm text-gray-500">
            <span>{seller.phone}</span>
            {seller.email && <span>· {seller.email}</span>}
            {seller.store && (
              <span>·
                <span className={`ml-1 inline-block w-1.5 h-1.5 rounded-full align-middle ${seller.store.isLive ? "bg-green-500" : "bg-gray-300"}`} />
                <span className="ml-1">{seller.store.name}</span>
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge value={seller.kycStatus} />
          <Badge value={seller.plan} />
          <SellerActionBar
            sellerId={seller.id}
            kycStatus={seller.kycStatus}
            plan={seller.plan}
            isLive={seller.store?.isLive ?? false}
            hasStore={!!seller.store}
          />
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatCard label="GMV" value={`₹${Number(stats.gmv).toLocaleString("en-IN")}`} />
        <StatCard label="Orders" value={stats.totalOrders.toLocaleString()} />
        <StatCard label="Delivery Rate" value={`${stats.deliveryRate}%`} sub={`${stats.deliveredOrders} delivered`} />
        <StatCard label="Ad Spend Fees" value={`₹${Number(stats.adSpendFees).toLocaleString("en-IN")}`} />
        <StatCard label="Ad Spend" value={`₹${Number(stats.totalAdSpend).toLocaleString("en-IN")}`} sub={`${stats.adCampaigns} campaigns`} />
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200 mb-6">
        <nav className="flex gap-1">
          {TABS.map((t) => (
            <Link
              key={t}
              href={`${basePath}?tab=${t}`}
              className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${
                tab === t
                  ? "border-amber-500 text-amber-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t === "ads" ? "Meta Ads" : t === "whatsapp" ? "WhatsApp" : t.charAt(0).toUpperCase() + t.slice(1)}
            </Link>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Seller Info</h2>
            <dl className="space-y-2.5 text-sm">
              {[
                ["Name", seller.name || "—"],
                ["Phone", seller.phone],
                ["Email", seller.email || "—"],
                ["Plan", seller.plan],
                ["KYC Status", seller.kycStatus],
                ["Joined", new Date(seller.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <dt className="text-gray-500">{k}</dt>
                  <dd className="font-medium text-gray-900">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {seller.store && (
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Store</h2>
              <dl className="space-y-2.5 text-sm">
                {[
                  ["Store Name", seller.store.name],
                  ["Slug", seller.store.slug],
                  ["Status", seller.store.isLive ? "Live" : "Offline"],
                  ["Currency", seller.store.currency],
                  ["Meta Pixel", seller.store.metaPixelId || "—"],
                  ["WhatsApp", whatsappConfig?.isActive ? "Connected" : "Not connected"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <dt className="text-gray-500">{k}</dt>
                    <dd className="font-medium text-gray-900">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}

      {tab === "orders" && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                {["Order #", "Customer", "Amount", "Payment", "Status", "Courier / AWB", "Date"].map((h) => (
                  <th key={h} className="px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {orders.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No orders yet</td></tr>
              ) : orders.map((o: any) => (
                <tr key={o.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">{o.orderNumber || o.id.slice(0, 8)}</td>
                  <td className="px-4 py-3 text-gray-700">{o.shippingName || o.customer?.name || "—"}</td>
                  <td className="px-4 py-3 font-medium tabular-nums">₹{Number(o.total ?? 0).toLocaleString("en-IN")}</td>
                  <td className="px-4 py-3 text-gray-500 uppercase text-xs">{o.paymentMode || "—"}</td>
                  <td className="px-4 py-3"><Badge value={o.status} /></td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {o.shipment ? `${o.shipment.courier ?? ""} ${o.shipment.awb ?? ""}`.trim() : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">{new Date(o.createdAt).toLocaleDateString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "products" && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                {["Product", "Price", "Variants", "Status", "Listed"].map((h) => (
                  <th key={h} className="px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {products.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">No products yet</td></tr>
              ) : products.map((p: any) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900 max-w-xs truncate">{p.title}</td>
                  <td className="px-4 py-3 tabular-nums">₹{Number(p.price).toLocaleString("en-IN")}</td>
                  <td className="px-4 py-3 text-gray-500">{p._count?.variants ?? 0}</td>
                  <td className="px-4 py-3"><Badge value={p.status} /></td>
                  <td className="px-4 py-3 text-xs text-gray-400">{new Date(p.createdAt).toLocaleDateString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "ads" && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                {["Campaign", "Platform", "Status", "Spend", "Impressions", "Purchases", "ROAS", "Created"].map((h) => (
                  <th key={h} className="px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {adCampaigns.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400">No ad campaigns yet</td></tr>
              ) : adCampaigns.map((c: any) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900 max-w-xs truncate">{c.name}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 uppercase">{c.platform}</td>
                  <td className="px-4 py-3"><Badge value={c.status} /></td>
                  <td className="px-4 py-3 tabular-nums">₹{Number(c.spend).toLocaleString("en-IN")}</td>
                  <td className="px-4 py-3 tabular-nums">{Number(c.impressions).toLocaleString()}</td>
                  <td className="px-4 py-3 tabular-nums">{c.purchases}</td>
                  <td className="px-4 py-3 tabular-nums font-medium">
                    {c.deliveredRoas ? `${Number(c.deliveredRoas).toFixed(2)}x` : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">{new Date(c.createdAt).toLocaleDateString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">WhatsApp Config</h2>
            {whatsappConfig ? (
              <dl className="space-y-2.5 text-sm">
                {[
                  ["BSP", whatsappConfig.bsp],
                  ["Phone Number ID", whatsappConfig.phoneNumberId || "—"],
                  ["WABA ID", whatsappConfig.wabaId || "—"],
                  ["Status", whatsappConfig.isActive ? "Active" : "Inactive"],
                  ["Connected", new Date(whatsappConfig.createdAt).toLocaleDateString("en-IN")],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <dt className="text-gray-500">{k}</dt>
                    <dd className="font-medium text-gray-900">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-gray-400">WhatsApp not configured for this seller.</p>
            )}
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Message Stats</h2>
            <div className="text-3xl font-bold text-gray-900">{stats.waMessages.toLocaleString()}</div>
            <p className="text-xs text-gray-400 mt-1">Total messages sent</p>
          </div>
        </div>
      )}
    </div>
  );
}
