<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { money, shop, subtotal } from './store'
import { track } from './track'

const coupon = ref(''), type = ref('card')
onMounted(() => {
  track.page('checkout')
  track.checkout()
})
async function pay() {
  const r = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lines: shop.lines, coupon: coupon.value, client: shop.client, consent: shop.consent }) })
  const { id } = await r.json()
  track.payment(type.value)
  location.href = '/pay/' + id                                // leaves the shop: whatever is still on its way must survive this
}
</script>

<template>
  <h1>Checkout</h1>
  <p>Subtotal <b data-test="subtotal">{{ money(subtotal()) }}</b></p>
  <label>Coupon <input v-model="coupon"></label>
  <label><input v-model="type" type="radio" value="card"> Card</label> <label><input v-model="type" type="radio" value="invoice"> Invoice</label>
  <button @click="pay">Continue to payment</button>
</template>
