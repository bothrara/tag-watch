/** A visitor in a real browser. Every step also writes down what really happened, read from what the page shows and never from the data layer. */
import type { BrowserContext, Page } from 'playwright'
import catalog from '../shop/catalog.json'

export type Fact = { event: string; path: string; params: Record<string, any> }
export type Pushed = { event: string; href: string; t: number; [k: string]: any }
export type Hit = { url: string; t: number }
export type Recording = { journey: string; facts: Fact[]; layer: Pushed[]; hits: Hit[]; store: any; consent: 'granted' | 'denied' | null; consentAt: number; blocked: boolean; typed: string[]; client: string }

const bySku = new Map(catalog.map(p => [p.sku, p]))
export const item = (sku: string, more = {}) => { const p = bySku.get(sku)!; return { item_id: sku, item_name: p.name, item_brand: p.brand, item_category: p.category, price: p.price, quantity: 1, ...more } }
const usd = (s: string | null) => Number((s ?? '').replace(/[$,]/g, ''))
const round = (x: number) => Math.round(x * 100) / 100

/** Runs in the page before anything else. Local storage keeps the record when the page goes away. */
function record() {
  const layer: any[] = []
  layer.push = function (...x: any[]) {
    const old = JSON.parse(localStorage.getItem('_record') ?? '[]')
    for (const e of x) old.push({ ...e, href: location.href, t: Date.now() })
    localStorage.setItem('_record', JSON.stringify(old))
    return Array.prototype.push.apply(this, x)
  }
  ;(window as any).dataLayer = layer
}

export class Visit {
  facts: Fact[] = []
  hits: Hit[] = []
  typed: string[] = []
  consent: Recording['consent'] = null
  consentAt = Infinity
  basket: { sku: string; qty: number }[] = []
  constructor(public page: Page, public base: string, public blocked = false) {}

  static async start(ctx: BrowserContext, base: string, o: { variant: string; consent?: 'granted'; blocked?: boolean }) {
    await ctx.addInitScript(record)
    await ctx.addInitScript(([v, c]) => { if (!localStorage.getItem('variant')) { localStorage.setItem('variant', JSON.stringify(v)); if (c) localStorage.setItem('consent', JSON.stringify(c)) } }, [o.variant, o.consent ?? ''] as const)
    const page = await ctx.newPage(), v = new Visit(page, base, o.blocked)
    page.setDefaultTimeout(4000)
    page.setDefaultNavigationTimeout(ctx.browser()!.browserType().name() === 'firefox' ? 30000 : 6000)
    if (o.consent) { v.consent = o.consent; v.consentAt = 0 }
    if (o.blocked) await ctx.route(/\/(g\/collect|ads\/)/, r => r.abort())
    ctx.on('request', r => { if (/\/(g\/collect|ads\/conversion)/.test(r.url())) v.hits.push({ url: r.url(), t: Date.now() }) })
    return v
  }
  fact(event: string, params: Fact['params'] = {}) { this.facts.push({ event, path: new URL(this.page.url()).pathname, params }) }
  settle = (ms = 60) => this.page.waitForTimeout(ms)
  text = (id: string) => this.page.locator(`[data-test="${id}"]`).first().textContent()
  items = () => this.basket.map(l => item(l.sku, { quantity: l.qty }))

