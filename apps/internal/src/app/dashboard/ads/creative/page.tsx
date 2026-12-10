"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Product = { id: string; title: string; price: number; compareAt: number | null; description: string | null; category: string | null };
type Creative = { headline: string; body: string; cta: string; hashtags: string[] };

const PLATFORMS = [
  { value: "META_FEED",      label: "Meta Feed",     icon: "📱", hint: "Facebook + Instagram feed post" },
  { value: "META_STORY",     label: "Meta Story",    icon: "▶️",  hint: "Instagram / Facebook Story" },
  { value: "GOOGLE_DISPLAY", label: "Google Display",icon: "🖼️", hint: "Display Network banner" },
  { value: "GOOGLE_SEARCH",  label: "Google Search", icon: "🔍", hint: "Search ad headline + description" },
  { value: "WHATSAPP",       label: "WhatsApp",      icon: "💬", hint: "Broadcast message" },
];

const TONES = [
  { value: "URGENCY",      label: "Urgency",       desc: "Limited stock · act now" },
  { value: "SOCIAL_PROOF", label: "Social Proof",  desc: "Trusted by thousands" },
  { value: "OFFER_LED",    label: "Offer-led",     desc: "Lead with the discount" },
  { value: "STORYTELLING", label: "Storytelling",  desc: "Before / after transformation" },
  { value: "BENEFIT_LED",  label: "Benefit-led",   desc: "Solve the core problem" },
];

const LANGS = [
  { value: "EN",       label: "English" },
  { value: "HI",       label: "Hindi" },
  { value: "HINGLISH", label: "Hinglish" },
];

const PLATFORM_FRAME: Record<string, { bg: string; accent: string; label: string }> = {
  META_FEED:      { bg: "bg-blue-50",    accent: "border-blue-300",  label: "Meta Feed" },
  META_STORY:     { bg: "bg-purple-50",  accent: "border-purple-300",label: "Story" },
  GOOGLE_DISPLAY: { bg: "bg-green-50",   accent: "border-green-300", label: "Google Display" },
  GOOGLE_SEARCH:  { bg: "bg-sky-50",     accent: "border-sky-300",   label: "Google Search" },
  WHATSAPP:       { bg: "bg-emerald-50", accent: "border-emerald-300",label: "WhatsApp" },
};

function copyToClipboard(text: string): void {
  navigator.clipboard?.writeText(text).catch(() => {});
}

