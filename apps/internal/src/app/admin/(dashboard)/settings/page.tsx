import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

function IntegrationRow({ name, connected, detail }: { name: string; connected: boolean; detail?: string }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
      <div>
        <p className="text-sm font-medium text-gray-800">{name}</p>
        {detail && <p className="text-xs text-gray-400 mt-0.5">{detail}</p>}
      </div>
      <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
        connected ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"
      }`}>
        <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-500" : "bg-gray-400"}`} />
        {connected ? "Connected" : "Not configured"}
      </span>
    </div>
  );
}

export default async function AdminSettingsPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let data: any = null;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: any }>("/admin/settings", token);
    data = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  const integrations = data?.integrations ?? {};
  const plans: any[] = data?.plans ?? [
    { name: "GROWTH",    fee: "12% on ad spend",   description: "Platform + managed Meta ads — default" },
    { name: "SCALE",     fee: "₹24,999/mo + 12%", description: "For ₹50L+/yr brands — dedicated GM" },
    { name: "SELF_SERVE",fee: "₹1,999/mo",        description: "Platform only, no managed ads" },
  ];
  const counts = data?.counts ?? {};

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Platform configuration and integration status</p>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">{err}</div>
      )}

      <div className="space-y-6">
        {/* Platform stats */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Platform Overview</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Sellers", value: counts.sellers ?? "—" },
              { label: "Stores", value: counts.stores ?? "—" },
              { label: "Products", value: counts.products ?? "—" },
              { label: "Orders", value: counts.orders ?? "—" },
            ].map(({ label, value }) => (
              <div key={label} className="text-center p-3 bg-gray-50 rounded-lg">
                <div className="text-xl font-bold text-gray-900">{typeof value === "number" ? value.toLocaleString() : value}</div>
                <div className="text-xs text-gray-400 mt-0.5">{label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Fee plans */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Pricing Plans</h2>
          <div className="space-y-0">
            {plans.map((p: any) => (
              <div key={p.name} className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
                <div>
                  <span className="text-sm font-semibold text-gray-800">{p.name}</span>
                  <span className="ml-2 text-xs text-gray-400">{p.description}</span>
                </div>
                <span className="text-sm font-bold text-amber-600 bg-amber-50 px-3 py-1 rounded-full">{p.fee}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Integrations */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Integrations</h2>
          <IntegrationRow
            name="Meta Business Manager"
            connected={!!integrations.meta?.connected}
            detail={integrations.meta?.businessManagerId ? `BM ID: ${integrations.meta.businessManagerId}` : "Meta System User Token not set"}
          />
          <IntegrationRow
            name="SwiftShip (Shipping)"
            connected={!!integrations.swiftship?.connected}
            detail="Shipping rate shopping and AWB generation"
          />
          <IntegrationRow
            name="Supabase Auth"
            connected={!!integrations.supabase?.connected}
            detail="User authentication and JWT validation"
          />
        </div>

        {/* Seller onboarding checklist guidance */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Seller Onboarding Checklist</h2>
          <p className="text-sm text-gray-500 mb-3">
            Each seller completes these steps before their store goes live:
          </p>
          <ul className="space-y-2">
            {[
              { step: "KYC Verification", detail: "PAN + bank account verification" },
              { step: "Catalog Setup",    detail: "At least one product added" },
              { step: "Payment Config",   detail: "Razorpay / payment gateway linked" },
              { step: "Shipping Setup",   detail: "Pickup address + SwiftShip integrated" },
              { step: "Ads Connection",   detail: "Meta ad account linked (optional)" },
            ].map(({ step, detail }) => (
              <li key={step} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[10px] font-bold shrink-0">✓</span>
                <div>
                  <span className="font-medium text-gray-800">{step}</span>
                  <span className="text-gray-400 ml-2 text-xs">{detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* CORS / domain config */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-amber-800 mb-2">Environment Configuration</h2>
          <p className="text-sm text-amber-700">
            To update API keys, CORS origins, or integration tokens, edit environment variables directly in the{" "}
            <strong>Vercel project settings</strong> for <code className="bg-amber-100 px-1 rounded text-xs">api</code>.
            Restart the deployment after any change.
          </p>
        </div>
      </div>
    </div>
  );
}
