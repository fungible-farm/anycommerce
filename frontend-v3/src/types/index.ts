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
  total: Money;
}

export interface Cart {
  id: string;
  customer_id?: string | null;
  email?: string | null;
  currency: string;
  shipping_address?: unknown;
  status?: string;
  lines: CartLine[];
  item_count: number;
  totals: CartTotals;
  updated_at?: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