function CreativeCard({
  creative, platform, index, onUseInCampaign,
}: {
  creative: Creative; platform: string; index: number; onUseInCampaign: (c: Creative) => void;
}) {
  const [copied, setCopied] = useState(false);
  const frame = PLATFORM_FRAME[platform] ?? PLATFORM_FRAME.META_FEED!;

  function handleCopy() {
    const text = `${creative.headline}\n\n${creative.body}\n\n${creative.cta}\n\n${creative.hashtags.map((h) => `#${h}`).join(" ")}`;
    copyToClipboard(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className={`rounded-xl border-2 ${frame.accent} ${frame.bg} p-5 space-y-3`}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
          {frame.label} · Variant {index + 1}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="text-xs font-semibold text-gray-500 hover:text-gray-700 transition-colors"
          >
            {copied ? "Copied ✓" : "Copy all"}
          </button>
        </div>
      </div>

      {/* Headline */}
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Headline</p>
        <p className="text-base font-black text-gray-900 leading-snug">{creative.headline}</p>
      </div>

      {/* Body */}
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Body</p>
        <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{creative.body}</p>
      </div>

      {/* CTA */}
      <div className="flex items-center justify-between pt-1">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">CTA</p>
          <span className="inline-flex rounded-lg bg-gray-900 text-white text-xs font-bold px-3 py-1.5">
            {creative.cta}
          </span>
        </div>
        {creative.hashtags.length > 0 && (
          <div className="text-right max-w-[180px]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">Tags</p>
            <p className="text-xs text-gray-500 leading-relaxed">
              {creative.hashtags.map((h) => `#${h}`).join(" ")}
            </p>
          </div>
        )}
      </div>

      <button
        onClick={() => onUseInCampaign(creative)}
        className="w-full rounded-lg border border-brand-300 bg-brand-50 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100 transition-colors mt-1"
      >
        Use in Campaign →
      </button>
    </div>
  );
}

export default function CreativeStudioPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Form state
  const [productName, setProductName] = useState("");
  const [productDesc, setProductDesc] = useState("");
  const [price, setPrice]             = useState("");
  const [comparePrice, setComparePrice] = useState("");
  const [platform, setPlatform]       = useState("META_FEED");
  const [tone, setTone]               = useState("URGENCY");
  const [language, setLanguage]       = useState("EN");
  const [count, setCount]             = useState(1);

  // Results
  const [generating, setGenerating]   = useState(false);
  const [creatives, setCreatives]     = useState<Creative[]>([]);
  const [genPlatform, setGenPlatform] = useState("META_FEED");
  const [error, setError]             = useState("");

  const resultsRef = useRef<HTMLDivElement>(null);

  const loadProducts = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/products/mine?status=ACTIVE`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => setProducts(data?.products ?? []));
  }, []);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  function pickProduct(p: Product) {
    setSelectedProduct(p);
    setProductName(p.title);
    setProductDesc(p.description ?? "");
    setPrice(String(p.price));
    setComparePrice(p.compareAt ? String(p.compareAt) : "");
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setGenerating(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/creative/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          productName,
          productDesc: productDesc || undefined,
          price:        price ? parseFloat(price) : undefined,
          comparePrice: comparePrice ? parseFloat(comparePrice) : undefined,
          category:     selectedProduct?.category ?? undefined,
          platform,
          tone,
          language,
          count,
        }),
      });
      const json = await res.json() as { ok?: boolean; data?: { creatives: Creative[]; platform: string }; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Generation failed");
      setCreatives(json.data?.creatives ?? []);
      setGenPlatform(json.data?.platform ?? platform);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setGenerating(false);
    }
  }

  function useInCampaign(creative: Creative) {
    // Pre-fill campaign name in URL — campaigns page reads from ?headline=
    const params = new URLSearchParams({
      headline: creative.headline,
      body:     creative.body,
    });
    window.location.href = `/dashboard/ads?${params.toString()}`;
  }

  const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white";

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="p-8 max-w-5xl mx-auto space-y-7">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">AI Creative Studio</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Generate platform-native ad copy for Meta, Google, and WhatsApp — powered by Claude AI
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

          {/* ── Left: form ── */}
          <form onSubmit={generate} className="lg:col-span-2 space-y-5">

            {/* Product picker */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Product</p>

              {products.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Pick from catalog</label>
                  <select
                    className={inp}
                    value={selectedProduct?.id ?? ""}
                    onChange={(e) => {
                      const p = products.find((p) => p.id === e.target.value);
                      if (p) pickProduct(p);
                    }}
                  >
                    <option value="">— or type manually below —</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Product name *</label>
                <input
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Wireless Earbuds Pro Max"
                  className={inp}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Description / key features</label>
                <textarea
                  rows={3}
                  value={productDesc}
                  onChange={(e) => setProductDesc(e.target.value)}
                  placeholder="Battery life, materials, what problem it solves…"
                  className={`${inp} resize-none`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Price (₹)</label>
                  <input
                    type="number" min="0" step="1"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="999"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">MRP / Compare at (₹)</label>
                  <input
                    type="number" min="0" step="1"
                    value={comparePrice}
                    onChange={(e) => setComparePrice(e.target.value)}
                    placeholder="1499"
                    className={inp}
                  />
                </div>
              </div>
            </div>

            {/* Platform */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Platform</p>
              <div className="grid grid-cols-1 gap-2">
                {PLATFORMS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPlatform(p.value)}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      platform === p.value
                        ? "bg-brand-50 border-brand-400 ring-1 ring-brand-300"
                        : "border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <span className="text-lg leading-none">{p.icon}</span>
                    <div>
                      <p className="text-xs font-semibold text-gray-800">{p.label}</p>
                      <p className="text-[11px] text-gray-400">{p.hint}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Tone + Language + Count */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Tone &amp; Language</p>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Tone angle</label>
                <div className="space-y-1.5">
                  {TONES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setTone(t.value)}
                      className={`w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                        tone === t.value
                          ? "bg-brand-50 border-brand-400 ring-1 ring-brand-300"
                          : "border-gray-200 hover:border-gray-300"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-semibold text-gray-800">{t.label}</p>
                        <p className="text-[11px] text-gray-400">{t.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Language</label>
                  <select value={language} onChange={(e) => setLanguage(e.target.value)} className={inp}>
                    {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Variants</label>
                  <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={inp}>
                    <option value={1}>1 variant</option>
                    <option value={2}>2 variants</option>
                    <option value={3}>3 variants</option>
                  </select>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={generating || !productName}
              className="w-full rounded-xl bg-brand-500 py-3 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {generating ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="inline-block h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  Generating with Claude…
                </span>
              ) : (
                `Generate ${count === 1 ? "Creative" : `${count} Creatives`}`
              )}
            </button>
          </form>

          {/* ── Right: results ── */}
          <div className="lg:col-span-3 space-y-4" ref={resultsRef}>
            {creatives.length === 0 && !generating ? (
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-200 bg-white py-20 text-center">
                <div className="w-14 h-14 rounded-2xl bg-brand-50 flex items-center justify-center mb-4">
                  <svg className="h-7 w-7 text-brand-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                  </svg>
                </div>
                <p className="text-sm font-semibold text-gray-700">Your ad creatives appear here</p>
                <p className="text-xs text-gray-400 mt-1 max-w-xs">
                  Select a product, choose a platform and tone, then hit Generate
                </p>
              </div>
            ) : generating ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white py-20">
                <div className="mb-4 h-10 w-10 rounded-full border-4 border-brand-200 border-t-brand-500 animate-spin" />
                <p className="text-sm font-semibold text-gray-700">Crafting your ad copy…</p>
                <p className="text-xs text-gray-400 mt-1">Claude is writing platform-native creatives</p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {creatives.length} creative{creatives.length > 1 ? "s" : ""} generated
                  </p>
                  <button
                    onClick={() => setCreatives([])}
                    className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    Clear
                  </button>
                </div>
                {creatives.map((c, i) => (
                  <CreativeCard
                    key={i}
                    creative={c}
                    platform={genPlatform}
                    index={i}
                    onUseInCampaign={useInCampaign}
                  />
                ))}

                {/* Character counts info */}
                <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                  <p className="text-[11px] font-semibold text-gray-500 mb-1">Platform character limits applied</p>
                  <p className="text-[11px] text-gray-400">
                    {PLATFORMS.find((p) => p.value === genPlatform)?.hint} ·{" "}
                    Generated with Claude AI · Review before publishing
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
