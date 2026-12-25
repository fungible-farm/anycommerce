// Rules shared with the server and the storefront (wasm-api, Rust). This file only adds types.
import * as core from '@wasm/anycommerce_wasm.js';
import type { Schemas } from '@/api/client';

type Order = Schemas['Order'];

export const formatMoney = (m: Schemas['Money']): string => core.formatMoney(m);

/** Per action: why the server would refuse it on this order, or `null` when it would not. */
export const orderActions = (o: Pick<Order, 'status' | 'fulfillment_status'>): { cancel: string | null; fulfill: string | null } =>
  core.orderActions(o.status, o.fulfillment_status);
