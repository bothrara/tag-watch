/** Five weeks of simulated shop traffic by hour. In half of the runs a release in the last week breaks one tag, often only in one browser. How soon does the monitor see it? */
import { DuckDBInstance } from '@duckdb/node-api'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const EVENTS = ['view_item', 'add_to_cart', 'begin_checkout', 'purchase'], BROWSERS = { chrome: .6, safari: .26, edge: .09, firefox: .05 }
export function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
const poisson = (r: () => number, m: number) => { if (m > 50) return Math.max(0, Math.round(m + Math.sqrt(m) * normal(r))); let k = 0, p = Math.exp(-m), s = p; const u = r(); while (u > s && k < 400) { p *= m / ++k; s += p } return k }

type Break = { run: number; hour: number; event: string; browser: string; lost: number }
function simulate(seed: number, runs: number) {
  const r = random(seed), rows: string[] = [], breaks: Break[] = []
  for (let run = 0; run < runs; run++) {
    const b: Break | null = run % 2 ? { run, hour: 672 + Math.floor(r() * 96), event: EVENTS[Math.floor(r() * 4)], browser: r() < .35 ? 'all' : Object.keys(BROWSERS)[Math.floor(r() * 4)], lost: .2 + .8 * r() } : null
    if (b) breaks.push(b)
    const sale = r() < .4 ? 24 * Math.floor(28 + r() * 6) : -1      // in some runs a sale brings many visitors who buy less often
    const mix = Object.fromEntries(Object.keys(BROWSERS).map(k => [k, Math.exp(.1 * normal(r))]))
    let day = [0, 0, 0, 0]
    for (let hour = 0; hour < 840; hour++) {
      const h = hour % 24, weekday = Math.floor(hour / 24) % 7
      if (!h) day = day.map(() => Math.exp(.05 * normal(r)))
      const selling = sale >= 0 && hour >= sale && hour < sale + 48
      const visits = 4000 * day[0] * (weekday > 4 ? .35 : 1) * (.15 + 1.1 * Math.exp(-(((h - 13) / 4.5) ** 2))) * (selling ? 1.7 : 1)
      for (const [name, share] of Object.entries(BROWSERS)) {
        const v = visits * share * mix[name], view = 1.4 * v, add = view * .11 * day[1] * (selling ? .6 : 1), out = add * .45 * day[2], buy = out * .62 * day[3]
        const blocked = name === 'firefox' ? .2 : .07, orders = poisson(r, buy)
        const sent = [view, add, out].map(m => poisson(r, m * (1 - blocked)))
        let bought = 0
        for (let i = 0; i < orders; i++) bought += +(r() > blocked)
        const n = [...sent, bought]
        if (b && hour >= b.hour && (b.browser === 'all' || b.browser === name)) { const i = EVENTS.indexOf(b.event); n[i] = poisson(r, n[i] * (1 - b.lost)) }
        rows.push([run, hour, name, ...n, orders].join())
      }
    }
  }
  return { rows, breaks }
}

async function score(seed: number, runs: number, strict: number, drop: number) {
  const { rows, breaks } = simulate(seed, runs)
  mkdirSync('.work', { recursive: true })
  writeFileSync('.work/hours.csv', 'run,hour,browser,view_item,add_to_cart,begin_checkout,purchase,orders\n' + rows.join('\n'))
  const db = await (await DuckDBInstance.create()).connect()
  await db.run(`create table hours as from '.work/hours.csv'`)
  await db.run(`set variable strict = ${strict}`)
  await db.run(`set variable drop = ${drop}`)
  for (const q of readFileSync('monitor/alerts.sql', 'utf8').split(/;\s*(?:--.*)?\n/).filter(x => x.replace(/--.*/g, '').trim())) await db.run(q)
  const alerts = (await db.runAndReadAll('select run, hour, browser, event from alerts')).getRows() as any[], simple = (await db.runAndReadAll('select run, hour, event from simple')).getRows() as any[]
  const judge = (all: any[][], ev: number) => {
    const wait: number[] = [], groups = { 'one browser': [0, 0], 'all browsers': [0, 0] }, false_runs = new Set<number>()
    const start = new Map(breaks.map(b => [b.run, b]))
    for (const a of all) { const b = start.get(Number(a[0])); if (!b || Number(a[1]) < b.hour) false_runs.add(Number(a[0])) }
    for (const b of breaks) {
      const hit = all.filter(a => Number(a[0]) === b.run && a[ev] === b.event && Number(a[1]) >= b.hour && Number(a[1]) < b.hour + 72).map(a => Number(a[1]) - b.hour + 1)
      const g = groups[b.browser === 'all' ? 'all browsers' : 'one browser']
      g[1]++
      if (hit.length) { g[0]++; wait.push(Math.min(...hit)) }
    }
    wait.sort((x, y) => x - y)
    return { found: `${wait.length} of ${breaks.length}`, by_scope: Object.fromEntries(Object.entries(groups).map(([k, [a, n]]) => [k, `${a} of ${n}`])), median_hours: wait[wait.length >> 1], runs_with_false_alarm: `${false_runs.size} of ${runs}` }
  }
  return { monitor: judge(alerts, 3), simple_rule: judge(simple, 2) }
}

const [mode] = process.argv.slice(2)
if (mode === 'tune') for (const strict of [4, 4.5, 5, 5.5, 6]) console.log(strict, JSON.stringify(await score(1, 200, strict, .7)))
else {
  const o = await score(20261228, 400, 6, .7)   // the 6 was chosen on other runs, see "tune"
  writeFileSync('results/monitor.json', JSON.stringify(o, null, 1))
  console.log(JSON.stringify(o, null, 1))
}
