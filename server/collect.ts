/** What the server does with a hit: read it, clean it, keep it once, pass it on. */
export type Row = { event_id: string; event_name: string; at: number; client_id: string; session_id: string; page: string; params: Record<string, string | number>; items: Record<string, string | number>[]; source: 'browser' | 'server' }
export type Store = { events: Row[]; rejected: { why: string; query: string }[]; ads: Record<string, string>[]; orders: Order[] }
export type Order = { id: string; lines: { sku: string; qty: number; price: number }[]; subtotal: number; discount: number; shipping: number; tax: number; total: number; coupon: string; client: string; consent: string | null; paid: boolean }

const ITEM: Record<string, string> = { id: 'item_id', nm: 'item_name', br: 'item_brand', ca: 'item_category', pr: 'price', qt: 'quantity', lp: 'index', li: 'item_list_id' }
const NUMBERS = new Set(['price', 'quantity', 'index'])
const KNOWN = new Set(['page_view', 'view_item_list', 'select_item', 'view_item', 'search', 'add_to_cart', 'remove_from_cart', 'view_cart', 'begin_checkout', 'add_payment_info', 'purchase', 'login', 'experiment_view'])
const EMAIL = /[^\s@/?&=]+(@|%40)[^\s@/?&=]+\.[a-z]{2,}/gi

export const clean = (s: string) => s.replace(EMAIL, '[email]')

export function decode(q: URLSearchParams): Row {
  const params: Row['params'] = {}, items: Row['items'] = []
  for (const [k, v] of q) {
    if (k.startsWith('epn.')) params[k.slice(4)] = Number(v)
    else if (k.startsWith('ep.')) params[k.slice(3)] = clean(v)
    else if (k === 'cu') params.currency = v
    else if (/^pr\d+$/.test(k)) {
      items[Number(k.slice(2)) - 1] = Object.fromEntries(v.split('~').map(x => { const n = ITEM[x.slice(0, 2)]; return [n, NUMBERS.has(n) ? Number(x.slice(2)) : x.slice(2)] }))
    }
  }
  const event_id = String(params.event_id ?? '')
  delete params.event_id
  return { event_id, event_name: q.get('en') ?? '', at: Date.now(), client_id: q.get('cid') ?? '', session_id: q.get('sid') ?? '', page: clean(q.get('dl') ?? ''), params, items, source: 'browser' }
}

export function collect(s: Store, query: string) {
  const row = decode(new URLSearchParams(query))
  if (!KNOWN.has(row.event_name)) return void s.rejected.push({ why: 'unknown event', query })
  if (!row.event_id) return void s.rejected.push({ why: 'no event id', query })
  if (s.events.some(e => e.event_id === row.event_id)) return void s.rejected.push({ why: 'sent twice', query })
  if (row.event_name === 'purchase') {
    const old = s.events.findIndex(e => e.event_name === 'purchase' && e.params.transaction_id === row.params.transaction_id)
    if (old >= 0 && s.events[old].source === 'browser') return void s.rejected.push({ why: 'order counted already', query })
    if (old >= 0) s.events.splice(old, 1)                     // the browser knows the session, so its version replaces the one made by the server
  }
  s.events.push(row)
}

/** The payment itself counts the order, so a blocked or closed browser does not lose it. */
export function paid(s: Store, o: Order, names: Map<string, any>) {
  o.paid = true
  if (o.consent !== 'granted') return
  s.events.push({ event_id: 'order-' + o.id, event_name: 'purchase', at: Date.now(), client_id: o.client, session_id: '', page: '', source: 'server',
    params: { transaction_id: o.id, value: o.total, currency: 'USD', tax: o.tax, shipping: o.shipping, ...(o.coupon ? { coupon: o.coupon } : {}) },
    items: o.lines.map(l => ({ item_id: l.sku, item_name: names.get(l.sku).name, item_brand: names.get(l.sku).brand, item_category: names.get(l.sku).category, price: l.price, quantity: l.qty })) })
}
