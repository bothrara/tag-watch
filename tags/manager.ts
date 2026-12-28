/** A small tag manager with the parts that matter here: a data layer, triggers, consent, and hits in the GA4 request format. */
export type Container = { measurement_id: string; tags: { name: string; to: 'analytics' | 'ads'; events: string[]; label?: string }[] }

const ITEM: Record<string, string> = { item_id: 'id', item_name: 'nm', item_brand: 'br', item_category: 'ca', price: 'pr', quantity: 'qt', index: 'lp', item_list_id: 'li' }

const EMAIL = /[^\s@/?&=]+(@|%40)[^\s@/?&=]+/gi

export function encode(id: string, client: string, session: string, page: string, e: Record<string, any>): string {
  const q = new URLSearchParams({ v: '2', tid: id, cid: client, sid: session, dl: page.replace(EMAIL, '[email]'), en: e.event })
  for (const [k, v] of Object.entries(e)) {
    if (k === 'event' || k === 'items' || v === undefined || v === '') continue
    if (k === 'currency') q.set('cu', v)
    else q.set((typeof v === 'number' ? 'epn.' : 'ep.') + k, String(v))
  }
  e.items?.forEach((it: any, i: number) => q.set('pr' + (i + 1), Object.entries(it).map(([k, v]) => ITEM[k] + String(v).replaceAll('~', '-')).join('~')))
  return q.toString()
}

export function start(c: Container, layer: any[]) {
  const client = JSON.parse(localStorage.getItem('client') ?? '"unknown"')
  const session = sessionStorage.getItem('session') ?? String(Date.now())
  sessionStorage.setItem('session', session)
  let consent: string | null = null
  const waiting: { e: any; page: string }[] = []

  function fire(e: any, page: string) {
    for (const t of c.tags) {
      if (!t.events.includes(e.event)) continue
      if (t.to === 'analytics') navigator.sendBeacon('/g/collect?' + encode(c.measurement_id, client, session, page, e))
      else navigator.sendBeacon('/ads/conversion?' + new URLSearchParams({ label: t.label!, value: String(e.value), currency: e.currency, oid: e.transaction_id }))
    }
  }
  function handle(e: any) {
    if (e.event === 'consent_update') {
      consent = e.analytics
      const old = waiting.splice(0)
      if (consent === 'granted') old.forEach(w => fire(w.e, w.page))
    } else if (consent === 'granted') fire(e, location.href)
    else if (consent === null) waiting.push({ e, page: location.href })
  }
  const push = layer.push.bind(layer)
  layer.push = (...x: any[]) => { const n = push(...x); x.forEach(handle); return n }
  layer.slice().forEach(handle)
}
