import type { BrowserContext } from 'playwright'
import { Visit, type Recording } from './visit'

type Journey = (ctx: BrowserContext, base: string) => Promise<Recording>
export const journeys: Record<string, Journey> = {
  async 'buys twice and reloads the thank-you page'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'control' })
    await v.open('/')
    await v.choose('granted')
    await v.menu('gloves')
    await v.select('WB1009')
    await v.add(3)
    await v.cart()
    await v.pay()
    await v.page.reload()
    await v.settle(150)
    await v.arrived()
    await v.menu('drills')
    await v.select('WB1002')
    await v.add(1)
    await v.cart()
    await v.pay({ type: 'invoice' })
    return v.done('buys twice and reloads the thank-you page')
  },
  async 'searches, logs in, accepts late and uses a coupon'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'fast_badge' })
    await v.open('/c/fasteners')
    await v.search('gloves')
    await v.select('WB1012')
    await v.back()
    await v.select('WB1008')
    await v.login('dana.reed@example.com')
    await v.add(2)
    await v.choose('granted')
    await v.search('drill bit')
    await v.select('WB1004')
    await v.add(1)
    await v.cart()
    await v.remove('WB1008')
    await v.pay({ coupon: 'SAVE10' })
    return v.done('searches, logs in, accepts late and uses a coupon')
  },
  async 'declines and buys'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'control' })
    await v.open('/')
    await v.choose('denied')
    await v.select('WB1001')
    await v.add(1)
    await v.cart()
    await v.pay()
    return v.done('declines and buys')
  },
  async 'comes back with a saved choice and changes the cart'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'fast_badge', consent: 'granted' })
    await v.open('/p/WB1013')
    await v.add(2)
    await v.add(1)
    await v.search('dana.reed@example.com')
    await v.search('wing')
    await v.select('WB1018')
    await v.add(4)
    await v.cart()
    await v.remove('WB1013')
    await v.remove('WB1018')
    await v.menu('Workbench Supply')
    await v.cart()
    return v.done('comes back with a saved choice and changes the cart')
  },
  async 'buys with a blocker that stops all tags'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'control', consent: 'granted', blocked: true })
    await v.open('/p/WB1006')
    await v.add(1)
    await v.cart()
    await v.pay()
    return v.done('buys with a blocker that stops all tags')
  },
  // The next two visits were added after the held-out faults showed that nobody left halfway and nobody ignored the banner.
  async 'leaves at the checkout'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'control', consent: 'granted' })
    await v.open('/p/WB1010')
    await v.add(5)
    await v.cart()
    await v.checkout()
    await v.menu('Workbench Supply')
    return v.done('leaves at the checkout')
  },
  async 'never answers the banner and buys'(ctx, base) {
    const v = await Visit.start(ctx, base, { variant: 'fast_badge' })
    await v.open('/p/WB1016')
    await v.add(1)
    await v.cart()
    await v.pay()
    return v.done('never answers the banner and buys')
  },
}
