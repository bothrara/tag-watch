import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { collect, paid, type Order, type Store } from './collect'

const root = process.argv[2], port = Number(process.argv[3] ?? 0)
const catalog: any[] = JSON.parse(readFileSync(join(import.meta.dirname ?? '.', '../shop/catalog.json'), 'utf8'))
const bySku = new Map(catalog.map(p => [p.sku, p]))
const s: Store = { events: [], rejected: [], ads: [], orders: [] }
const cents = (x: number) => Math.round(x * 100) / 100
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' }

function order(b: any): Order {
  const lines = b.lines.map((l: any) => ({ ...l, price: bySku.get(l.sku).price }))
  const subtotal = cents(lines.reduce((t: number, l: any) => t + l.price * l.qty, 0))
  const coupon = b.coupon === 'SAVE10' ? 'SAVE10' : '', discount = coupon ? cents(subtotal * .1) : 0
  const shipping = subtotal >= 75 ? 0 : 7.95, tax = cents((subtotal - discount) * .1025)
  return { id: 'W' + (50001 + s.orders.length), lines, subtotal, discount, shipping, tax, total: cents(subtotal - discount + shipping + tax), coupon, client: b.client, consent: b.consent, paid: false }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x'), p = url.pathname
  let body = ''
  for await (const c of req) body += c
  const json = (x: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(x))
  if (p === '/g/collect') { collect(s, url.search.slice(1)); return res.writeHead(204).end() }
  if (p === '/ads/conversion') { s.ads.push(Object.fromEntries(url.searchParams)); return res.writeHead(204).end() }
  if (p === '/api/order' && req.method === 'POST') { const o = order(JSON.parse(body)); s.orders.push(o); return json({ id: o.id }) }
  if (p.startsWith('/api/order/')) return json(s.orders.find(o => o.id === p.split('/')[3]) ?? null)
  if (p === '/_store') return json(s)
  if (p.startsWith('/pay/')) return res.writeHead(200, { 'content-type': TYPES['.html'] }).end(`<!doctype html><title>Payment</title><h1>Payment provider</h1><form method="post" action="/paid/${p.split('/')[2]}"><button>Pay now</button></form>`)
  if (p.startsWith('/paid/')) {
    const o = s.orders.find(o => o.id === p.split('/')[2])!
    if (!o.paid) paid(s, o, bySku)
    return res.writeHead(303, { location: '/thanks/' + o.id }).end()
  }
  const f = join(root, p)
  if (extname(p) && existsSync(f)) return res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(f))
  res.writeHead(200, { 'content-type': TYPES['.html'] }).end(readFileSync(join(root, 'index.html')))
})
server.listen(port, '127.0.0.1', () => console.log('port ' + (server.address() as any).port))
