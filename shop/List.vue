<script setup lang="ts">
import { onMounted } from 'vue'
import { go, money, products, type Product } from './store'
import { track } from './track'

const props = defineProps<{ category?: string; term?: string }>()
const word = (props.term ?? '').toLowerCase()
const shown = products.filter(p => props.category ? p.category === props.category : props.term !== undefined ? p.name.toLowerCase().includes(word) : p.sku.endsWith('1') || p.sku.endsWith('5'))
const list = props.category ? 'category_' + props.category : props.term !== undefined ? 'search' : 'home_popular'

onMounted(() => {
  track.page(props.category ? 'category' : props.term !== undefined ? 'search' : 'home')
  if (props.term !== undefined) track.search(props.term, shown.length)
  if (shown.length) track.list(list, shown)
})
function open(p: Product, i: number) {
  track.select(list, p, i)
  go('/p/' + p.sku)
}
</script>

<template>
  <h1>{{ category ?? (term !== undefined ? `Results for ${term}` : 'Popular now') }}</h1>
  <p v-if="!shown.length">Nothing found.</p>
  <ul class="items">
    <li v-for="(p, i) in shown" :key="p.sku" data-test="card" :data-sku="p.sku"><a :href="'/p/' + p.sku" @click.prevent="open(p, i)">{{ p.name }}</a><br>{{ p.brand }}<br><b data-test="price">{{ money(p.price) }}</b></li>
  </ul>
</template>
