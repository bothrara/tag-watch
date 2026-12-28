import { spawn, type ChildProcess } from 'node:child_process'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit, type Browser } from 'playwright'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { check, type Finding } from './check'
import { journeys } from './journeys'
import type { Recording } from './visit'

const running = new Set<ChildProcess>()
process.on('exit', () => running.forEach(p => p.kill()))

/** Builds the shop in a folder and starts its server. */
export async function serve(dir: string): Promise<{ base: string; stop: () => void }> {
  await build({ root: join(dir, 'shop'), configFile: false, logLevel: 'error', plugins: [vue()], build: { outDir: '../dist', emptyOutDir: true, target: 'es2022' } })
  const p: ChildProcess = spawn(process.execPath, ['--import', 'tsx', join(dir, 'server/serve.ts'), join(dir, 'dist')], { stdio: ['ignore', 'pipe', 'inherit'] })
  const port = await new Promise<string>((ok, no) => { p.stdout!.on('data', d => { const m = /port (\d+)/.exec(String(d)); if (m) ok(m[1]) }); p.on('exit', () => no(new Error('server did not start'))) })
  running.add(p)
  return { base: `http://127.0.0.1:${port}`, stop: () => { p.kill(); running.delete(p) } }
}

export async function audit(browser: Browser, base: string): Promise<{ findings: (Finding & { journey: string })[]; recordings: Recording[] }> {
  const findings: (Finding & { journey: string })[] = [], recordings: Recording[] = []
  await Promise.all(Object.entries(journeys).map(async ([journey, run]) => {
    const ctx = await browser.newContext()
    try {
      const r = await run(ctx, base)
      recordings.push(r)
      findings.push(...check(r).map(f => ({ journey, ...f })))
    } catch (e: any) { findings.push({ journey, where: 'page', event: '*', what: 'the visit could not be finished: ' + e.message.split('\n')[0] }) } finally { await ctx.close() }
  }))
  return { findings, recordings }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await serve(resolve('.'))
  let bad = 0
  for (const kind of process.argv[2] ? [{ chromium, firefox, webkit }[process.argv[2] as 'chromium']!] : [chromium, firefox, webkit]) {
    const b = await kind.launch(), t = Date.now(), { findings, recordings } = await audit(b, s.base)
    console.log(`${kind.name()}: ${findings.length} findings, ${recordings.reduce((n, r) => n + r.facts.length, 0)} events that happened, ${recordings.reduce((n, r) => n + r.hits.length, 0)} hits, ${((Date.now() - t) / 1000).toFixed(1)} s`)
    findings.forEach(f => console.log(`  ${f.where.padEnd(6)} ${f.event}: ${f.what}   (${f.journey})`))
    bad += findings.length
    await b.close()
  }
  s.stop()
  process.exit(bad ? 1 : 0)
}
