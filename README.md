# tag-watch

A web shop's reports are only as good as its tracking. A release moves one line, and from then on every order counts twice or Safari sends no more carts. Nobody sees an error. This project
checks tracking in two places: **before a release**, with visitors in a real browser, and **after it**, with SQL on the incoming events.

```
page  ──>  data layer  ──>  tag manager  ──>  hit (GA4 request format)  ──>  server  ──>  events table
 └── what really happened, read from what the visitor sees                     └── paid orders
```

The shop (Vue 3), the tag manager and the collection server are small and written for this project, so that everything can be broken on purpose. They follow Google Analytics 4: the same e-commerce
events, the same request format, consent, server-side orders. They are not Google Tag Manager itself.

## Before the release: the audit

Playwright sends seven visitors through the shop: one reloads the thank-you page, one accepts the banner late and uses a coupon, one declines, one has a blocker, one types an email address into the search box.
Each step writes down what happened **from what the page shows**. The audit then compares four records for every event: what happened, the data layer, the hit, the stored row. The first one that differs is the place to repair:

```
page   add_to_cart: value is 14.49, should be 43.47
tag    add_payment_info: in the data layer but never sent
server purchase: paid order is missing
```

What is right is written in one file, the [tracking plan](plan.yaml). A run takes 3 to 4 seconds per browser.

**Does it find mistakes?** I changed the code of the shop, tags and server, built it again for every mistake, and ran the audit. The [held-out set](faults/held-out.json) was written by a separate AI agent that saw the shop
and the plan but not the audit. The first run counts:

| | Mistakes found | Right place named | False alarms on harmless changes |
|---|---|---|---|
| My own 20 mistakes | 20 | 20 | 0 of 5 |
| **Held-out: 45 mistakes** | **43** | **41** | **0 of 15** |
| Held-out, only checking the data layer against the plan | 8 | | 0 of 15 |

The last row is what many teams do. It misses events that are missing, sent twice, sent too late, or well formed and wrong.

The two misses showed a gap in my visitors: nobody left at the checkout, and nobody ignored the banner. I added both visits, and now all 45 are found. That second number is not a fair test any more, so it is not in the table.

The audit also found a real mistake of mine on its first run: an email address typed into the search box went into the event and the page address.

## After the release: the monitor

Some breaks only show with real traffic, such as one browser version. [alerts.sql](monitor/alerts.sql) asks two questions every hour, for each event and browser:

* Did this browser fall behind the other browsers?
* Are there fewer events per paid order than usual? A tag can lose events, but it cannot lose orders.

Neither is fooled by a sale that brings many visitors who buy less. Tested on 400 simulated runs of five weeks, half with a broken tag that loses 20% to 100% of one event. The limit was chosen on other runs.

| | Breaks found in 3 days | In one browser | In all browsers | Typical delay | Runs with a false alarm |
|---|---|---|---|---|---|
| **Monitor** | **178 of 200** | 109 of 130 | 69 of 70 | 7 hours | 24 of 400 |
| Rule "30% below last week" | 96 of 200 | 33 of 130 | 63 of 70 | 15 hours | 15 of 400 |

It misses small losses in small browsers: 25% fewer purchases in Firefox are only a few orders a day.

## Run it

```bash
npm ci
npx playwright install chromium firefox webkit
npm test
npm run audit                  # all three browsers. "npm run audit chromium" for one
npm run faults held-out        # about a minute
npm run monitor
```

## Limits

* The shop is small. A real one has more pages, single sign-on, several tag vendors and pages that change every day, so the visitors would need care.
* The traffic for the monitor is simulated. Its delays depend on how much traffic there is.
* The SQL runs on DuckDB. The hourly table is what a query on the BigQuery export of GA4 would give, but I have not run it there.
* An AI agent wrote the held-out mistakes from the same shop code. Mistakes of a real team may be stranger.

Built with Claude Code.
