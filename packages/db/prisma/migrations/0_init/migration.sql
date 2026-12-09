-- BrandStack — initial schema migration
-- Generated from packages/db/prisma/schema.prisma
-- Applied via: prisma migrate dev --name init
-- Or directly: psql brandstack_dev < migration.sql

-- ─────────────────────────────────────────────────────────────
-- ENUMS
-- ─────────────────────────────────────────────────────────────

CREATE TYPE "KycStatus" AS ENUM ('PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED');

CREATE TYPE "Plan" AS ENUM ('GROWTH', 'SCALE', 'SELF_SERVE');

CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

CREATE TYPE "OrderStatus" AS ENUM (
  'PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED',
  'DELIVERED', 'CANCELLED', 'RTO_INITIATED', 'RTO_DELIVERED'
);

CREATE TYPE "PaymentMode" AS ENUM ('PREPAID', 'COD', 'PARTIAL_COD');

CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

CREATE TYPE "RtoRisk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

CREATE TYPE "ShipmentStatus" AS ENUM (
  'PENDING', 'LABEL_CREATED', 'PICKED_UP', 'IN_TRANSIT',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'NDR',
  'RTO_INITIATED', 'RTO_IN_TRANSIT', 'RTO_DELIVERED'
);

CREATE TYPE "AdPlatform" AS ENUM ('META', 'GOOGLE');

CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED');

CREATE TYPE "CouponType" AS ENUM ('PERCENTAGE', 'FLAT', 'FREE_SHIPPING');

CREATE TYPE "FeeStatus" AS ENUM ('PENDING', 'DEDUCTED', 'WAIVED');

CREATE TYPE "WaMessageType" AS ENUM (
  'ORDER_CONFIRM', 'SHIPPING_UPDATE', 'COD_CONFIRM',
  'NDR_RESCUE', 'CART_RECOVERY', 'BROADCAST'
);

CREATE TYPE "WaMessageStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED');

CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'OPS');

-- ─────────────────────────────────────────────────────────────
-- SELLER & STORE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE sellers (
  id                  TEXT         NOT NULL PRIMARY KEY,
  phone               TEXT         NOT NULL UNIQUE,
  email               TEXT         UNIQUE,
  name                TEXT         NOT NULL,
  gstin               TEXT         UNIQUE,
  pan                 TEXT,
  bank_account_number TEXT,
  bank_ifsc           TEXT,
  kyc_status          "KycStatus"  NOT NULL DEFAULT 'PENDING',
  plan                "Plan"       NOT NULL DEFAULT 'GROWTH',
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP(3) NOT NULL
);

CREATE TABLE seller_sessions (
  id         TEXT         NOT NULL PRIMARY KEY,
  seller_id  TEXT         NOT NULL,
  token      TEXT         NOT NULL UNIQUE,
  expires_at TIMESTAMP(3) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_seller_sessions_seller
    FOREIGN KEY (seller_id) REFERENCES sellers(id) ON DELETE CASCADE
);

CREATE INDEX idx_seller_sessions_seller_id ON seller_sessions(seller_id);

CREATE TABLE stores (
  id          TEXT    NOT NULL PRIMARY KEY,
  seller_id   TEXT    NOT NULL UNIQUE,
  slug        TEXT    NOT NULL UNIQUE,
  name        TEXT    NOT NULL,
  domain      TEXT    UNIQUE,
  description TEXT,
  logo_url    TEXT,
  cover_url   TEXT,

  theme_id     TEXT NOT NULL DEFAULT 'minimal',
  theme_config JSONB NOT NULL DEFAULT '{}',

  meta_title       TEXT,
  meta_description TEXT,

  meta_pixel_id        TEXT,
  meta_ad_account_id   TEXT,
  capi_access_token    TEXT,
  meta_user_access_token TEXT,
  ga4_measurement_id   TEXT,

  pickup_name    TEXT,
  pickup_phone   TEXT,
  pickup_line1   TEXT,
  pickup_line2   TEXT,
  pickup_city    TEXT,
  pickup_state   TEXT,
  pickup_pincode TEXT,

  currency  TEXT    NOT NULL DEFAULT 'INR',
  timezone  TEXT    NOT NULL DEFAULT 'Asia/Kolkata',
  is_live   BOOLEAN NOT NULL DEFAULT FALSE,

  catalog_done  BOOLEAN NOT NULL DEFAULT FALSE,
  payment_done  BOOLEAN NOT NULL DEFAULT FALSE,
  shipping_done BOOLEAN NOT NULL DEFAULT FALSE,
  ads_done      BOOLEAN NOT NULL DEFAULT FALSE,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_stores_seller
    FOREIGN KEY (seller_id) REFERENCES sellers(id)
);

