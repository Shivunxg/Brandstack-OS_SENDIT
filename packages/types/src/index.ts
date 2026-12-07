// ─── Enums (mirror Prisma enums for client-safe usage) ───

export type KycStatus = "PENDING" | "SUBMITTED" | "VERIFIED" | "REJECTED";
export type Plan = "GROWTH" | "SCALE" | "SELF_SERVE";
export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export type OrderStatus =
  | "PENDING" | "CONFIRMED" | "PROCESSING" | "SHIPPED"
  | "DELIVERED" | "CANCELLED" | "RTO_INITIATED" | "RTO_DELIVERED";
export type PaymentMode = "PREPAID" | "COD" | "PARTIAL_COD";
export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED";
export type RtoRisk = "LOW" | "MEDIUM" | "HIGH";
export type ShipmentStatus =
  | "PENDING" | "LABEL_CREATED" | "PICKED_UP" | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY" | "DELIVERED" | "NDR"
  | "RTO_INITIATED" | "RTO_IN_TRANSIT" | "RTO_DELIVERED";
export type AdPlatform = "META" | "GOOGLE";
export type CampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "COMPLETED";
export type WaMessageType =
  | "ORDER_CONFIRM" | "SHIPPING_UPDATE" | "COD_CONFIRM"
  | "NDR_RESCUE" | "CART_RECOVERY" | "BROADCAST";

// ─── API response wrappers ────────────────────────────────

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiError {
  ok: false;
  error: { code: string; message: string };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Storefront types (safe to send to browser) ──────────

export interface StorePublic {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  themeId: string;
  themeConfig: Record<string, unknown>;
  currency: string;
  metaTitle: string | null;
  metaDescription: string | null;
  metaPixelId: string | null;
  ga4MeasurementId: string | null;
}

export interface ProductPublic {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  images: ProductImage[];
  tags: string[];
  price: number;
  compareAt: number | null;
  taxRate: number;
  variants: VariantPublic[];
  status: ProductStatus;
}

export interface ProductImage {
  url: string;
  alt: string | null;
  position: number;
}

export interface VariantPublic {
  id: string;
  title: string;
  sku: string | null;
  price: number;
  compareAt: number | null;
  stock: number;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  imageUrl: string | null;
}

export interface CollectionPublic {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  products: ProductPublic[];
}

// ─── Checkout types ───────────────────────────────────────

export interface CheckoutAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface CheckoutLineItem {
  variantId: string;
  quantity: number;
}

export interface CreateOrderPayload {
  storeId: string;
  items: CheckoutLineItem[];
  address: CheckoutAddress;
  paymentMode: PaymentMode;
  couponCode?: string;
}

export interface ShippingRate {
  courier: string;
  courierDisplayName: string;
  serviceType: string;
  price: number;
  estimatedDays: number;
  codAvailable: boolean;
}

// ─── SwiftShip proxy types ────────────────────────────────

export interface SwiftShipRateRequest {
  pickupPincode: string;
  deliveryPincode: string;
  weight: number;
  length: number;
  breadth: number;
  height: number;
  codAmount?: number;
}

export interface SwiftShipCreateShipmentRequest {
  orderId: string;
  courier: string;
  pickupAddress: {
    name: string;
    phone: string;
    address: string;
    pincode: string;
    city: string;
    state: string;
  };
  deliveryAddress: CheckoutAddress;
  items: Array<{
    name: string;
    sku: string;
    quantity: number;
    price: number;
  }>;
  paymentMode: "PREPAID" | "COD";
  codAmount?: number;
  weight: number;
  dimensions: { length: number; breadth: number; height: number };
}

// ─── Meta Ads types ───────────────────────────────────────

export interface MetaAdAccountLink {
  adAccountId: string;
  pageId: string;
  pixelId: string;
  catalogId?: string;
}

export interface CampaignCreatePayload {
  storeId: string;
  platform: AdPlatform;
  name: string;
  objective: "CONVERSIONS" | "CATALOG_SALES" | "AWARENESS";
  dailyBudget: number;
  startDate: string;
}

// ─── WhatsApp types ───────────────────────────────────────

export interface WaOrderConfirmPayload {
  to: string;
  orderNumber: string;
  storeName: string;
  total: number;
  items: Array<{ title: string; quantity: number; price: number }>;
}

export interface WaNdrRescuePayload {
  to: string;
  orderNumber: string;
  storeName: string;
  rescheduleUrl: string;
  prepaidConvertUrl: string;
}
