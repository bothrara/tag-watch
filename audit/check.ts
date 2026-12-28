/** Compares four things for every event: what happened, what the page put in the data layer, what the tag sent, and what the server stored. The first place that differs is the place to repair. */
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import type { Fact, Hit, Recording } from './visit'

export type Finding = { where: 'page' | 'tag' | 'server'; event: string; what: string }
type Rule = { type: string; is?: any[]; like?: string }
export const plan: { item: Record<string, Rule>; events: Record<string, Record<string, Rule>> } = parse(readFileSync(new URL('../plan.yaml', import.meta.url), 'utf8'))

const EXTRA = new Set(['event', 'event_id', 'href', 't'])
const PRIVATE = /[^\s@/?&=]+(@|%40)[^\s@/?&=]+\.[a-z]{2,}|\+?\d[\d ()-]{8,}\d(?![\d.])/i
const near = (a: any, b: any) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < .005 : a === b
const show = (x: any) => JSON.stringify(x)?.slice(0, 60) ?? 'nothing'

/** Do these parameters follow the plan? Needs nothing but the event itself. */
export function schema(name: string, params: Record<string, any>): string[] {
  const rules = plan.events[name]
  if (!rules) return ['is not in the plan']
  const out: string[] = []
  const look = (rules: Record<string, any>, x: Record<string, any>, at: string) => {
    for (const [key, r] of Object.entries(rules)) {
      if (key === 'when') continue
      const k = key.replace('?', ''), v = x[k]
      if (v === undefined || v === null || v === '') { if (!key.endsWith('?')) out.push(`${at}${k} is missing`); continue }
      const type = r.type === 'items' ? Array.isArray(v) && v.length > 0 : r.type === 'integer' ? Number.isInteger(v) : typeof v === r.type && !Number.isNaN(v)
      if (!type) out.push(`${at}${k} is not ${r.type}: ${show(v)}`)
      else if (r.is && !r.is.includes(v)) out.push(`${at}${k} has a value outside the plan: ${show(v)}`)
      else if (r.like && !new RegExp(r.like).test(v)) out.push(`${at}${k} has the wrong form: ${show(v)}`)
      else if (r.type === 'items') v.forEach((i: any) => look(plan.item, i, 'item '))
    }
    for (const k of Object.keys(x)) if (!(k in rules) && !(k + '?' in rules)) out.push(`${at}${k} is not in the plan`)
  }
  look(rules, params, '')
  if (typeof params.value === 'number' && name !== 'purchase' && Array.isArray(params.items)) {
    const sum = params.items.reduce((s: number, i: any) => s + i.price * i.quantity, 0)
    if (!near(sum, params.value)) out.push(`value ${params.value} is not the sum of the items ${sum.toFixed(2)}`)
  }
  return [...new Set(out)]
}

/** Which fields differ? Empty and missing count as the same. */
export function differ(want: Record<string, any>, got: Record<string, any>): string[] {
  const out: string[] = []
  for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
    const a = want[k] ?? '', b = got[k] ?? ''
    if (Array.isArray(a) || Array.isArray(b)) {
      if ((a.length ?? 0) !== (b.length ?? 0)) out.push(`${k}: ${b.length ?? 0} instead of ${a.length ?? 0}`)
      else a.forEach((x: any, i: number) => out.push(...differ(x, b[i]).map(d => 'item ' + d)))
    } else if (!near(a, b)) out.push(`${k} is ${show(b)}, should be ${show(a)}`)
  }
  return [...new Set(out)]
}
const params = (e: Record<string, any>) => Object.fromEntries(Object.entries(e).filter(([k]) => !EXTRA.has(k)))

const ITEM: Record<string, string> = { id: 'item_id', nm: 'item_name', br: 'item_brand', ca: 'item_category', pr: 'price', qt: 'quantity', lp: 'index', li: 'item_list_id' }
/** Reads a hit in the GA4 request format, on purpose without the code of the server. */
export function read(h: Hit) {
  const q = new URL(h.url).searchParams, p: Record<string, any> = {}, items: any[] = []
  for (const [k, v] of q) {
    if (k.startsWith('ep.')) p[k.slice(3)] = v
    else if (k.startsWith('epn.')) p[k.slice(4)] = Number(v)
    else if (k === 'cu') p.currency = v
    else if (/^pr\d+$/.test(k)) items.push(Object.fromEntries(v.split('~').map(x => { const n = ITEM[x.slice(0, 2)] ?? x.slice(0, 2); return [n, ['price', 'quantity', 'index'].includes(n) ? Number(x.slice(2)) : x.slice(2)] })))
  }
  if (items.length) p.items = items
  const { event_id, ...rest } = p
  return { event: q.get('en')!, id: event_id as string, params: rest, page: q.get('dl'), client: q.get('cid'), session: q.get('sid'), property: q.get('tid'), t: h.t }
}

function group<T>(xs: T[], key: (x: T) => string) { const m = new Map<string, T[]>(); xs.forEach(x => m.set(key(x), [...(m.get(key(x)) ?? []), x])); return m }

