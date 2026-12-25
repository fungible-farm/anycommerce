// Storefront API v1 shapes (commercerack-backend, /storefront/api/v1). Additive fields may appear.

/** Integer minor units + ISO 4217 code. Never convert to float. */
export interface Money {
  amount_minor: number;
  currency: string;
}

export interface ProductOption {
  id: string;
  name: string;
  position: number;
  values: string[];
}

export interface Variant {
  id: string;
  product_id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  price: Money;
  compare_at_price: Money | null;
  weight_g: number;
  position: number;
  options: string[];
  /** Sellable stock; null = unlimited. */
  available: number | null;
}

/** Product image, in display order. */
export interface Media {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
  thumbnail_url: string;
}

export interface Product {
  id: string;
  handle: string;
  title: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  vendor: string;
  product_type: string;
  tags: string[];
  options: ProductOption[];
  variants: Variant[];
  /** Images by position; the first one represents the product. */
  media: Media[];
  created_at: string;
  updated_at: string;
}

export interface Collection {
  id: string;
  handle: string;
  title: string;
  description: string;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface CollectionDetail extends Collection {
  /** First page of the collection's products, in collection order. */
  products: Product[];
  /** Cursor for `/products?collection=&after=`; null when there are no more. */
  products_next: string | null;
}

export interface Page<T> {
  items: T[];
  next: string | null;
}

export interface ProductQuery {
  q?: string;
  collection?: string;
  limit?: number;
  after?: string;
}

export interface CartLine {
  variant_id: string;
  product_id: string;
  product_title: string;
  product_handle: string;
  variant_title: string;
  sku: string | null;
  quantity: number;
  unit_price: Money;
  line_total: Money;
  available: number | null;
}

export interface CartTotals {
  subtotal: Money;
  discount: Money;
  shipping: Money;
  tax: Money;
  /** (subtotal − discount) + shipping + tax */
  total: Money;
  /** Gift card tender checkout will debit (≤ total). */
  gift_cards?: Money;
  /** Left to pay by card: total − gift_cards. */
  due?: Money;
}

export interface AppliedDiscount {
  code: string;
  kind: 'percentage' | 'fixed';
  /** 0 when not applicable. */
  amount: Money;
  applicable: boolean;
  /** Why it does not apply; null when applicable. */
  message: string | null;
}

export interface AppliedGiftCard {
  id: string;
  last4: string;
  balance: Money;
  /** What checkout will debit from this card. */
  amount: Money;
  message: string | null;
}

/** Backend `Address` (ISO 3166-1 alpha-2 country). */
export interface Address {
  first_name: string;
  last_name: string;
  company: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postal_code: string;
  country: string;
  phone: string;
}

export interface Cart {
  id: string;
  customer_id?: string | null;
  email?: string | null;
  currency: string;
  shipping_address?: Address | null;
  shipping_rate?: ShippingRate | null;
  tax_lines?: TaxLine[];
  discount_codes?: AppliedDiscount[];
  gift_cards?: AppliedGiftCard[];
  status?: string;
  lines: CartLine[];
  item_count: number;
  totals: CartTotals;
  updated_at?: string;
}

export interface CartPatch {
  email?: string;
  shipping_address?: Address;
  shipping_rate_id?: string;
}

export interface ShippingRate {
  rate_id: string;
  name: string;
  price: Money;
}

export interface TaxLine {
  name: string;
  rate_bps: number;
  amount: Money;
}

export interface OrderLine {
  id: string;
  variant_id: string | null;
  product_id: string | null;
  sku: string | null;
  title: string;
  variant_title: string;
  unit_price: Money;
  quantity: number;
  total: Money;
}

export interface Order {
  id: string;
  number: number;
  email: string;
  currency: string;
  subtotal: Money;
  shipping: Money;
  tax: Money;
  discount: Money;
  total: Money;
  paid: Money;
  status: string;
  financial_status: string;
  fulfillment_status: string;
  shipping_address: Address | null;
  lines: OrderLine[];
  created_at: string;
}

export interface PaymentIntent {
  id: string;
  stripe_intent_id: string;
  client_secret: string;
  amount_minor: number;
  currency: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

/** `GET /customers/me` (backend CustomerProfile). */
export interface CustomerProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  accepts_marketing: boolean;
  /** password or linked SSO login */
  registered: boolean;
  created_at: string;
}

export interface PaypalOrder {
  paypal_order_id: string;
  amount_minor: number;
  currency: string;
}

export interface PaypalCapture {
  status: 'succeeded' | 'processing' | 'declined';
  /** PayPal's reason for a decline. */
  code: string | null;
}
