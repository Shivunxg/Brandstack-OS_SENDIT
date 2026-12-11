"use client";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type CartItem = { variantId: string; title: string; price: number; quantity: number };

type AddressForm = {
  name: string; phone: string; line1: string; line2: string;
  city: string; state: string; pincode: string;
};

const INDIAN_STATES = [
  "Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh",
  "Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka",
  "Kerala","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram",
  "Nagaland","Odisha","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana",
  "Tripura","Uttar Pradesh","Uttarakhand","West Bengal",
  "Andaman and Nicobar Islands","Chandigarh","Dadra and Nagar Haveli",
  "Daman and Diu","Delhi","Jammu and Kashmir","Ladakh","Lakshadweep","Puducherry",
];

declare global {
  interface Window {
    Razorpay: new (opts: Record<string, unknown>) => { open(): void };
  }
}

export default function CheckoutPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [step, setStep]           = useState<"address" | "payment">("address");
  const [paymentMode, setPaymentMode] = useState<"PREPAID" | "COD">("PREPAID");
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [couponCode, setCouponCode]     = useState("");
  const [couponApplying, setCouponApplying] = useState(false);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponError, setCouponError]   = useState<string | null>(null);
  const [appliedCode, setAppliedCode]   = useState<string | null>(null);
  const razorpayLoaded = useRef(false);

  const [address, setAddress] = useState<AddressForm>({
    name: "", phone: "", line1: "", line2: "", city: "", state: "Maharashtra", pincode: "",
  });

  useEffect(() => {
    function sync() {
      try { setCartItems(JSON.parse(localStorage.getItem("bs_cart") ?? "[]")); }
      catch { setCartItems([]); }
    }
    sync();
    window.addEventListener("cart-updated", sync);
    return () => window.removeEventListener("cart-updated", sync);
  }, []);

  // Preload Razorpay script
  useEffect(() => {
    if (razorpayLoaded.current) return;
    razorpayLoaded.current = true;
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    document.head.appendChild(s);
  }, []);

  const subtotal    = cartItems.reduce((s, i) => s + i.price * i.quantity, 0);
  const orderTotal  = Math.max(0, subtotal - couponDiscount);

  async function applyCoupon() {
    if (!couponCode.trim()) return;
    setCouponApplying(true);
    setCouponError(null);
    try {
      const res = await fetch(`${API}/coupons/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponCode.toUpperCase(), orderTotal: subtotal, storeSlug: slug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Invalid coupon");
      setCouponDiscount(data.data.discount);
      setAppliedCode(couponCode.toUpperCase());
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Invalid coupon");
      setCouponDiscount(0);
      setAppliedCode(null);
    } finally {
      setCouponApplying(false);
    }
  }

  function removeCoupon() {
    setCouponCode(""); setCouponDiscount(0); setAppliedCode(null); setCouponError(null);
  }

  function handleAddressChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    setAddress((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function handlePlaceOrder() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeSlug: slug,
          items: cartItems.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          address,
          paymentMode,
          ...(appliedCode && { couponCode: appliedCode }),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message ?? data.error ?? "Order failed");
      }

      const { data } = await res.json();

      // COD — done
      if (paymentMode === "COD") {
        localStorage.removeItem("bs_cart");
        window.dispatchEvent(new Event("cart-updated"));
        router.push(`/s/${slug}?placed=${data.orderNumber}`);
        return;
      }

      // PREPAID — open Razorpay
      if (!data.razorpayOrderId || !data.razorpayKeyId) {
        throw new Error("Payment gateway not configured for this store. Please try COD.");
      }

      const rzp = new window.Razorpay({
        key:         data.razorpayKeyId,
        order_id:    data.razorpayOrderId,
        amount:      Math.round(orderTotal * 100),
        currency:    "INR",
        name:        data.storeName ?? "BrandStack",
        description: `Order ${data.orderNumber}`,
        prefill: {
          name:    address.name,
          contact: `+91${address.phone}`,
        },
        theme: { color: "#f59e0b" },
        handler: () => {
          localStorage.removeItem("bs_cart");
          window.dispatchEvent(new Event("cart-updated"));
          router.push(`/s/${slug}?placed=${data.orderNumber}`);
        },
        modal: {
          ondismiss: () => setLoading(false),
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  const addressFilled =
    address.name.trim() && address.phone.length === 10 &&
    address.line1.trim() && address.city.trim() && address.state && address.pincode.length === 6;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="mb-8 text-2xl font-bold text-gray-900">Checkout</h1>

        {/* Address */}
        <div className="rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Delivery Address</h2>
          <div className="grid grid-cols-1 gap-4">
            <input name="name" placeholder="Full name" value={address.name} onChange={handleAddressChange}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            <input name="phone" placeholder="10-digit mobile number" maxLength={10} value={address.phone}
              onChange={(e) => setAddress((p) => ({ ...p, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            <input name="line1" placeholder="Address line 1" value={address.line1} onChange={handleAddressChange}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            <input name="line2" placeholder="Apartment, suite, etc. (optional)" value={address.line2} onChange={handleAddressChange}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            <div className="grid grid-cols-2 gap-4">
              <input name="city" placeholder="City" value={address.city} onChange={handleAddressChange}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
              <input name="pincode" placeholder="Pincode" maxLength={6}
                value={address.pincode} onChange={(e) => setAddress((p) => ({ ...p, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            </div>
            <select name="state" value={address.state} onChange={handleAddressChange}
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400">
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {/* Payment */}
        <div className="mt-4 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Payment</h2>
          <div className="flex flex-col gap-3">
            <label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${paymentMode === "PREPAID" ? "border-brand-400 bg-brand-50" : "border-gray-200 hover:border-brand-300"}`}>
              <input type="radio" name="payment" value="PREPAID" checked={paymentMode === "PREPAID"}
                onChange={() => setPaymentMode("PREPAID")} className="accent-brand-500" />
              <div>
                <p className="text-sm font-medium text-gray-900">Pay Online</p>
                <p className="text-xs text-gray-500">UPI, Cards, Net Banking via Razorpay</p>
              </div>
            </label>
            <label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${paymentMode === "COD" ? "border-brand-400 bg-brand-50" : "border-gray-200 hover:border-brand-300"}`}>
              <input type="radio" name="payment" value="COD" checked={paymentMode === "COD"}
                onChange={() => setPaymentMode("COD")} className="accent-brand-500" />
              <div>
                <p className="text-sm font-medium text-gray-900">Cash on Delivery</p>
                <p className="text-xs text-gray-500">Pay when your order arrives</p>
              </div>
            </label>
          </div>
        </div>

        {/* Coupon */}
        <div className="mt-4 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Coupon Code</h2>
          {appliedCode ? (
            <div className="flex items-center justify-between rounded-lg bg-green-50 border border-green-200 px-4 py-2.5">
              <span className="text-sm font-mono font-semibold text-green-700">
                {appliedCode} — ₹{couponDiscount.toLocaleString("en-IN")} off
              </span>
              <button onClick={removeCoupon} className="text-xs text-red-500 hover:text-red-700 ml-3">Remove</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                value={couponCode}
                onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError(null); }}
                placeholder="Enter coupon code"
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
              <button
                onClick={applyCoupon}
                disabled={!couponCode.trim() || couponApplying}
                className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
              >
                {couponApplying ? "…" : "Apply"}
              </button>
            </div>
          )}
          {couponError && <p className="mt-2 text-xs text-red-600">{couponError}</p>}
        </div>

        {/* Order summary */}
        <div className="mt-4 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Order Summary</h2>
          {cartItems.length === 0 ? (
            <p className="text-sm text-gray-400">Your cart is empty</p>
          ) : (
            <div className="space-y-2">
              {cartItems.map((item) => (
                <div key={item.variantId} className="flex justify-between text-sm">
                  <span className="text-gray-700">{item.title} × {item.quantity}</span>
                  <span className="font-medium tabular-nums">₹{(item.price * item.quantity).toLocaleString("en-IN")}</span>
                </div>
              ))}
              {couponDiscount > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span>Coupon ({appliedCode})</span>
                  <span>−₹{couponDiscount.toLocaleString("en-IN")}</span>
                </div>
              )}
              <div className="mt-3 flex justify-between border-t pt-3 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">₹{orderTotal.toLocaleString("en-IN")}</span>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <button
          onClick={handlePlaceOrder}
          disabled={loading || cartItems.length === 0 || !addressFilled}
          className="mt-6 w-full rounded-xl bg-brand-600 py-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50 transition-colors"
        >
          {loading
            ? "Processing…"
            : paymentMode === "COD"
            ? `Place Order — ₹${orderTotal.toLocaleString("en-IN")}`
            : `Pay ₹${orderTotal.toLocaleString("en-IN")} via Razorpay`}
        </button>
        {!addressFilled && cartItems.length > 0 && (
          <p className="mt-2 text-center text-xs text-gray-400">Fill in your complete delivery address to continue</p>
        )}
      </div>
    </div>
  );
}
