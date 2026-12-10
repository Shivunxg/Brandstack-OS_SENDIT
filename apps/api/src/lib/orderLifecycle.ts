import { sendCapiPurchase } from "./capi.js";

type Db = {
  store: { findUnique: Function };
  platformFee: { upsert: Function };
};

type OrderSnap = {
  id: string;
  orderNumber: string;
  total: number | string;
  shippingPhone: string;
  storeId: string;
  store?: {
    slug: string;
    metaPixelId: string | null;
    capiAccessToken: string | null;
    seller?: { plan: string } | null;
  } | null;
};

const API_URL = process.env.API_URL ?? "http://localhost:4000";

// fee rates by plan
const FEE_RATE: Record<string, number> = {
  GROWTH:     0.035,
  SCALE:      0.010,
  SELF_SERVE: 0.000,
};
const GST_RATE = 0.18;

// Called whenever an order transitions to DELIVERED — from SwiftShip webhook or manual status update.
// 1. Fires Meta CAPI Purchase event
// 2. Sends WhatsApp shipping-update confirmation
// 3. Creates PlatformFee record for the billing cycle
export async function triggerDeliveryActions(
  db: Db,
  order: OrderSnap
): Promise<void> {
  const store = order.store ?? await (db.store.findUnique as Function)({
    where: { id: order.storeId },
    select: { slug: true, metaPixelId: true, capiAccessToken: true, seller: { select: { plan: true } } },
  });

  const deliveredAmount = Number(order.total);

  // ── 1. Meta CAPI purchase event ──────────────────────────
  if (store?.metaPixelId) {
    sendCapiPurchase({
      pixelId:     store.metaPixelId,
      accessToken: store.capiAccessToken,
      orderId:     order.id,
      orderNumber: order.orderNumber,
      storeSlug:   store.slug,
      total:       deliveredAmount,
      phone:       order.shippingPhone,
    }).catch(() => {});
  }

  // ── 2. WhatsApp delivery confirmation ───────────────────
  fetch(`${API_URL}/whatsapp/send/order-confirm`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ orderId: order.id }),
  }).catch(() => {});

  // ── 3. Platform fee record ───────────────────────────────
  const plan     = store?.seller?.plan ?? "GROWTH";
  const feeRate  = FEE_RATE[plan] ?? 0.035;
  if (feeRate > 0 && deliveredAmount > 0) {
    const feeAmount    = deliveredAmount * feeRate;
    const gstAmount    = feeAmount * GST_RATE;
    const totalCharged = feeAmount + gstAmount;

    (db.platformFee.upsert as Function)({
      where: { orderId: order.id },
      create: {
        orderId:         order.id,
        deliveredAmount: deliveredAmount.toFixed(2),
        feeRate:         feeRate.toFixed(4),
        feeAmount:       feeAmount.toFixed(2),
        gstAmount:       gstAmount.toFixed(2),
        totalCharged:    totalCharged.toFixed(2),
        status:          "PENDING",
      },
      update: {
        deliveredAmount: deliveredAmount.toFixed(2),
        feeAmount:       feeAmount.toFixed(2),
        gstAmount:       gstAmount.toFixed(2),
        totalCharged:    totalCharged.toFixed(2),
      },
    }).catch(() => {});
  }
}

// Called when an NDR event fires — alerts the ops team via internal webhook.
export async function triggerNdrOpsAlert(opts: {
  storeId: string;
  orderId: string;
  orderNumber: string;
  awb: string;
  reason: string;
  attempt: number;
}): Promise<void> {
  const opsWebhookUrl = process.env.OPS_ALERT_WEBHOOK_URL;
  if (!opsWebhookUrl) return;

  fetch(opsWebhookUrl, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event:        "ndr.alert",
      storeId:      opts.storeId,
      orderId:      opts.orderId,
      orderNumber:  opts.orderNumber,
      awb:          opts.awb,
      reason:       opts.reason,
      attempt:      opts.attempt,
      dashboardUrl: `${process.env.OPS_DASHBOARD_URL ?? ""}/dashboard/orders/${opts.orderId}`,
      ts:           new Date().toISOString(),
    }),
  }).catch(() => {});
}
