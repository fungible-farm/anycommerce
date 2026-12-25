<script setup lang="ts">
// PayPal button (JS SDK v6). Loaded only when VITE_PAYPAL_CLIENT_ID is set. The backend creates the PayPal
// order (it knows the amount) and takes the money after the shopper approves it in PayPal's window.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { OneTimePaymentSession, PayPalButtonElement } from '@paypal/paypal-js/sdk-v6';
import { api, ApiError } from '@/api';
import { paypalClientId, paypalEnvironment } from '@/stores/checkout';

const props = defineProps<{ orderId: string; cartId?: string; currency: string }>();
/** paid: the money was taken, or PayPal is still reviewing it (a webhook settles the order). */
const emit = defineEmits<{ paid: [] }>();
const el = ref<HTMLElement | null>(null);
const busy = ref(false);
const error = ref<string | null>(null);
const unavailable = ref(false);
let session: OneTimePaymentSession | null = null;
let gone = false;

onMounted(async () => {
  try {
    const { loadCoreSdkScript } = await import('@paypal/paypal-js/sdk-v6');
    const paypal = await loadCoreSdkScript({ environment: paypalEnvironment() });
    if (!paypal) throw new Error('PayPal failed to load');
    const sdk = await paypal.createInstance({
      clientId: paypalClientId(),
      components: ['paypal-payments'],
      pageType: 'checkout',
    });
    const methods = await sdk.findEligibleMethods({ currencyCode: props.currency });
    if (gone || !el.value) return;
    if (!methods.isEligible('paypal')) {
      unavailable.value = true;
      return;
    }
    session = sdk.createPayPalOneTimePaymentSession({
      onApprove: ({ orderId }) => capture(orderId),
      onCancel: () => (busy.value = false),
      onError: (e) => fail(e, 'PayPal reported a problem. Nothing was charged; please try again.'),
    });
    const button: PayPalButtonElement = document.createElement('paypal-button');
    button.type = 'pay';
    button.addEventListener('click', start);
    el.value.append(button);
  } catch (e) {
    console.error('PayPal', e);
    unavailable.value = true;
  }
});
onBeforeUnmount(() => {
  gone = true;
  session?.destroy();
});

function fail(e: unknown, message: string) {
  console.error('PayPal', e);
  error.value ??= message; // the first failure is the cause; PayPal reports it again as its own
  busy.value = false;
}

async function start() {
  if (!session || busy.value) return;
  busy.value = true;
  error.value = null;
  // not awaited: the browser only lets PayPal open its window directly from the click
  const order = api.paypalOrder(props.orderId, props.cartId).then((o) => ({ orderId: o.paypal_order_id }));
  order.catch((e) => fail(e, e instanceof ApiError && e.status < 500 ? e.message : 'PayPal is not reachable right now; please try again.'));
  try {
    await session.start({ presentationMode: 'auto' }, order);
  } catch (e) {
    fail(e, 'The PayPal window could not be opened; please try again.');
  }
}

async function capture(paypalOrderId: string) {
  try {
    const { status } = await api.paypalCapture(paypalOrderId, props.orderId, props.cartId);
    if (status === 'declined') {
      error.value = 'PayPal could not take this payment, and nothing was charged. Try again with another card or account.';
      return;
    }
    emit('paid');
  } catch (e) {
    fail(
      e,
      e instanceof ApiError && e.status < 500
        ? e.message
        : "We couldn't confirm the payment. Please check the order's status in a few minutes before paying again.",
    );
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="paypal-payment">
    <div ref="el" data-testid="paypal-button" :aria-busy="busy" />
    <p v-if="unavailable" class="note" data-testid="paypal-unavailable">PayPal isn't available for this order right now.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>