-- ─────────────────────────────────────────────────────────────
-- CATALOG
-- ─────────────────────────────────────────────────────────────

CREATE TABLE products (
  id      TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  handle      TEXT          NOT NULL,
  title       TEXT          NOT NULL,
  description TEXT,
  status      "ProductStatus" NOT NULL DEFAULT 'DRAFT',

  images   JSONB   NOT NULL DEFAULT '[]',
  tags     TEXT[]  NOT NULL DEFAULT '{}',
  hsn_code TEXT,
  category TEXT,

  price      DECIMAL(12,2) NOT NULL,
  compare_at DECIMAL(12,2),
  tax_rate   DECIMAL(5,2)  NOT NULL DEFAULT 18,

  weight  DECIMAL(10,3),
  length  DECIMAL(10,2),
  breadth DECIMAL(10,2),
  height  DECIMAL(10,2),

  source_url  TEXT,
  source_type TEXT,

  title_enhanced  BOOLEAN NOT NULL DEFAULT FALSE,
  images_enhanced BOOLEAN NOT NULL DEFAULT FALSE,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_products_store
    FOREIGN KEY (store_id) REFERENCES stores(id),
  CONSTRAINT uq_products_store_handle
    UNIQUE (store_id, handle)
);

CREATE INDEX idx_products_store_id ON products(store_id);
CREATE INDEX idx_products_status   ON products(status);

