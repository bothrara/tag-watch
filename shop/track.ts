import { cents, find, shop, subtotal, type Order, type Product } from './store'

declare global { interface Window { dataLayer: any[] } }

/** People type their address into any box. It must never reach a tag. */
const mask = (s: string) => s.replace(/[^\s@/?&=]+@[^\s@/?&=]+/g, '[email]')

function push(event: string, params: Record<string, unknown> = {}) {
  window.dataLayer.push({ event, event_id: crypto.randomUUID(), ...params })
}
const item = (p: Product, more = {}) => ({ item_id: p.sku, item_name: p.name, item_brand: p.brand, item_category: p.category, price: p.price, quantity: 1, ...more })
const basket = () => shop.lines.map(l => item(find(l.sku), { quantity: l.qty }))
const money = (value: number) => ({ currency: 'USD', value: cents(value) })

export const track = {
  page: (type: string) => push('page_view', { page_path: location.pathname, page_type: type }),
  list: (id: string, items: Product[]) => push('view_item_list', { item_list_id: id, items: items.map((p, i) => item(p, { index: i, item_list_id: id })) }),
  select: (id: string, p: Product, i: number) => push('select_item', { item_list_id: id, items: [item(p, { index: i, item_list_id: id })] }),
  view: (p: Product) => push('view_item', { ...money(p.price), items: [item(p)] }),
  search: (term: string, results: number) => push('search', { search_term: mask(term), results }),
  add: (p: Product, qty: number) => push('add_to_cart', { ...money(p.price * qty), items: [item(p, { quantity: qty })] }),
  remove: (p: Product, qty: number) => push('remove_from_cart', { ...money(p.price * qty), items: [item(p, { quantity: qty })] }),
  cart: () => push('view_cart', { ...money(subtotal()), items: basket() }),
  checkout: () => push('begin_checkout', { ...money(subtotal()), items: basket() }),
  payment: (type: string) => push('add_payment_info', { ...money(subtotal()), payment_type: type, items: basket() }),
  login: (method: string) => push('login', { method }),
  experiment: (id: string, variant: string) => push('experiment_view', { experiment_id: id, variant_id: variant }),
  purchase(o: Order) {
    const key = 'bought ' + o.id                              // a reload of the thank-you page is not a second order
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
    push('purchase', { transaction_id: o.id, ...money(o.total), tax: o.tax, shipping: o.shipping, coupon: o.coupon, items: o.lines.map(l => item(find(l.sku), { quantity: l.qty, price: l.price })) })
  },
}
