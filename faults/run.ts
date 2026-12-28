/** Builds the shop once per fault, sends the visitors through it, and notes who sees the mistake.
 *  schema   what many teams have: every data layer event is checked against the plan, nothing else
 *  audit    the comparison of what happened, data layer, hit and stored event */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { schema } from '../audit/check'
import { audit, serve } from '../audit/run'

type Edit = { file: string; find: string; replace: string }
type Fault = Partial<Edit> & { id: string; kind: 'fault' | 'harmless'; note: string; edits?: Edit[] }
const set = process.argv[2] ?? 'own', only = process.argv[3], order = ['page', 'tag', 'server']
const all: Fault[] = JSON.parse(readFileSync(`faults/${set}.json`, 'utf8'))
const todo = all.filter(f => !only || f.id === only), browser = await chromium.launch(), results: any[] = []

async function one(f: Fault) {
  const dir = resolve('.work', f.id), edits = f.edits ?? [f as Edit]
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const d of ['shop', 'tags', 'server']) cpSync(d, join(dir, d), { recursive: true })
  for (const e of edits) {
    const p = join(dir, e.file), s = readFileSync(p, 'utf8')
    if (s.split(e.find).length !== 2) throw new Error(`${f.id}: text found ${s.split(e.find).length - 1} times in ${e.file}`)
    writeFileSync(p, s.replace(e.find, () => e.replace))
  }
  const s = await serve(dir)
  try {
    const { findings, recordings } = await audit(browser, s.base)
    const plain = recordings.flatMap(r => r.layer.filter(e => e.event !== 'consent_update').flatMap(({ event, event_id, href, t, ...p }) => schema(event, p).map(w => `${event}: ${w}`)))
    const where = order.find(w => findings.some(x => x.where === w)), made = { shop: 'page', tags: 'tag', server: 'server' }[edits[0].file.split('/')[0]]
    results.push({ id: f.id, kind: f.kind, made, audit: findings.length > 0, where: where ?? null, schema: plain.length > 0, note: f.note, says: [...new Set(findings.map(x => `${x.where} ${x.event}: ${x.what}`))].slice(0, 4) })
  } finally { s.stop(); rmSync(dir, { recursive: true, force: true }) }
}
const queue = [...todo]
await Promise.all(Array.from({ length: 5 }, async () => { for (let f; (f = queue.shift());) await one(f).catch(e => { results.push({ id: f!.id, kind: f!.kind, error: String(e.message).slice(0, 300) }) }) }))
await browser.close()
results.sort((a, b) => todo.findIndex(f => f.id === a.id) - todo.findIndex(f => f.id === b.id))
const ok = results.filter(r => !r.error), bad = ok.filter(r => r.kind === 'fault'), good = ok.filter(r => r.kind === 'harmless')
const sum = { set, faults: bad.length, audit_found: bad.filter(r => r.audit).length, right_place: bad.filter(r => r.where === r.made).length, schema_found: bad.filter(r => r.schema).length, harmless: good.length, audit_false_alarms: good.filter(r => r.audit).length, schema_false_alarms: good.filter(r => r.schema).length, not_run: results.length - ok.length }
if (!only) writeFileSync(`results/faults_${set}.json`, JSON.stringify({ summary: sum, results }, null, 1))
for (const r of results) if (only || r.error || (r.kind === 'fault') !== r.audit || (r.audit && r.where !== r.made)) console.log(JSON.stringify(r, null, 1))
console.log(sum)
