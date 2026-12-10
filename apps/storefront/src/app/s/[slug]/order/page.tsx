"use client";
import { useEffect, useState } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

const INDIAN_STATES = [
  "Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat",
  "Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh",
  "Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab",
  "Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh",
  "Uttarakhand","West Bengal","Delhi","Jammu & Kashmir","Ladakh",
];

type Variant = { id: string; title: string; price: number; stock: number };
type Product = {
  id: string; title: string; handle: string;
  images: Array<{ url: string }>;
  variants: Variant[];
};
type Store = {
  name: string; logoUrl: string | null; slug: string;
  currency: string;
};
type SelectedItem = {
  variantId: string; productTitle: string; variantTitle: string;
  price: number; quantity: number; image: string | null;
};

export default function WhatsAppOrderPage() {
  const params     = useParams();
  const sp         = useSearchParams();
  const router     = useRouter();
  const slug       = params.slug as string;

  // Attribution from URL params
  const ref        = sp.get("ref")          ?? undefined;
  const fbclid     = sp.get("fbclid")       ?? undefined;
  const utmSource  = sp.get("utm_source")   ?? (ref ? "whatsapp" : undefined);
  const utmMedium  = sp.get("utm_medium")   ?? undefined;
  const utmCampaign = sp.get("utm_campaign") ?? ref;
  const utmContent = sp.get("utm_content")  ?? undefined;

  const [store, setStore]       = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading]   = useState(true);

  const [items, setItems]       = useState<SelectedItem[]>([]);
  const [name, setName]         = useState("");
  const [phone, setPhone]       = useState("");
  const [line1, setLine1]       = useState("");
  const [city, setCity]         = useState("");
  const [state, setStateName]   = useState("");
  const [pincode, setPincode]   = useState("");
  const [paymentMode, setPaymentMode] = useState<"COD" | "PREPAID">("COD");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState("");
  const [placed, setPlaced]         = useState("");

  useEffect(() => {
    Promise.all([
      fetch(`${API}/stores/${slug}`).then((r) => r.json()),
      fetch(`${API}/products?store=${slug}&status=ACTIVE&limit=100`).then((r) => r.json()),
    ]).then(([storeRes, prodRes]) => {
      setStore(storeRes.data ?? null);
      setProducts(prodRes.data?.products ?? []);
      setLoading(false);
    });
  }, [slug]);

  function toggleVariant(product: Product, variant: Variant) {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.variantId === variant.id);
      if (idx >= 0) return prev.filter((_, i) => i !== idx);
      return [...prev, {
        variantId: variant.id,
        productTitle: product.title,
        variantTitle: variant.title === "Default" ? "" : variant.title,
        price: variant.price,
        quantity: 1,
        image: product.images?.[0]?.url ?? null,
      }];
    });
  }

  function updateQty(variantId: string, qty: number) {
    if (qty < 1) { setItems((p) => p.filter((i) => i.variantId !== variantId)); return; }
    setItems((p) => p.map((i) => i.variantId === variantId ? { ...i, quantity: qty } : i));
  }

  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);

  async function placeOrder() {
    if (items.length === 0)      { setError("Select at least one product."); return; }
    if (!name.trim())             { setError("Enter your name."); return; }
    if (phone.length !== 10)      { setError("Enter a valid 10-digit phone number."); return; }
    if (!line1 || !city || !state || !pincode) { setError("Fill in your delivery address."); return; }

    setSubmitting(true); setError("");
    try {
      const res = await fetch(`${API}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeSlug: slug,
          source:      "whatsapp",
          fbclid,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          paymentMode,
          address: { name, phone, line1, city, state, pincode },
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setError(data.error ?? "Could not place order. Try again."); return; }
      setPlaced(data.data?.orderNumber ?? "confirmed");
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="w-7 h-7 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!store) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-6 text-center">
        <p className="text-gray-500">Store not found.</p>
      </div>
    );
  }

  // ── Success screen ──────────────────────────────────────────────────────────
  if (placed) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center gap-5">
        <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center text-3xl">✓</div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Order Placed!</h1>
          <p className="text-sm text-gray-500 mt-1">Order #{placed}</p>
        </div>
        <p className="text-sm text-gray-600 max-w-xs">
          You&apos;ll receive a WhatsApp confirmation shortly. We&apos;ll keep you updated at every step.
        </p>
        <button
          onClick={() => router.push(`/s/${slug}`)}
          className="mt-2 rounded-xl bg-green-600 px-6 py-2.5 text-sm font-semibold text-white"
        >
          Continue shopping
        </button>
      </div>
    );
  }

  // ── Order form ──────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
        {store.logoUrl && (
          <Image src={store.logoUrl} alt={store.name} width={32} height={32} className="rounded-full object-cover" />
        )}
        <div>
          <p className="text-sm font-bold text-gray-900">{store.name}</p>
          <p className="text-xs text-green-600 font-medium">📦 Place your order</p>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-5">

        {/* Products */}
        <section className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b bg-gray-50">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Select Products</p>
          </div>
          <div className="divide-y divide-gray-50">
            {products.map((product) =>
              product.variants.map((variant) => {
                const selected = items.find((i) => i.variantId === variant.id);
                return (
                  <div key={variant.id} className="flex items-center gap-3 px-4 py-3">
                    {product.images?.[0] && (
                      <Image
                        src={product.images[0].url}
                        alt={product.title}
                        width={48} height={48}
                        className="rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{product.title}</p>
                      {variant.title !== "Default" && (
                        <p className="text-xs text-gray-500">{variant.title}</p>
                      )}
                      <p className="text-sm font-semibold text-gray-900 mt-0.5">
                        ₹{Number(variant.price).toLocaleString("en-IN")}
                      </p>
                    </div>
                    {selected ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => updateQty(variant.id, selected.quantity - 1)}
                          className="w-7 h-7 rounded-full bg-gray-100 text-gray-700 font-bold text-sm flex items-center justify-center"
                        >−</button>
                        <span className="text-sm font-semibold w-5 text-center">{selected.quantity}</span>
                        <button
                          onClick={() => updateQty(variant.id, selected.quantity + 1)}
                          className="w-7 h-7 rounded-full bg-green-600 text-white font-bold text-sm flex items-center justify-center"
                        >+</button>
                      </div>
                    ) : (
                      <button
                        onClick={() => toggleVariant(product, variant)}
                        disabled={variant.stock === 0}
                        className="shrink-0 rounded-lg border border-green-600 px-3 py-1 text-xs font-semibold text-green-600 disabled:opacity-40"
                      >
                        {variant.stock === 0 ? "Out of stock" : "Add"}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Customer details */}
        <section className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Your Details</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-600 mb-1">Name</label>
              <input
                value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Priya Sharma"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Phone</label>
              <input
                type="tel" value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">Flat / House / Street</label>
            <input
              value={line1} onChange={(e) => setLine1(e.target.value)}
              placeholder="123, MG Road"
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              value={city} onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
            />
            <select
              value={state} onChange={(e) => setStateName(e.target.value)}
              className="rounded-xl border border-gray-200 px-2 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-green-400"
            >
              <option value="">State</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input
              value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="Pincode"
              className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
            />
          </div>
        </section>

        {/* Payment */}
        <section className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Payment</p>
          <div className="grid grid-cols-2 gap-2">
            {(["COD", "PREPAID"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPaymentMode(m)}
                className={`rounded-xl border py-2.5 text-sm font-semibold transition-colors ${
                  paymentMode === m
                    ? "bg-gray-900 border-gray-900 text-white"
                    : "bg-white border-gray-200 text-gray-600"
                }`}
              >
                {m === "COD" ? "Cash on Delivery" : "Pay Online"}
              </button>
            ))}
          </div>
        </section>

        {/* Order summary */}
        {items.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-100 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Order Summary</p>
            <div className="space-y-2">
              {items.map((item) => (
                <div key={item.variantId} className="flex justify-between text-sm">
                  <span className="text-gray-700">
                    {item.productTitle}{item.variantTitle ? ` (${item.variantTitle})` : ""} × {item.quantity}
                  </span>
                  <span className="font-medium">₹{(item.price * item.quantity).toLocaleString("en-IN")}</span>
                </div>
              ))}
              <div className="border-t pt-2 flex justify-between text-sm font-bold">
                <span>Total</span>
                <span>₹{total.toLocaleString("en-IN")}</span>
              </div>
            </div>
          </section>
        )}

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-3">{error}</p>
        )}

        <button
          onClick={placeOrder}
          disabled={submitting || items.length === 0}
          className="w-full rounded-2xl bg-green-600 py-4 text-base font-bold text-white disabled:opacity-50 transition-opacity"
        >
          {submitting ? "Placing Order…" : `Place Order${total > 0 ? ` · ₹${total.toLocaleString("en-IN")}` : ""}`}
        </button>

        <p className="text-center text-xs text-gray-400 pb-4">
          Secure order · WhatsApp updates on delivery
        </p>
      </div>
    </div>
  );
}
