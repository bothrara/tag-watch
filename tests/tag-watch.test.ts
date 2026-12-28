import { describe, expect, it } from 'vitest'
import { check, differ, read, schema } from '../audit/check'
import { item, type Recording } from '../audit/visit'
import { clean, collect, decode, paid, type Store } from '../server/collect'
import { encode } from '../tags/manager'

const page = 'http://shop.test/p/WB1009', view = { event: 'view_item', event_id: 'a1', currency: 'USD', value: 19.99, items: [item('WB1009')] }
const hit = (e: any = view, client = 'c1') => encode('G-WORKBENCH1', client, 's1', page, e)
const empty = (): Store => ({ events: [], rejected: [], ads: [], orders: [] })
function visit(change: (r: Recording) => void = () => {}): Recording {
  const store = empty()
  collect(store, hit())
  const { event, event_id, ...params } = view
  const r: Recording = { journey: 't', client: 'c1', consent: 'granted', consentAt: 0, blocked: false, typed: [], facts: [{ event, path: '/p/WB1009', params }], layer: [{ event: 'consent_update', analytics: 'granted', href: page, t: 1 }, { ...view, href: page, t: 2 }], hits: [{ url: 'http://shop.test/g/collect?' + hit(), t: 3 }], store }
  r.layer = structuredClone(r.layer)
  change(r)
  return r
}

describe('plan', () => {
  it('accepts a right event', () => { const { event, event_id, ...p } = view; expect(schema(event, p)).toEqual([]) })
  it('names missing, wrong and unknown parameters', () => {
    expect(schema('view_item', { value: '19.99', items: [item('WB1009')], colour: 'red' })).toEqual(['currency is missing', 'value is not number: "19.99"', 'colour is not in the plan'])
  })
  it('compares the value with the items', () => expect(schema('add_to_cart', { currency: 'USD', value: 19.99, items: [item('WB1009', { quantity: 3 })] })[0]).toContain('not the sum'))
})

describe('hits', () => {
  it('come back unchanged through both readers', () => {
    const { event, event_id, ...p } = view
    expect(differ(p, read({ url: 'http://x/?' + hit(), t: 0 }).params)).toEqual([])
    const row = decode(new URLSearchParams(hit()))
    expect(differ(p, { ...row.params, items: row.items })).toEqual([])
  })
  it('keep a comma and lose an email address', () => {
    expect(decode(new URLSearchParams(hit({ ...view, items: [item('WB1004')] }))).items[0].item_name).toBe('Drill bit set, 29 pieces')
    expect(clean('/search?q=dana%40example.com')).toBe('/search?q=[email]')
  })
})

describe('server', () => {
  it('stores an event once', () => { const s = empty(); collect(s, hit()); collect(s, hit()); expect([s.events.length, s.rejected[0].why]).toEqual([1, 'sent twice']) })
  it('counts an order once, whoever reports it first', () => {
    const s = empty(), o = { id: 'W50001', lines: [{ sku: 'WB1009', qty: 1, price: 19.99 }], subtotal: 19.99, discount: 0, shipping: 7.95, tax: 2.05, total: 29.99, coupon: '', client: 'c1', consent: 'granted', paid: false }
    paid(s, o, new Map([['WB1009', { name: 'a', brand: 'b', category: 'gloves' }]]))
    expect(s.events[0].source).toBe('server')
    for (const id of ['x', 'y']) collect(s, hit({ event: 'purchase', event_id: id, transaction_id: 'W50001', value: 29.99, currency: 'USD' }))
    expect(s.events.map(e => e.source)).toEqual(['browser'])
  })
  it('does not count an order without consent', () => { const s = empty(); paid(s, { lines: [], consent: null } as any, new Map()); expect(s.events).toEqual([]) })
})

describe('audit', () => {
  it('is quiet when all four agree', () => expect(check(visit())).toEqual([]))
  it('blames the page', () => expect(check(visit(r => { r.layer[1].value = 1999 }))[0]).toMatchObject({ where: 'page', event: 'view_item' }))
  it('blames the tag for a lost hit', () => expect(check(visit(r => { r.hits = [] })).map(f => f.where + ' ' + f.what)).toEqual(['tag in the data layer but never sent']))
  it('blames the server for a lost event', () => expect(check(visit(r => { r.store.events = [] })).map(f => f.where)).toEqual(['server']))
  it('sees a hit without consent', () => expect(check(visit(r => { r.consent = null; r.layer.shift(); r.store.events = [] }))[0]).toMatchObject({ where: 'tag', what: '1 hits without consent' }))
})
