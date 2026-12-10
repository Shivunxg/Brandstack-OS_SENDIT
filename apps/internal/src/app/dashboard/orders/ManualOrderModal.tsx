"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Product = {
  id: string;
  title: string;
  price: number;
  images: Array<{ url: string }>;
  variants: Array<{ id: string; title: string; price: number; stock: number }>;
};

type SelectedItem = {
  variantId: string;
  productTitle: string;
  variantTitle: string;
  price: string;
  quantity: number;
};

type Campaign = { id: string; name: string; status: string };

type Props = {
  onClose: () => void;
  onSaved: () => void;
};

const SOURCES = [
  { value: "instagram_dm", label: "Instagram DM" },
  { value: "whatsapp",     label: "WhatsApp" },
  { value: "manual",       label: "Other / Manual" },
];

const INDIAN_STATES = [
  "Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat",
  "Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh",
  "Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab",
  "Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh",
  "Uttarakhand","West Bengal","Delhi","Jammu & Kashmir","Ladakh",
];

export function ManualOrderModal({ onClose, onSaved }: Props) {
  const [source, setSource]        = useState("instagram_dm");
  const [adCampaignId, setAdCampaignId] = useState("");
  const [campaigns, setCampaigns]  = useState<Campaign[]>([]);
  const [name, setName]            = useState("");
  const [phone, setPhone]         = useState("");
  const [line1, setLine1]         = useState("");
  const [city, setCity]           = useState("");
  const [state, setState]         = useState("");
  const [pincode, setPincode]     = useState("");
  const [paymentMode, setPaymentMode] = useState("COD");
  const [notes, setNotes]         = useState("");

  const [products, setProducts]   = useState<Product[]>([]);
  const [productQ, setProductQ]   = useState("");
  const [items, setItems]         = useState<SelectedItem[]>([]);

  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState("");

  // Load seller's products and active campaigns
  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/products/mine?limit=200`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setProducts(d.data?.products ?? []));
    fetch(`${API}/ads/campaigns`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setCampaigns((d.data ?? []).filter((c: Campaign) => ["ACTIVE", "PAUSED"].includes(c.status))));
  }, []);

  const filteredProducts = productQ
    ? products.filter((p) => p.title.toLowerCase().includes(productQ.toLowerCase()))
    : products;

  function addItem(product: Product, variant: Product["variants"][0]) {
    setItems((prev) => {
      const existing = prev.findIndex((i) => i.variantId === variant.id);
      if (existing >= 0) {
        return prev.map((i, idx) =>
          idx === existing ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, {
        variantId: variant.id,
        productTitle: product.title,
        variantTitle: variant.title === "Default" ? "" : variant.title,
        price: String(variant.price),
        quantity: 1,
      }];
    });
    setProductQ("");
  }

  function removeItem(variantId: string) {
    setItems((prev) => prev.filter((i) => i.variantId !== variantId));
  }

  function updateItemQty(variantId: string, qty: number) {
    if (qty < 1) { removeItem(variantId); return; }
    setItems((prev) => prev.map((i) => i.variantId === variantId ? { ...i, quantity: qty } : i));
  }

  function updateItemPrice(variantId: string, price: string) {
    setItems((prev) => prev.map((i) => i.variantId === variantId ? { ...i, price } : i));
  }

  const total = items.reduce((sum, i) => sum + (parseFloat(i.price) || 0) * i.quantity, 0);

  async function save() {
    if (!name || !phone || !line1 || !city || !state || !pincode) {
      setError("Fill in all customer and address fields."); return;
    }
    if (items.length === 0) { setError("Add at least one product."); return; }
    setSaving(true); setError("");
    try {
      const token = localStorage.getItem("bs_token");
      const res = await fetch(`${API}/orders/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          source,
          name, phone,
          address: { line1, city, state, pincode },
          paymentMode,
          notes: notes || undefined,
          adCampaignId: adCampaignId || undefined,
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            price: parseFloat(i.price) || undefined,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) { setError(json.message ?? "Could not create order."); return; }
      onSaved();
    } catch {
      setError("Network error.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4 sticky top-0 bg-white z-10">
          <h2 className="text-base font-bold text-gray-900">New Order</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>

        <div className="p-6 space-y-5">

          {/* Source */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-2">Order came from</label>
            <div className="flex gap-2">
              {SOURCES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setSource(s.value)}
                  className={`flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                    source === s.value
                      ? s.value === "instagram_dm"
                        ? "bg-pink-50 border-pink-200 text-pink-700"
                        : s.value === "whatsapp"
                        ? "bg-green-50 border-green-200 text-green-700"
                        : "bg-gray-900 border-gray-900 text-white"
                      : "bg-white border-gray-200 text-gray-500 hover:border-gray-400"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Campaign attribution */}
          {campaigns.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Campaign <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <select
                value={adCampaignId}
                onChange={(e) => setAdCampaignId(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="">— No campaign / organic</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Customer info */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Customer</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Name</label>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Phone</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/, "").slice(0, 10))}
                  placeholder="9876543210"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
              </div>
            </div>
          </div>

          {/* Address */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Delivery Address</p>
            <div className="space-y-2">
              <input type="text" value={line1} onChange={(e) => setLine1(e.target.value)}
                placeholder="House / flat / street"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
              <div className="grid grid-cols-3 gap-2">
                <input type="text" value={city} onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                <select value={state} onChange={(e) => setState(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 text-gray-700">
                  <option value="">State</option>
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input type="text" value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/, "").slice(0, 6))}
                  placeholder="Pincode"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
              </div>
            </div>
          </div>

          {/* Products */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Products</p>
            <input
              type="search"
              value={productQ}
              onChange={(e) => setProductQ(e.target.value)}
              placeholder="Search your products…"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 mb-2"
            />

            {/* Search results */}
            {productQ && filteredProducts.length > 0 && (
              <div className="border border-gray-200 rounded-lg divide-y max-h-44 overflow-y-auto mb-2">
                {filteredProducts.slice(0, 10).map((p) => (
                  <div key={p.id}>
                    {p.variants.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => addItem(p, v)}
                        className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-brand-50 transition-colors"
                      >
                        <span className="text-sm text-gray-800">
                          {p.title}{v.title !== "Default" ? ` — ${v.title}` : ""}
                        </span>
                        <span className="text-xs text-gray-500 ml-2 shrink-0">
                          ₹{Number(v.price).toLocaleString("en-IN")} · {v.stock} in stock
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* Selected items */}
            {items.length > 0 && (
              <div className="space-y-2">
                {items.map((item) => (
                  <div key={item.variantId} className="flex items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">
                        {item.productTitle}{item.variantTitle ? ` — ${item.variantTitle}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs text-gray-500">₹</span>
                      <input
                        type="number"
                        value={item.price}
                        onChange={(e) => updateItemPrice(item.variantId, e.target.value)}
                        className="w-16 rounded border border-gray-200 px-2 py-1 text-xs text-right focus:outline-none focus:ring-1 focus:ring-brand-300"
                      />
                      <span className="text-gray-400 mx-1">×</span>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => updateItemQty(item.variantId, parseInt(e.target.value) || 1)}
                        className="w-10 rounded border border-gray-200 px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-brand-300"
                      />
                    </div>
                    <button onClick={() => removeItem(item.variantId)}
                      className="text-gray-300 hover:text-red-400 text-base ml-1">×</button>
                  </div>
                ))}
                <div className="flex justify-end pt-1">
                  <span className="text-sm font-bold text-gray-900">
                    Total: ₹{total.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Payment mode */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-2">Payment</label>
            <div className="flex gap-2">
              {(["COD", "PREPAID", "PARTIAL_COD"] as const).map((m) => (
                <button key={m} onClick={() => setPaymentMode(m)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    paymentMode === m
                      ? "bg-gray-900 border-gray-900 text-white"
                      : "bg-white border-gray-200 text-gray-500 hover:border-gray-400"
                  }`}>
                  {m.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Notes (optional)</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Customer asked for gift wrap, confirmed via Instagram DM"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none" />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button onClick={onClose}
              className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button onClick={save} disabled={saving}
              className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors">
              {saving ? "Saving…" : "Create Order"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
