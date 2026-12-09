import axios from "axios";
import crypto from "crypto";

const META_GRAPH = "https://graph.facebook.com/v21.0";
const PLATFORM_TOKEN = process.env.META_SYSTEM_USER_TOKEN ?? "";

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value.toLowerCase().trim()).digest("hex");
}

export async function sendCapiPurchase(opts: {
  pixelId: string;
  accessToken?: string | null;
  orderId: string;
  orderNumber: string;
  storeSlug: string;
  total: number;
  phone: string;
  email?: string | null;
  fbclid?: string | null;
  rtoRisk?: string;
  category?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const token = opts.accessToken ?? PLATFORM_TOKEN;
  if (!opts.pixelId || !token) return { ok: false, error: "CAPI not configured" };

  const payload = {
    data: [{
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
      action_source: "website",
      event_source_url: `https://brandstack.in/s/${opts.storeSlug}`,
      event_id: `order_${opts.orderId}`,
      user_data: {
        ph: [sha256(opts.phone)],
        ...(opts.email ? { em: [sha256(opts.email)] } : {}),
        fbc: opts.fbclid ?? "",
      },
      custom_data: {
        currency: "INR",
        value: opts.total,
        order_id: opts.orderNumber,
        content_category: opts.category ?? "general",
        custom_properties: { rto_risk: opts.rtoRisk ?? "MEDIUM" },
      },
    }],
  };

  try {
    await axios.post(
      `${META_GRAPH}/${opts.pixelId}/events`,
      payload,
      { params: { access_token: token } }
    );
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { response?: { data?: unknown }; message?: string };
    return { ok: false, error: String(e.response?.data ?? e.message) };
  }
}

export async function sendCapiTestEvent(
  pixelId: string,
  accessToken?: string | null
): Promise<{ ok: boolean; firedEvents?: number; error?: string }> {
  const token = accessToken ?? PLATFORM_TOKEN;
  if (!pixelId || !token) return { ok: false, error: "Pixel ID and access token required" };

  try {
    const { data } = await axios.post(
      `${META_GRAPH}/${pixelId}/events`,
      {
        data: [{
          event_name: "Lead",
          event_time: Math.floor(Date.now() / 1000),
          action_source: "website",
          user_data: { client_ip_address: "127.0.0.1", client_user_agent: "BrandStack-CAPI/1.0" },
          event_id: `test_${Date.now()}`,
        }],
        test_event_code: "TEST001",
      },
      { params: { access_token: token } }
    );
    return { ok: true, firedEvents: data.events_received ?? 1 };
  } catch (err: unknown) {
    const e = err as { response?: { data?: { error?: { message?: string } } }; message?: string };
    return { ok: false, error: e.response?.data?.error?.message ?? String(e.message) };
  }
}