  async open(path: string) { await this.page.goto(this.base + path); await this.settle(150); await this.arrived() }
  /** Notes what the page that is now visible should have reported. */
  async arrived() {
    await this.settle()
    const p = this.page, path = new URL(p.url()).pathname, [, a, b] = path.split('/')
    const type = ({ '': 'home', c: 'category', search: 'search', p: 'product', cart: 'cart', checkout: 'checkout', thanks: 'thanks' } as any)[a]
    this.fact('page_view', { page_path: path, page_type: type })
    if (['home', 'category', 'search'].includes(type)) {
      const skus = await p.locator('[data-test="card"]').evaluateAll(x => x.map(e => (e as HTMLElement).dataset.sku!))
      const q = new URL(p.url()).searchParams.get('q') ?? ''
      if (type === 'search') this.fact('search', { search_term: this.typed.includes(q) ? '[email]' : q, results: skus.length })
      if (skus.length) this.fact('view_item_list', { item_list_id: this.list(), items: skus.map((s, index) => item(s, { index, item_list_id: this.list() })) })
    } else if (type === 'product') {
      this.fact('view_item', { currency: 'USD', value: usd(await this.text('price')), items: [item(b)] })
      this.fact('experiment_view', { experiment_id: 'delivery_badge', variant_id: await p.locator('[data-test="badge"]').count() ? 'fast_badge' : 'control' })
    } else if (type === 'cart' && this.basket.length) this.fact('view_cart', { currency: 'USD', value: usd(await this.text('subtotal')), items: this.items() })
    else if (type === 'checkout') this.fact('begin_checkout', { currency: 'USD', value: usd(await this.text('subtotal')), items: this.items() })
  }
  list() { const [, a, b] = new URL(this.page.url()).pathname.split('/'); return a === 'c' ? 'category_' + b : a === 'search' ? 'search' : 'home_popular' }
  async choose(x: 'granted' | 'denied') {
    this.consent = x
    this.consentAt = Date.now()
    await this.page.getByRole('button', { name: x === 'granted' ? 'Accept' : 'Decline' }).click()
    await this.settle()
  }
  async menu(name: string) { await this.page.getByRole('link', { name, exact: true }).click(); await this.arrived() }
  async select(sku: string) {
    const card = this.page.locator(`[data-sku="${sku}"]`), index = await card.evaluate(e => [...e.parentElement!.children].indexOf(e))
    this.fact('select_item', { item_list_id: this.list(), items: [item(sku, { index, item_list_id: this.list() })] })
    await card.getByRole('link').click()
    await this.arrived()
  }
  async add(qty: number) {
    const sku = new URL(this.page.url()).pathname.split('/')[2]
    await this.page.getByLabel('Quantity').fill(String(qty))
    this.fact('add_to_cart', { currency: 'USD', value: round(usd(await this.text('price')) * qty), items: [item(sku, { quantity: qty })] })
    await this.page.getByRole('button', { name: 'Add to cart' }).click()
    const l = this.basket.find(l => l.sku === sku)
    l ? l.qty += qty : this.basket.push({ sku, qty })
    await this.settle()
  }
  async cart() { await this.page.locator('a[data-test="cart"]').click(); await this.arrived() }
  async remove(sku: string) {
    const l = this.basket.find(l => l.sku === sku)!
    this.fact('remove_from_cart', { currency: 'USD', value: round(bySku.get(sku)!.price * l.qty), items: [item(sku, { quantity: l.qty })] })
    await this.page.locator(`tr[data-sku="${sku}"]`).getByRole('button').click()
    this.basket = this.basket.filter(x => x !== l)
    await this.settle()
  }
  async search(q: string) { this.typed.push(...(q.includes('@') ? [q] : [])); await this.page.getByLabel('Search').fill(q); await this.page.getByRole('button', { name: 'Search' }).click(); await this.arrived() }
  async login(mail: string) { this.typed.push(mail); await this.page.getByLabel('Email').fill(mail); this.fact('login', { method: 'email' }); await this.page.getByRole('button', { name: 'Log in' }).click(); await this.settle() }
  async back() { await this.page.goBack(); await this.arrived() }
  async checkout() { await this.page.getByRole('button', { name: 'Check out' }).click(); await this.arrived() }
  async pay(o: { coupon?: string; type?: 'card' | 'invoice' } = {}) {
    const p = this.page
    await this.checkout()
    if (o.coupon) await p.getByLabel('Coupon').fill(o.coupon)
    if (o.type) await p.getByLabel(o.type, { exact: false }).last().check()
    this.fact('add_payment_info', { currency: 'USD', value: usd(await this.text('subtotal')), payment_type: o.type ?? 'card', items: this.items() })
    await p.getByRole('button', { name: 'Continue' }).click()
    await p.waitForURL('**/pay/**')
    await p.getByRole('button', { name: 'Pay now' }).click()
    await p.waitForURL('**/thanks/**')
    await this.settle(150)
    await this.arrived()
    const n = async (id: string) => usd(await this.text(id))
    this.fact('purchase', { transaction_id: await this.text('id'), currency: 'USD', value: await n('total'), tax: await n('tax'), shipping: await n('shipping'), coupon: o.coupon ?? '', items: this.items() })
    this.basket = []
  }
  async done(journey: string): Promise<Recording> {
    await this.settle(150)
    const layer = await this.page.evaluate(() => JSON.parse(localStorage.getItem('_record') ?? '[]')), client = await this.page.evaluate(() => JSON.parse(localStorage.getItem('client')!))
    const store = await (await this.page.request.get(this.base + '/_store')).json()
    for (const k of ['events', 'orders']) store[k] = store[k].filter((e: any) => (e.client_id ?? e.client) === client)
    return { journey, facts: this.facts, layer, hits: this.hits, store, consent: this.consent, consentAt: this.consentAt, blocked: this.blocked, typed: this.typed, client }
  }
}
