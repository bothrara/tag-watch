import { reactive, watch } from 'vue'
import catalog from './catalog.json'

export type Product = (typeof catalog)[number]
export type Line = { sku: string; qty: number }
export type Order = { id: string; lines: { sku: string; qty: number; price: number }[]; subtotal: number; discount: number; shipping: number; tax: number; total: number; coupon: string }

export const products: Product[] = catalog
export const find = (sku: string) => products.find(p => p.sku === sku)!
export const cents = (x: number) => Math.round(x * 100) / 100
export const money = (x: number) => '$' + x.toFixed(2)

const saved = (k: string, other: any) => { try { return JSON.parse(localStorage.getItem(k)!) ?? other } catch { return other } }
export const shop = reactive({
  path: location.pathname + location.search,
  lines: saved('cart', []) as Line[],
  consent: saved('consent', null) as 'granted' | 'denied' | null,
  user: saved('user', null) as string | null,
  client: saved('client', Math.random().toString(36).slice(2) + Date.now().toString(36)) as string,
  variant: saved('variant', Math.random() < .5 ? 'control' : 'fast_badge') as string,
})
for (const k of ['consent', 'user', 'client', 'variant'] as const) watch(() => shop[k], v => localStorage.setItem(k, JSON.stringify(v)), { immediate: true, flush: 'sync' })
watch(() => shop.lines, v => localStorage.setItem('cart', JSON.stringify(v)), { deep: true, flush: 'sync' })

export function go(path: string) {
  history.pushState(null, '', path)
  shop.path = path
  scrollTo(0, 0)
}
addEventListener('popstate', () => { shop.path = location.pathname + location.search })

export const subtotal = () => cents(shop.lines.reduce((s, l) => s + find(l.sku).price * l.qty, 0))
export function add(sku: string, qty: number) {
  const l = shop.lines.find(l => l.sku === sku)
  l ? l.qty += qty : shop.lines.push({ sku, qty })
}
export function remove(sku: string) { shop.lines = shop.lines.filter(l => l.sku !== sku) }
