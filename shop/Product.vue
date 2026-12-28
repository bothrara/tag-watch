<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { add, find, money, shop } from './store'
import { track } from './track'

const props = defineProps<{ sku: string }>()
const p = find(props.sku), qty = ref(1), added = ref(false)
onMounted(() => {
  track.page('product')
  track.view(p)
  track.experiment('delivery_badge', shop.variant)
})
function buy() {
  add(p.sku, qty.value)
  track.add(p, qty.value)
  added.value = true
}
</script>

<template>
  <h1>{{ p.name }}</h1>
  <p>{{ p.brand }} <span v-if="shop.variant === 'fast_badge'" data-test="badge">Ships today</span></p>
  <p><b data-test="price">{{ money(p.price) }}</b></p>
  <label>Quantity <input v-model.number="qty" type="number" min="1"></label> <button @click="buy">Add to cart</button>
  <p v-if="added" role="status">Added.</p>
</template>
