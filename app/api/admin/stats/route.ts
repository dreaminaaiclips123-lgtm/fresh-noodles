import { isAdmin } from "@/lib/analytics/auth";
import {
  LIVE_WINDOW_MS,
  addDays,
  cairoDay,
  hashToNumbers,
  keys,
  run,
  weekOf,
} from "@/lib/analytics/store";
import { telegramReady } from "@/lib/analytics/telegram";

/** The longest range the admin can pick: daily stats are kept 120 days. */
const MAX_RANGE_DAYS = 120;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Days from..to inclusive, oldest first. */
function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length <= MAX_RANGE_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Website stats. ?from=YYYY-MM-DD&to=YYYY-MM-DD picks any range (default: this
 * week so far): its totals, a row per day, and the most ordered dishes.
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Sign in again." }, { status: 401 });

  const now = Date.now();
  const today = cairoDay(now);
  const params = new URL(req.url).searchParams;
  let to = params.get("to") ?? today;
  let from = params.get("from") ?? weekOf(today);
  if (!DATE.test(to) || to > today) to = today;
  if (!DATE.test(from) || from > to) from = to;
  if (daysBetween(from, to).length > MAX_RANGE_DAYS) from = addDays(to, -(MAX_RANGE_DAYS - 1));
  const range = daysBetween(from, to);

  // Most ordered: per-day counts where they exist; days before those started
  // use their week's count when the whole week is inside the range.
  const weeks = [...new Set(range.map(weekOf))];

  const results = await run([
    ["ZCOUNT", keys.live, now - LIVE_WINDOW_MS, now],
    ["LRANGE", keys.recentOrders, 0, 19],
    ["GET", keys.telegramChat],
    ["PFCOUNT", ...range.map(keys.visits)],
    ["PFCOUNT", keys.visits(today)],
    ["HGETALL", keys.daily(today)],
    ...range.flatMap((d) => [["PFCOUNT", keys.visits(d)], ["HGETALL", keys.daily(d)], ["HGETALL", keys.dayItems(d)]]),
    ...weeks.map((w) => ["HGETALL", keys.weekItems(w)]),
  ]);

  const [live, recent, chat, rangeVisits, todayVisits, todayDaily] = results;
  const per = results.slice(6, 6 + range.length * 3);
  const weekHashes = results.slice(6 + range.length * 3);

  const rows = range.map((day, i) => {
    const daily = hashToNumbers(per[i * 3 + 1]);
    return {
      day,
      visits: Number(per[i * 3]) || 0,
      seconds: daily.seconds ?? 0,
      orders: daily.orders ?? 0,
      revenue: daily.revenue ?? 0,
      home: daily["views:/"] ?? 0,
      order: daily["views:/order"] ?? 0,
      items: hashToNumbers(per[i * 3 + 2]),
    };
  });

  const items: Record<string, number> = {};
  const add = (hash: Record<string, number>) => {
    for (const [name, qty] of Object.entries(hash)) items[name] = (items[name] ?? 0) + qty;
  };
  weeks.forEach((week, w) => {
    const weekDays = rows.filter((r) => weekOf(r.day) === week);
    const tracked = weekDays.some((r) => Object.keys(r.items).length > 0);
    const whole = weekDays.length === 7;
    if (tracked) weekDays.forEach((r) => add(r.items));
    else if (whole) add(hashToNumbers(weekHashes[w]));
  });

  const todayHash = hashToNumbers(todayDaily);
  return Response.json(
    {
      live: Number(live) || 0,
      today: {
        day: today,
        visits: Number(todayVisits) || 0,
        seconds: todayHash.seconds ?? 0,
        orders: todayHash.orders ?? 0,
        revenue: todayHash.revenue ?? 0,
      },
      range: {
        from,
        to,
        visits: Number(rangeVisits) || 0,
        seconds: rows.reduce((n, r) => n + r.seconds, 0),
        orders: rows.reduce((n, r) => n + r.orders, 0),
        revenue: rows.reduce((n, r) => n + r.revenue, 0),
      },
      // Newest first for the table.
      days: rows.map((r) => ({ day: r.day, visits: r.visits, seconds: r.seconds, orders: r.orders, revenue: r.revenue, home: r.home, order: r.order })).reverse(),
      items: Object.entries(items)
        .map(([name, qty]) => ({ name, qty }))
        .sort((a, b) => b.qty - a.qty),
      recent: (Array.isArray(recent) ? recent : []).map((r) => JSON.parse(String(r))),
      telegram: { tokenSet: telegramReady(), linked: Boolean(chat) },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