export function check(r: Recording, property = 'G-WORKBENCH1'): Finding[] {
  const out: Finding[] = [], say = (where: Finding['where'], event: string, what: string) => out.push({ where, event, what })
  const layer = r.layer.filter(e => e.event !== 'consent_update')

  // 1. What happened against what the page says.
  const want = group(r.facts, f => f.event), got = group(layer, e => e.event)
  for (const name of new Set([...want.keys(), ...got.keys()])) {
    const a = want.get(name) ?? [], b = got.get(name) ?? []
    if (a.length !== b.length) say('page', name, b.length < a.length ? `sent ${b.length} times, happened ${a.length} times` : `sent ${b.length} times although it happened ${a.length} times`)
    else a.forEach((f: Fact, i) => {
      const path = new URL(b[i].href).pathname
      if (path !== f.path) say('page', name, `sent on ${path}, belongs to ${f.path}`)
      differ(f.params, params(b[i])).forEach(d => say('page', name, d))
    })
    b.forEach(e => schema(name, params(e)).forEach(d => say('page', name, d)))
  }
  const ids = layer.map(e => e.event_id)
  if (ids.some(x => !x)) say('page', '*', 'event without event_id')
  if (new Set(ids).size < ids.length) say('page', '*', 'event_id used twice')
  for (const e of layer) if (PRIVATE.test(JSON.stringify(params(e)).replace(/"(transaction_id|item_id)":"[^"]*"/g, ''))) say('page', e.event, 'carries private data')
  const said = r.layer.filter(e => e.event === 'consent_update').at(-1)?.analytics ?? null
  if (said !== r.consent) say('page', 'consent_update', `says ${said}, the visitor chose ${r.consent}`)

  // 2. What the page says against what the tags sent.
  const hits = r.hits.filter(h => h.url.includes('/g/collect')).map(read), ads = r.hits.filter(h => h.url.includes('/ads/')).map(h => new URL(h.url).searchParams)
  if (r.consent !== 'granted') { if (r.hits.length) say('tag', '*', `${r.hits.length} hits without consent`) }
  else {
    if (r.hits.some(h => h.t < r.consentAt)) say('tag', '*', 'hits before the visitor accepted')
    const byId = group(hits, h => h.id)
    for (const e of layer) {
      const h = byId.get(e.event_id) ?? []
      if (h.length !== 1) { say('tag', e.event, h.length ? `sent ${h.length} times` : 'in the data layer but never sent'); if (!h.length) continue }
      if (h[0].event !== e.event) say('tag', e.event, `sent as ${h[0].event}`)
      differ(params(e), h[0].params).forEach(d => say('tag', e.event, d))
      const href = r.typed.reduce((u, m) => u.replaceAll(encodeURIComponent(m), '[email]'), e.href)
      if (h[0].page !== href) say('tag', e.event, `page is ${h[0].page}, should be ${href}`)
    }
    for (const h of hits) if (!ids.includes(h.id)) say('tag', h.event, 'sent but not in the data layer')
    for (const h of hits) if (PRIVATE.test(decodeURIComponent(h.page ?? ''))) say('tag', h.event, 'page address carries private data')
    if (hits.some(h => h.client !== r.client)) say('tag', '*', 'wrong client id')
    if (new Set(hits.map(h => h.session)).size > 1) say('tag', '*', 'session id changes during the visit')
    if (hits.some(h => h.property !== property)) say('tag', '*', 'wrong measurement id')
    const bought = layer.filter(e => e.event === 'purchase')
    if (ads.length !== bought.length) say('tag', 'purchase', `ads got ${ads.length} conversions for ${bought.length} orders`)
    else bought.forEach((e, i) => differ({ value: e.value, currency: e.currency, oid: e.transaction_id }, { value: Number(ads[i].get('value')), currency: ads[i].get('currency'), oid: ads[i].get('oid') }).forEach(d => say('tag', 'purchase', 'ads ' + d)))
  }

  // 3. What was sent against what was stored.
  const rows: any[] = r.store.events, paid = r.store.orders.filter((o: any) => o.paid)
  if (r.consent !== 'granted') { if (rows.length) say('server', '*', `${rows.length} events stored without consent`) }
  else {
    if (!r.blocked) for (const h of hits) {
      const x = rows.filter(e => e.event_id === h.id)
      if (x.length !== 1) { say('server', h.event, x.length ? `stored ${x.length} times` : 'arrived but was not stored'); if (!x.length) continue }
      const { items, ...rest } = h.params
      differ({ ...rest, items: items ?? [] }, { ...x[0].params, items: x[0].items }).forEach(d => say('server', h.event, d))
      if (x[0].event_name !== h.event) say('server', h.event, `stored as ${x[0].event_name}`)
      if (x[0].session_id !== h.session) say('server', h.event, 'lost the session')
    }
    if (rows.some(e => PRIVATE.test(decodeURIComponent(e.page)) || r.typed.some(m => JSON.stringify(e.params).includes(m)))) say('server', '*', 'stored private data')
    for (const o of paid) {
      const x = rows.filter(e => e.event_name === 'purchase' && e.params.transaction_id === o.id)
      if (x.length !== 1) say('server', 'purchase', x.length ? 'order counted more than once' : 'paid order is missing')
      else differ({ value: o.total, tax: o.tax, shipping: o.shipping, coupon: o.coupon, n: o.lines.length }, { value: x[0].params.value, tax: x[0].params.tax, shipping: x[0].params.shipping, coupon: x[0].params.coupon, n: x[0].items.length }).forEach(d => say('server', 'purchase', 'order ' + d))
    }
  }
  const seen = new Set<string>()
  return out.filter(f => { const k = f.where + f.event + f.what; return !seen.has(k) && seen.add(k) })
}
