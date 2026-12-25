<script setup lang="ts">
// Discount code (one per cart) and gift cards (tender, debited at checkout). The API prices them; errors
// (unknown code, below minimum, empty card…) come back as 422 with the reason.
import { ref } from 'vue';
import { formatMoney } from '@/lib/core';
import { useCartStore } from '@/stores/cart';

const cart = useCartStore();
const discountCode = ref('');
const giftCode = ref('');
const errors = ref<{ discount: string | null; gift: string | null }>({ discount: null, gift: null });
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function run(which: 'discount' | 'gift', f: () => Promise<void>): Promise<boolean> {
  errors.value[which] = null;
  try {
    await f();
    return true;
  } catch (e) {
    errors.value[which] = msg(e);
    return false;
  } finally {
    cart.error = null; // shown next to the field instead
  }
}
async function applyDiscount() {
  if (discountCode.value.trim() && (await run('discount', () => cart.applyDiscount(discountCode.value))))
    discountCode.value = '';
}
async function applyGiftCard() {
  if (giftCode.value.trim() && (await run('gift', () => cart.applyGiftCard(giftCode.value)))) giftCode.value = '';
}
</script>

<template>
  <div class="promo">
    <form data-testid="discount-form" @submit.prevent="applyDiscount">
      <label for="promo-discount">Discount code</label>
      <input id="promo-discount" v-model="discountCode" data-testid="discount-input" autocomplete="off" />
      <button type="submit" class="quiet" :disabled="cart.loading">Apply code</button>
      <span v-if="errors.discount" class="error" role="alert" data-testid="discount-error">{{ errors.discount }}</span>
    </form>
    <ul v-if="cart.cart?.discount_codes?.length" class="applied">
      <li v-for="d in cart.cart.discount_codes" :key="d.code" data-testid="applied-discount">
        <strong>{{ d.code }}</strong>
        <span v-if="d.applicable"> −{{ formatMoney(d.amount) }}</span>
        <span v-else class="error"> not applied: {{ d.message }}</span>
        <button type="button" class="link" :disabled="cart.loading" :aria-label="`Remove code ${d.code}`"
          @click="run('discount', () => cart.removeDiscount(d.code))">Remove</button>
      </li>
    </ul>

    <form data-testid="gift-card-form" @submit.prevent="applyGiftCard">
      <label for="promo-gift">Gift card</label>
      <input id="promo-gift" v-model="giftCode" data-testid="gift-card-input" autocomplete="off" />
      <button type="submit" class="quiet" :disabled="cart.loading">Apply gift card</button>
      <span v-if="errors.gift" class="error" role="alert" data-testid="gift-card-error">{{ errors.gift }}</span>
    </form>
    <ul v-if="cart.cart?.gift_cards?.length" class="applied">
      <li v-for="g in cart.cart.gift_cards" :key="g.id" data-testid="applied-gift-card">
        Gift card •••• {{ g.last4 }}: −{{ formatMoney(g.amount) }} (balance {{ formatMoney(g.balance) }})
        <span v-if="g.message" class="error"> {{ g.message }}</span>
        <button type="button" class="link" :disabled="cart.loading" :aria-label="`Remove gift card ${g.last4}`"
          @click="run('gift', () => cart.removeGiftCard(g.id))">Remove</button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.promo form { display: grid; grid-template-columns: 1fr max-content; gap: 0 0.5rem; align-items: center; margin: 0 0 0.75rem; }
.promo label, .promo .error { grid-column: 1 / -1; }
.promo button { margin: 0; }
.applied { list-style: none; padding: 0; margin: 0 0 0.75rem; }
</style>
