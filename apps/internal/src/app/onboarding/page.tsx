"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Step = "profile" | "store" | "done";

const STEP_ORDER: Step[] = ["profile", "store", "done"];

function StepDot({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
        done   ? "bg-brand-600 text-white" :
        active ? "border-2 border-brand-600 text-brand-600 bg-white" :
                 "border-2 border-gray-200 text-gray-400 bg-white"
      }`}>
        {done ? "✓" : active ? "●" : "○"}
      </div>
      <span className={`text-xs ${active ? "text-brand-700 font-medium" : done ? "text-gray-500" : "text-gray-400"}`}>{label}</span>
    </div>
  );
}

function ProgressBar({ step }: { step: Step }) {
  const idx = STEP_ORDER.indexOf(step);
  return (
    <div className="mb-10 flex items-start justify-center gap-0">
      {["Your Profile", "Create Store", "Done!"].map((label, i) => (
        <div key={label} className="flex items-center">
          <StepDot label={label} active={idx === i} done={idx > i} />
          {i < 2 && (
            <div className={`mt-[-20px] h-0.5 w-20 mx-1 ${idx > i ? "bg-brand-600" : "bg-gray-200"}`} />
          )}
        </div>
      ))}
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("profile");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Profile fields
  const [name, setName]   = useState("");
  const [email, setEmail] = useState("");

  // Store fields
  const [storeName, setStoreName] = useState("");
  const [slug, setSlug]           = useState("");
  const [slugManual, setSlugManual] = useState(false);

  // Derive slug from store name
  useEffect(() => {
    if (!slugManual && storeName) {
      setSlug(
        storeName.toLowerCase()
          .replace(/[^a-z0-9 -]/g, "")
          .trim()
          .replace(/\s+/g, "-")
          .slice(0, 40)
      );
    }
  }, [storeName, slugManual]);

  // Redirect if not logged in
  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) router.push("/login");
  }, [router]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/sellers/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: name.trim(), email: email.trim() || undefined }),
      });
      if (!res.ok) throw new Error("Failed to save profile");
      setStep("store");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  async function createStore(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: storeName.trim(), slug: slug.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Failed to create store");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-50 px-4 py-16">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-brand-700">BrandStack</h1>
        <p className="mt-1 text-sm text-gray-500">Set up your store in 2 minutes</p>
      </div>

      <div className="w-full max-w-md">
        <ProgressBar step={step} />

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {/* ── Step 1: Profile ── */}
        {step === "profile" && (
          <div className="rounded-2xl bg-white p-8 shadow-lg">
            <h2 className="mb-1 text-lg font-bold text-gray-900">Your profile</h2>
            <p className="mb-6 text-sm text-gray-500">This appears on your GST invoices and COD remittance reports.</p>
            <form onSubmit={saveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Full name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Rahul Sharma"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rahul@yourbrand.com"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                />
              </div>
              <button
                type="submit"
                disabled={!name.trim() || saving}
                className="mt-2 w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Continue →"}
              </button>
            </form>
          </div>
        )}

        {/* ── Step 2: Create Store ── */}
        {step === "store" && (
          <div className="rounded-2xl bg-white p-8 shadow-lg">
            <h2 className="mb-1 text-lg font-bold text-gray-900">Create your store</h2>
            <p className="mb-6 text-sm text-gray-500">Your storefront URL will be <span className="font-mono text-brand-600">brandstack.in/s/{slug || "your-store"}</span></p>
            <form onSubmit={createStore} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Store name *</label>
                <input
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  required
                  placeholder="Zaaran Ethnicwear"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Store URL slug *</label>
                <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden text-sm focus-within:ring-2 focus-within:ring-brand-400">
                  <span className="bg-gray-50 px-3 py-2.5 text-gray-400 border-r border-gray-200 shrink-0">brandstack.in/s/</span>
                  <input
                    value={slug}
                    onChange={(e) => { setSlugManual(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }}
                    required
                    pattern="[a-z0-9-]+"
                    minLength={3}
                    maxLength={40}
                    placeholder="zaaran-ethnicwear"
                    className="flex-1 px-3 py-2.5 focus:outline-none font-mono"
                  />
                </div>
                <p className="text-xs text-gray-400 mt-1">Only lowercase letters, numbers and hyphens. Cannot be changed later.</p>
              </div>

              <button
                type="submit"
                disabled={!storeName.trim() || slug.length < 3 || saving}
                className="mt-2 w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {saving ? "Creating…" : "Create store →"}
              </button>
            </form>
          </div>
        )}

        {/* ── Step 3: Done ── */}
        {step === "done" && (
          <div className="rounded-2xl bg-white p-8 shadow-lg text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-100">
              <span className="text-3xl">🎉</span>
            </div>
            <h2 className="mb-2 text-xl font-bold text-gray-900">You&apos;re all set!</h2>
            <p className="mb-6 text-sm text-gray-500">
              Your store is live at{" "}
              <a
                href={`/s/${slug}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand-600 hover:underline"
              >
                brandstack.in/s/{slug}
              </a>
              . Add products, connect CAPI, and start selling.
            </p>

            <div className="mb-6 grid grid-cols-2 gap-3 text-left">
              {[
                { icon: "📦", label: "Add products",        href: "/dashboard/products/new" },
                { icon: "📡", label: "Connect Meta CAPI",   href: "/dashboard/connections" },
                { icon: "💬", label: "Set up WhatsApp",     href: "/dashboard/connections" },
                { icon: "🚚", label: "Configure pickup",    href: "/dashboard/settings" },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  className="flex items-center gap-2 rounded-xl border border-gray-100 px-4 py-3 text-sm font-medium text-gray-700 hover:border-brand-300 hover:text-brand-700"
                >
                  <span>{item.icon}</span>
                  {item.label}
                </a>
              ))}
            </div>

            <button
              onClick={() => router.push("/dashboard")}
              className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Go to dashboard →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
