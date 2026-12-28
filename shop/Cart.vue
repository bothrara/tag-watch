<script setup lang="ts">
import { onMounted } from 'vue'
import { find, go, money, remove, shop, subtotal, type Line } from './store'
import { track } from './track'

onMounted(() => {
  track.page('cart')
  if (shop.lines.length) track.cart()
})
function drop(l: Line) {
  track.remove(find(l.sku), l.qty)
  remove(l.sku)
}
</script>

<template>
  <h1>Cart</h1>
  <p v-if="!shop.lines.length">Your cart is empty.</p>
  <template v-else>
    <table><tr v-for="l in shop.lines" :key="l.sku" data-test="line" :data-sku="l.sku"><td>{{ find(l.sku).name }}</td><td data-test="qty">{{ l.qty }}</td><td>{{ money(find(l.sku).price) }}</td><td><button @click="drop(l)">Remove</button></td></tr></table>
    <p>Subtotal <b data-test="subtotal">{{ money(subtotal()) }}</b></p>
    <button @click="go('/checkout')">Check out</button>
  </template>
</template>
