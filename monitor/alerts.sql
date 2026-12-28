-- Input: hours(run, hour, browser, view_item, add_to_cart, begin_checkout, purchase, orders). Events are what browsers sent, orders are paid orders from the server.
-- An hour is judged by its last 12 hours against the 28 days before them. Two questions, because each one alone can be fooled:
--   others  did this browser fall behind the other browsers? (a sale changes all browsers, a broken release often only one)
--   orders  are there fewer events per paid order than usual? (a tag can lose events, it cannot lose orders)
create or replace macro score(now_a, now_b, old_a, old_b, extra) as            -- log ratio of rates, in standard errors. "extra" is the usual spread beyond chance
  (ln((now_a + .5) / (now_b + .5)) - ln((old_a + .5) / (old_b + .5))) / sqrt(1 / (now_a + .5) + 1 / (now_b + .5) + 1 / (old_a + .5) + 1 / (old_b + .5) + extra * extra);

create or replace table alerts as
with long as (
  unpivot (select run, hour, browser, orders, view_item, add_to_cart, begin_checkout, purchase from hours) on view_item, add_to_cart, begin_checkout, purchase into name event value n
), every as (                                                                  -- one more row per hour for all browsers together
  select * from long union all select run, hour, 'all', sum(orders), event, sum(n) from long group by run, hour, event
), sums as (
  select run, hour, browser, event,
    sum(n) over recent as n1, sum(orders) over recent as o1, sum(n) over before as n0, sum(orders) over before as o0
  from every
  window recent as (partition by run, browser, event order by hour rows between 11 preceding and current row),
         before as (partition by run, browser, event order by hour rows between 683 preceding and 12 preceding)
), judged as (
  select s.*, score(s.n1, s.o1, s.n0, s.o0, .03) as vs_orders,
    case when s.browser <> 'all' then score(s.n1, a.n1 - s.n1, s.n0, a.n0 - s.n0, .03) end as vs_others
  from sums s join sums a on a.run = s.run and a.hour = s.hour and a.event = s.event and a.browser = 'all'
)
select run, hour, browser, event, round(vs_orders, 1) as vs_orders, round(vs_others, 1) as vs_others from judged
where hour >= 672 and (vs_orders < -getvariable('strict') or vs_others < -getvariable('strict'));

-- What many teams use: an event total of the last 24 hours that is 30% below the same hours a week ago.
create or replace table simple as
with t as (select run, hour, sum(view_item) view_item, sum(add_to_cart) add_to_cart, sum(begin_checkout) begin_checkout, sum(purchase) purchase from hours group by all),
l as (unpivot t on view_item, add_to_cart, begin_checkout, purchase into name event value n),
d as (select run, hour, event, sum(n) over (partition by run, event order by hour rows between 23 preceding and current row) as n from l)
select a.run, a.hour, a.event from d a join d b on b.run = a.run and b.event = a.event and b.hour = a.hour - 168 where a.hour >= 672 and a.n < getvariable('drop') * b.n;