CREATE TABLE product_variants (
  id         TEXT NOT NULL PRIMARY KEY,
  product_id TEXT NOT NULL,

  title      TEXT          NOT NULL,
  sku        TEXT,
  price      DECIMAL(12,2) NOT NULL,
  compare_at DECIMAL(12,2),
  stock      INTEGER       NOT NULL DEFAULT 0,

  option1  TEXT,
  option2  TEXT,
  option3  TEXT,
  image_url TEXT,
  weight   DECIMAL(10,3),

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_variants_product
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE INDEX idx_product_variants_product_id ON product_variants(product_id);

CREATE TABLE collections (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  handle      TEXT    NOT NULL,
  title       TEXT    NOT NULL,
  description TEXT,
  image_url   TEXT,
  position    INTEGER NOT NULL DEFAULT 0,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_collections_store
    FOREIGN KEY (store_id) REFERENCES stores(id),
  CONSTRAINT uq_collections_store_handle
    UNIQUE (store_id, handle)
);

CREATE TABLE collection_products (
  collection_id TEXT    NOT NULL,
  product_id    TEXT    NOT NULL,
  position      INTEGER NOT NULL DEFAULT 0,

  PRIMARY KEY (collection_id, product_id),

  CONSTRAINT fk_coll_prod_collection
    FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
  CONSTRAINT fk_coll_prod_product
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE coupons (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  code            TEXT          NOT NULL,
  type            "CouponType"  NOT NULL,
  value           DECIMAL(10,2) NOT NULL,
  min_order_value DECIMAL(10,2),
  max_discount    DECIMAL(10,2),
  usage_limit     INTEGER,
  usage_count     INTEGER       NOT NULL DEFAULT 0,

  expires_at TIMESTAMP(3),
  is_active  BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_coupons_store
    FOREIGN KEY (store_id) REFERENCES stores(id),
  CONSTRAINT uq_coupons_store_code
    UNIQUE (store_id, code)
);

-- ─────────────────────────────────────────────────────────────
-- CUSTOMER
-- ─────────────────────────────────────────────────────────────

CREATE TABLE customers (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  phone  TEXT NOT NULL,
  name   TEXT,
  email  TEXT,

  order_count INTEGER      NOT NULL DEFAULT 0,
  rto_count   INTEGER      NOT NULL DEFAULT 0,
  total_spend DECIMAL(12,2) NOT NULL DEFAULT 0,

  fbclid TEXT,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_customers_store
    FOREIGN KEY (store_id) REFERENCES stores(id),
  CONSTRAINT uq_customers_store_phone
    UNIQUE (store_id, phone)
);

CREATE INDEX idx_customers_store_id ON customers(store_id);

-- ─────────────────────────────────────────────────────────────
-- ORDERS
-- ─────────────────────────────────────────────────────────────

CREATE TABLE orders (
  id          TEXT NOT NULL PRIMARY KEY,
  store_id    TEXT NOT NULL,
  customer_id TEXT NOT NULL,

  order_number   TEXT           NOT NULL,
  status         "OrderStatus"  NOT NULL DEFAULT 'PENDING',
  payment_mode   "PaymentMode"  NOT NULL,
  payment_status "PaymentStatus" NOT NULL DEFAULT 'PENDING',

  gateway_order_id   TEXT,
  gateway_payment_id TEXT,

  subtotal    DECIMAL(12,2) NOT NULL,
  discount    DECIMAL(12,2) NOT NULL DEFAULT 0,
  shipping    DECIMAL(12,2) NOT NULL DEFAULT 0,
  tax         DECIMAL(12,2) NOT NULL DEFAULT 0,
  total       DECIMAL(12,2) NOT NULL,
  cod_advance DECIMAL(12,2) NOT NULL DEFAULT 0,

  shipping_name    TEXT NOT NULL,
  shipping_phone   TEXT NOT NULL,
  shipping_line1   TEXT NOT NULL,
  shipping_line2   TEXT,
  shipping_city    TEXT NOT NULL,
  shipping_state   TEXT NOT NULL,
  shipping_pincode TEXT NOT NULL,

  rto_score  INTEGER,
  rto_risk   "RtoRisk" NOT NULL DEFAULT 'MEDIUM',
  rto_action TEXT,

  fbclid       TEXT,
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  utm_content  TEXT,

  coupon_code     TEXT,
  coupon_discount DECIMAL(12,2) NOT NULL DEFAULT 0,

  cancel_reason TEXT,
  notes         TEXT,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_orders_store
    FOREIGN KEY (store_id) REFERENCES stores(id),
  CONSTRAINT fk_orders_customer
    FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE INDEX idx_orders_store_id    ON orders(store_id);
CREATE INDEX idx_orders_customer_id ON orders(customer_id);
CREATE INDEX idx_orders_status      ON orders(status);
CREATE INDEX idx_orders_created_at  ON orders(created_at DESC);

CREATE TABLE order_items (
  id         TEXT NOT NULL PRIMARY KEY,
  order_id   TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT,

  title         TEXT          NOT NULL,
  variant_title TEXT,
  sku           TEXT,
  price         DECIMAL(12,2) NOT NULL,
  quantity      INTEGER       NOT NULL,
  image_url     TEXT,

  CONSTRAINT fk_order_items_order
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product
    FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE INDEX idx_order_items_order_id ON order_items(order_id);

-- ─────────────────────────────────────────────────────────────
-- SHIPPING
-- ─────────────────────────────────────────────────────────────

CREATE TABLE shipments (
  id       TEXT NOT NULL PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,

  swiftship_id TEXT UNIQUE,
  awb          TEXT UNIQUE,
  courier      TEXT,

  status "ShipmentStatus" NOT NULL DEFAULT 'PENDING',

  charged_weight DECIMAL(10,3),
  shipping_cost  DECIMAL(12,2),
  cod_amount     DECIMAL(12,2),

  cod_collected  BOOLEAN   NOT NULL DEFAULT FALSE,
  cod_remitted   BOOLEAN   NOT NULL DEFAULT FALSE,
  cod_remitted_at TIMESTAMP(3),
  cod_settled_at  TIMESTAMP(3),

  label_url    TEXT,
  manifest_id  TEXT,
  tracking_url TEXT,

  pickup_date  TIMESTAMP(3),
  delivered_at TIMESTAMP(3),
  rto_at       TIMESTAMP(3),

  tracking_events JSONB NOT NULL DEFAULT '[]',

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_shipments_order
    FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE ndr_events (
  id          TEXT NOT NULL PRIMARY KEY,
  shipment_id TEXT NOT NULL,

  reason       TEXT    NOT NULL,
  attempt      INTEGER NOT NULL DEFAULT 1,
  courier_note TEXT,

  resolved_via TEXT,
  resolved_at  TIMESTAMP(3),

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_ndr_events_shipment
    FOREIGN KEY (shipment_id) REFERENCES shipments(id)
);

CREATE INDEX idx_ndr_events_shipment_id ON ndr_events(shipment_id);

-- ─────────────────────────────────────────────────────────────
-- RTO INTELLIGENCE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE rto_events (
  id       TEXT NOT NULL PRIMARY KEY,
  order_id TEXT NOT NULL,

  score_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  score     INTEGER      NOT NULL,

  pincode_risk_score   INTEGER,
  phone_validity       INTEGER,
  order_value          DECIMAL(12,2),
  time_of_day          INTEGER,
  day_of_week          INTEGER,
  customer_rto_count   INTEGER,
  customer_order_count INTEGER,
  product_category     TEXT,

  rule   TEXT,
  action TEXT,

  CONSTRAINT fk_rto_events_order
    FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE INDEX idx_rto_events_order_id ON rto_events(order_id);

CREATE TABLE pincode_risk (
  pincode      TEXT         NOT NULL PRIMARY KEY,
  rto_rate     DECIMAL(5,4) NOT NULL,
  delivery_rate DECIMAL(5,4) NOT NULL,
  avg_attempts DECIMAL(4,2) NOT NULL,
  cod_available BOOLEAN     NOT NULL DEFAULT TRUE,
  top_courier  TEXT,
  sample_size  INTEGER      NOT NULL DEFAULT 0,
  last_updated TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─────────────────────────────────────────────────────────────
-- BILLING
-- ─────────────────────────────────────────────────────────────

CREATE TABLE platform_fees (
  id       TEXT NOT NULL PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,

  delivered_amount DECIMAL(12,2) NOT NULL,
  fee_rate         DECIMAL(5,4)  NOT NULL,
  fee_amount       DECIMAL(12,2) NOT NULL,
  gst_amount       DECIMAL(12,2) NOT NULL,
  total_charged    DECIMAL(12,2) NOT NULL,

  status      "FeeStatus"  NOT NULL DEFAULT 'PENDING',
  deducted_at TIMESTAMP(3),
  invoice_no  TEXT,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_platform_fees_order
    FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- ─────────────────────────────────────────────────────────────
-- ADS ENGINE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE ad_campaigns (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  platform    "AdPlatform"     NOT NULL,
  external_id TEXT,

  name      TEXT             NOT NULL,
  status    "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
  objective TEXT,
  template  TEXT,

  daily_budget    DECIMAL(12,2),
  lifetime_budget DECIMAL(12,2),

  spend             DECIMAL(12,2) NOT NULL DEFAULT 0,
  impressions       INTEGER       NOT NULL DEFAULT 0,
  clicks            INTEGER       NOT NULL DEFAULT 0,
  purchases         INTEGER       NOT NULL DEFAULT 0,
  delivered_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
  rto_loss          DECIMAL(12,2) NOT NULL DEFAULT 0,

  delivered_roas DECIMAL(8,4),
  cpa            DECIMAL(12,2),

  start_date TIMESTAMP(3),
  end_date   TIMESTAMP(3),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_ad_campaigns_store
    FOREIGN KEY (store_id) REFERENCES stores(id)
);

CREATE INDEX idx_ad_campaigns_store_id ON ad_campaigns(store_id);

CREATE TABLE ad_sets (
  id          TEXT NOT NULL PRIMARY KEY,
  campaign_id TEXT NOT NULL,

  external_id  TEXT,
  name         TEXT             NOT NULL,
  status       "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
  targeting    JSONB            NOT NULL DEFAULT '{}',
  daily_budget DECIMAL(12,2),

  spend             DECIMAL(12,2) NOT NULL DEFAULT 0,
  purchases         INTEGER       NOT NULL DEFAULT 0,
  delivered_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
  rto_rate          DECIMAL(5,4),

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_ad_sets_campaign
    FOREIGN KEY (campaign_id) REFERENCES ad_campaigns(id) ON DELETE CASCADE
);

-- ─────────────────────────────────────────────────────────────
-- WHATSAPP
-- ─────────────────────────────────────────────────────────────

CREATE TABLE whatsapp_configs (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL UNIQUE,

  bsp             TEXT    NOT NULL DEFAULT 'gupshup',
  phone_number_id TEXT,
  waba_id         TEXT,
  access_token    TEXT,

  templates JSONB NOT NULL DEFAULT '{}',

  is_active  BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT fk_wa_config_store
    FOREIGN KEY (store_id) REFERENCES stores(id)
);

CREATE TABLE whatsapp_messages (
  id       TEXT NOT NULL PRIMARY KEY,
  store_id TEXT NOT NULL,

  "to"          TEXT              NOT NULL,
  type          "WaMessageType"   NOT NULL,
  template_name TEXT,
  content       JSONB             NOT NULL,

  status      "WaMessageStatus" NOT NULL DEFAULT 'QUEUED',
  external_id TEXT,
  fail_reason TEXT,

  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at    TIMESTAMP(3),
  read_at    TIMESTAMP(3)
);

CREATE INDEX idx_whatsapp_messages_store_id  ON whatsapp_messages(store_id);
CREATE INDEX idx_whatsapp_messages_created_at ON whatsapp_messages(created_at DESC);

-- ─────────────────────────────────────────────────────────────
-- PLATFORM USERS (Admin & Ops staff)
-- ─────────────────────────────────────────────────────────────

CREATE TABLE platform_users (
  id            TEXT         NOT NULL PRIMARY KEY,
  email         TEXT         NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,
  name          TEXT         NOT NULL,
  role          "UserRole"   NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP(3) NOT NULL
);

CREATE TABLE platform_sessions (
  id               TEXT         NOT NULL PRIMARY KEY,
  platform_user_id TEXT         NOT NULL,
  token            TEXT         NOT NULL UNIQUE,
  expires_at       TIMESTAMP(3) NOT NULL,
  created_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_platform_sessions_user
    FOREIGN KEY (platform_user_id) REFERENCES platform_users(id) ON DELETE CASCADE
);

CREATE INDEX idx_platform_sessions_user_id ON platform_sessions(platform_user_id);
