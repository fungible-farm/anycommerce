<script setup lang="ts">
import { computed, reactive } from 'vue';
import { countries, postalCodeRequired, regions } from '@/lib/core';
import { useCartStore } from '@/stores/cart';
import { useCheckoutStore } from '@/stores/checkout';
import type { Address } from '@/types';

const checkout = useCheckoutStore();
const cart = useCartStore();
const blank: Address = {
  first_name: '', last_name: '', company: '', line1: '', line2: '', city: '',
  region: '', postal_code: '', country: import.meta.env.VITE_SHOP_COUNTRY || 'US', phone: '',
};
// prefill: what the shopper entered this session, else what the cart already holds
const form = reactive({
  email: checkout.state.email ?? cart.cart?.email ?? '',
  address: { ...blank, ...(checkout.state.shipping_address ?? cart.cart?.shipping_address ?? {}) } as Address,
});
const allCountries = countries();
const regionList = computed(() => regions(form.address.country));
const postalRequired = computed(() => postalCodeRequired(form.address.country));
const err = computed(() => checkout.fieldErrors);

function submit() {
  checkout.submitContact(form.email, { ...form.address });
}
</script>

<template>
  <form class="checkout-form" novalidate @submit.prevent="submit">
    <h2>Contact</h2>
    <div class="field"><label for="f-email">Email</label>
        <input id="f-email" v-model="form.email" type="email" name="email" autocomplete="email" />
        <span v-if="err.email" class="error">{{ err.email }}</span></div>

    <h2>Shipping address</h2>
    <div class="row">
      <div class="field"><label for="f-first_name">First name</label>
        <input id="f-first_name" v-model="form.address.first_name" name="first_name" autocomplete="given-name" />
        <span v-if="err.first_name" class="error">{{ err.first_name }}</span></div>
      <div class="field"><label for="f-last_name">Last name</label>
        <input id="f-last_name" v-model="form.address.last_name" name="last_name" autocomplete="family-name" />
        <span v-if="err.last_name" class="error">{{ err.last_name }}</span></div>
    </div>
    <div class="field"><label for="f-company">Company (optional)</label>
        <input id="f-company" v-model="form.address.company" name="company" autocomplete="organization" />
        </div>
    <div class="field"><label for="f-line1">Address</label>
        <input id="f-line1" v-model="form.address.line1" name="line1" autocomplete="address-line1" />
        <span v-if="err.line1" class="error">{{ err.line1 }}</span></div>
    <div class="field"><label for="f-line2">Apartment, suite (optional)</label>
        <input id="f-line2" v-model="form.address.line2" name="line2" autocomplete="address-line2" />
        </div>
    <div class="row">
      <div class="field"><label for="f-city">City</label>
        <input id="f-city" v-model="form.address.city" name="city" autocomplete="address-level2" />
        <span v-if="err.city" class="error">{{ err.city }}</span></div>
      <div class="field"><label for="f-country">Country</label>
        <select id="f-country" v-model="form.address.country" name="country" autocomplete="country">
          <option v-for="c in allCountries" :key="c.code" :value="c.code">{{ c.name }}</option>
        </select>
        <span v-if="err.country" class="error">{{ err.country }}</span></div>
    </div>
    <div class="row">
      <div class="field"><label for="f-region">State / province</label>
        <select id="f-region" v-if="regionList.length" v-model="form.address.region" name="region" autocomplete="address-level1">
          <option value="" disabled>Select…</option>
          <option v-for="r in regionList" :key="r.code" :value="r.code">{{ r.name }}</option>
        </select>
        <input id="f-region" v-else v-model="form.address.region" name="region" autocomplete="address-level1" />
        <span v-if="err.region" class="error">{{ err.region }}</span></div>
      <div class="field"><label for="f-postal_code">Postal code{{ postalRequired ? '' : ' (optional)' }}</label>
        <input id="f-postal_code" v-model="form.address.postal_code" name="postal_code" autocomplete="postal-code" />
        <span v-if="err.postal_code" class="error">{{ err.postal_code }}</span></div>
    </div>
    <div class="field"><label for="f-phone">Phone (optional)</label>
        <input id="f-phone" v-model="form.address.phone" name="phone" type="tel" autocomplete="tel" />
        <span v-if="err.phone" class="error">{{ err.phone }}</span></div>
    <button type="submit" :disabled="checkout.busy">Continue to shipping</button>
  </form>
</template>
