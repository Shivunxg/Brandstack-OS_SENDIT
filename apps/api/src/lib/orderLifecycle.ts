import { sendCapiPurchase } from "./capi.js";

type Db = {
  store: { findUnique: Function };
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
  } | null;
};

const API_URL = process.env.API_URL ?? "http://localhost:4000";

// Called whenever an order transitions to DELIVERED — from SwiftShip webhook or manual status update.
// Fires Meta CAPI Purchase and WhatsApp thank-you.
export async function triggerDeliveryActions(
  db: Db,
  order: OrderSnap
): Promise<void> {
  const store = order.store ?? await (db.store.findUnique as Function)({
    where: { id: order.storeId },
    select: { slug: true, metaPixelId: true, capiAccessToken: true },
  });

  const deliveredAmount = Number(order.total);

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

  fetch(`${API_URL}/whatsapp/send/order-confirm`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ orderId: order.id }),
  }).catch(() => {});
}
