<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { money, shop, type Order } from './store'
import { track } from './track'

const props = defineProps<{ id: string }>()
const order = ref<Order>()
onMounted(async () => {
  track.page('thanks')
  order.value = await (await fetch('/api/order/' + props.id)).json()
  shop.lines = []
  track.purchase(order.value!)
})
</script>

<template>
  <h1>Thank you</h1>
  <dl v-if="order" data-test="order">
    <dt>Order</dt><dd data-test="id">{{ order.id }}</dd><dt>Discount</dt><dd data-test="discount">{{ money(order.discount) }}</dd><dt>Shipping</dt><dd data-test="shipping">{{ money(order.shipping) }}</dd>
    <dt>Tax</dt><dd data-test="tax">{{ money(order.tax) }}</dd><dt>Total</dt><dd data-test="total">{{ money(order.total) }}</dd>
  </dl>
</template>
