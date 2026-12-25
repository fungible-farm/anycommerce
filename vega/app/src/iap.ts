// Page -> native IAP bridge for the Vega spike, via react-native-iap (OpenIAP) on Vega,
// which wraps @amazon-devices/keplerscript-appstore-iap-lib's PurchasingService.
import * as Iap from 'react-native-iap';
import {PurchasingService} from '@amazon-devices/keplerscript-appstore-iap-lib';

// Spike: give the report POST time to leave before a call that may abort the process.
const settle = () => new Promise(r => setTimeout(r, 800));

const errText = (e: unknown) =>
  e instanceof Error ? `${e.name}: ${e.message}` : JSON.stringify(e);

let connected: Promise<unknown> | null = null;
const connect = (push: (l: string) => void) => {
  if (!connected) {
    connected = Iap.initConnection().then(
      ok => {
        push(`iap.initConnection -> ${JSON.stringify(ok)}`);
        return ok;
      },
      e => {
        push(`iap.initConnection FAILED ${errText(e)}`);
        connected = null;
        throw e;
      },
    );
  }
  return connected;
};

export async function handleIap(msg: any, push: (l: string) => void): Promise<unknown> {
  try {
    push(`${msg.type} -> calling`);
    await settle();
    if (msg.type === 'iap.userData') {
      // Direct Amazon API, bypassing react-native-iap, to isolate where a failure is.
      const res = await PurchasingService.getUserData({fetchUserProfileAccessConsentStatus: false} as any);
      push(`iap.userData (direct) -> ${JSON.stringify(res)}`);
      return {ok: true, type: msg.type, res};
    }
    await connect(push);
    await settle();
    if (msg.type === 'iap.getProducts') {
      const products = await Iap.fetchProducts({skus: msg.skus, type: 'in-app'});
      push(`iap.getProducts -> ${JSON.stringify(products)}`);
      return {ok: true, type: msg.type, products};
    }
    if (msg.type === 'iap.purchase') {
      const purchase = await Iap.requestPurchase({
        request: {google: {skus: [msg.sku]}},
        type: 'in-app',
      } as any);
      push(`iap.purchase -> ${JSON.stringify(purchase)}`);
      return {ok: true, type: msg.type, purchase};
    }
    return {ok: false, type: msg.type, error: 'unknown IAP message'};
  } catch (e) {
    push(`${msg.type} FAILED ${errText(e)}`);
    return {ok: false, type: msg.type, error: errText(e)};
  }
}
