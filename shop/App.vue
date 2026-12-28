<script setup lang="ts">
import { computed, ref } from 'vue'
import { go, shop } from './store'
import { track } from './track'
import List from './List.vue'
import Product from './Product.vue'
import Cart from './Cart.vue'
import Checkout from './Checkout.vue'
import Thanks from './Thanks.vue'

const term = ref(''), email = ref('')
const route = computed(() => {
  const [path, query] = shop.path.split('?')
  const [, a = '', b = ''] = path.split('/')
  if (a === 'c') return { view: List, props: { category: b } }
  if (a === 'search') return { view: List, props: { term: new URLSearchParams(query).get('q') ?? '' } }
  if (a === 'p') return { view: Product, props: { sku: b } }
  if (a === 'cart') return { view: Cart, props: {} }
  if (a === 'checkout') return { view: Checkout, props: {} }
  if (a === 'thanks') return { view: Thanks, props: { id: b } }
  return { view: List, props: {} }
})
const count = computed(() => shop.lines.reduce((s, l) => s + l.qty, 0))

function login() {
  shop.user = email.value
  track.login('email')
}
function consent(x: 'granted' | 'denied') {
  shop.consent = x
  window.dataLayer.push({ event: 'consent_update', analytics: x })
}
if (shop.consent) window.dataLayer.push({ event: 'consent_update', analytics: shop.consent })
</script>

<template>
  <header>
    <a href="/" @click.prevent="go('/')">Workbench Supply</a>
    <a v-for="c in ['drills', 'gloves', 'fasteners']" :key="c" :href="'/c/' + c" @click.prevent="go('/c/' + c)">{{ c }}</a>
    <form role="search" @submit.prevent="go('/search?q=' + encodeURIComponent(term))"><input v-model="term" aria-label="Search"><button>Search</button></form>
    <a href="/cart" data-test="cart" @click.prevent="go('/cart')">Cart ({{ count }})</a>
    <span v-if="shop.user" data-test="user">{{ shop.user }}</span>
    <form v-else @submit.prevent="login"><input v-model="email" type="email" aria-label="Email"><button>Log in</button></form>
  </header>
  <main><component :is="route.view" :key="shop.path" v-bind="route.props" /></main>
  <div v-if="!shop.consent" class="banner">We would like to measure how the shop is used. <button @click="consent('granted')">Accept</button> <button @click="consent('denied')">Decline</button></div>
</template>
