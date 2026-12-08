// Restaurant (POS) sales pushed by the branch PC. Only sales data arrives here:
// the POS never sends customer names, phones or addresses. Stored by id, so a
// batch sent twice changes nothing.
import { addDays, cairoDay, run } from "./store";

const KEEP_SECONDS = 400 * 86_400;
const SHIFTS_KEPT = 60;

export const posKeys = {
  order: (id: string) => `fn:pos:o:${id}`,
  day: (day: string) => `fn:pos:day:${day}`,
  agg: (day: string) => `fn:pos:agg:${day}`,
  shift: (id: string) => `fn:pos:s:${id}`,
  shifts: "fn:pos:shifts",
  lastSync: "fn:pos:last",
  pc: "fn:pos:pc",
  updateCommand: "fn:pos:cmd:update",
  updateProgress: "fn:pos:update:progress",
  release: "fn:pos:release",
};

/** Where the shop PC is in an update, as its supervisor reports it. */
export const UPDATE_STAGES = ["download", "install", "start", "done", "failed", "current"] as const;
export type UpdateProgress = {
  stage: (typeof UPDATE_STAGES)[number];
  from: string | null;
  to: string | null;
  startedAt: number;
  at: number;
  error?: string;
  /** While downloading: megabytes received so far, the download's size (estimated), and percent done. */
  mb?: number;
  totalMb?: number;
  percent?: number;
};

const bounded = (v: unknown, max: number) => {
  const n = Number(v);
  return typeof v === "number" && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10) / 10 : undefined;
};

export function parseUpdateProgress(raw: unknown, now = Date.now()): UpdateProgress | null {
  const p = raw as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== "object") return null;
  const stage = UPDATE_STAGES.find((s) => s === p.stage);
  const startedAt = Number(p.startedAt);
  if (!stage || !Number.isFinite(startedAt) || startedAt <= 0) return null;
  const error = text(p.error, 200);
  const mb = bounded(p.mb, 10_000);
  const totalMb = bounded(p.totalMb, 10_000);
  const percent = bounded(p.percent, 100);
  return {
    stage,
    from: text(p.from, 40),
    to: text(p.to, 40),
    startedAt: Math.min(startedAt, now),
    at: now,
    ...(error ? { error } : {}),
    ...(mb !== undefined ? { mb } : {}),
    ...(totalMb !== undefined ? { totalMb } : {}),
    ...(percent !== undefined ? { percent } : {}),
  };
}

/** The newest version published for the shop PC (GitHub Actions reports it after each release). */
export type ReleaseInfo = { version: string; at: number };

export async function storeRelease(version: string, now = Date.now()) {
  await run([["SET", posKeys.release, JSON.stringify({ version, at: now })]]);
}

export async function storeUpdateProgress(progress: UpdateProgress) {
  await run([["SET", posKeys.updateProgress, JSON.stringify(progress), "EX", 86_400]]);
}

export type PcInfo = {
  version: string | null;
  builtAt: string | null;
  update: { ok: boolean; from: string | null; to: string | null; at: string; error?: string; note?: string } | null;
  /** The printers Windows has on the shop PC, and which does what. */
  printers?: { installed: string[]; receipt: string | null; kitchen: string | null } | null;
  /** The last print job on the shop PC, for checking printers remotely. */
  lastPrint?: { ok: boolean; at: string; printer: string | null; label: string; error?: string } | null;
  printerDiag?: { spooler: string; error: string | null } | null;
};

function parsePc(raw: unknown): PcInfo | null {
  const p = raw as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object") return null;
  const u = p.update as Record<string, unknown> | null | undefined;
  return {
    version: text(p.version, 40),
    builtAt: text(p.builtAt, 40),
    update:
      u && typeof u === "object" && typeof u.ok === "boolean"
        ? {
            ok: u.ok,
            from: text(u.from, 40),
            to: text(u.to, 40),
            at: text(u.at, 40) ?? "",
            ...(u.error ? { error: text(u.error, 200) ?? undefined } : {}),
            ...(u.note ? { note: text(u.note, 80) ?? undefined } : {}),
          }
        : null,
    printers: parsePrinters(p.printers),
    lastPrint: parseLastPrint(p.lastPrint),
    printerDiag:
      p.printerDiag && typeof p.printerDiag === "object"
        ? {
            spooler: text((p.printerDiag as Record<string, unknown>).spooler, 40) ?? "unknown",
            error: text((p.printerDiag as Record<string, unknown>).error, 200),
          }
        : null,
  };
}

function parseLastPrint(raw: unknown): PcInfo["lastPrint"] {
  const p = raw as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== "object" || typeof p.ok !== "boolean") return null;
  const error = text(p.error, 200);
  return { ok: p.ok, at: text(p.at, 40) ?? "", printer: text(p.printer, 120), label: text(p.label, 40) ?? "", ...(error ? { error } : {}) };
}

function parsePrinters(raw: unknown): PcInfo["printers"] {
  const p = raw as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== "object" || !Array.isArray(p.installed)) return null;
  return {
    installed: p.installed.slice(0, 20).map((n) => text(n, 120)).filter((n): n is string => Boolean(n)),
    receipt: text(p.receipt, 120),
    kitchen: text(p.kitchen, 120),
  };
}

/** The admin "Reset stats" button clears website stats only, never restaurant sales. */
export const isPosKey = (key: string) => key.startsWith("fn:pos:");

const TYPES = ["walk_in", "dine_in", "delivery", "talabat"] as const;
const STATUSES = ["new", "ready", "cancelled"] as const;
const PAYMENTS = ["cash", "card", "split"] as const;

export type PosOrder = {
  id: string;
  ticket: number;
  type: (typeof TYPES)[number];
  status: (typeof STATUSES)[number];
  /** Null until paid at checkout; Talabat orders are paid through Talabat. */
  payment: (typeof PAYMENTS)[number] | null;
  /** The cash and card parts (a split bill pays some of each). */
  paidCash?: number | null;
  paidCard?: number | null;
  /** Tips on top of the bill (not sales). */
  tip?: number;
  tipMethod?: "cash" | "card" | null;
  total: number;
  deliveryFee: number;
  vat: number;
  service: number;
  staff: string | null;
  createdAt: number;
  items: { name: string; qty: number; unitPrice: number }[];
};

export type PosShift = {
  id: string;
  openedAt: number;
  closedAt: number | null;
  openedBy: string | null;
  closedBy: string | null;
  openingCash: number;
  countedCash: number | null;
  expectedCash: number | null;
  cashSales: number | null;
  cardSales: number | null;
  orderCount: number | null;
};

const UUID = /^[0-9a-f-]{36}$/;
const money = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) < 10_000_000 ? (n as number) : null);
const maybeMoney = (n: unknown) => (n === null || n === undefined ? null : money(n));
const text = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : null);
const time = (s: unknown) => {
  const t = typeof s === "string" ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : null;
};
const oneOf = <T extends string>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : null);

/** Checks everything the PC sends; anything malformed is dropped, not stored. */
export function parsePosPayload(raw: unknown): { orders: PosOrder[]; shifts: PosShift[]; pc: PcInfo | null; reset: boolean } | null {
  const data = raw as { orders?: unknown; shifts?: unknown; pc?: unknown };
  if (!data || !Array.isArray(data.orders) || !Array.isArray(data.shifts)) return null;
  if (data.orders.length > 500 || data.shifts.length > 100) return null;

  const orders: PosOrder[] = [];
  for (const o of data.orders as Record<string, unknown>[]) {
    const id = typeof o?.id === "string" && UUID.test(o.id) ? o.id : null;
    const type = oneOf(TYPES, o?.type);
    const status = oneOf(STATUSES, o?.status);
    const payment = o?.payment === null || o?.payment === undefined ? null : oneOf(PAYMENTS, o.payment);
    const total = money(o?.total);
    const createdAt = time(o?.createdAt);
    const ticket = Number.isInteger(o?.ticket) ? (o.ticket as number) : null;
    if (o?.payment != null && !payment) continue; // a payment value we don't know
    if (!id || !type || !status || total === null || createdAt === null || ticket === null) continue;
    const items = Array.isArray(o.items)
      ? (o.items as Record<string, unknown>[]).slice(0, 60).flatMap((i) => {
          const name = text(i?.name, 120);
          const qty = Number.isInteger(i?.qty) && (i.qty as number) > 0 && (i.qty as number) <= 100 ? (i.qty as number) : null;
          const unitPrice = money(i?.unitPrice);
          return name && qty && unitPrice !== null ? [{ name, qty, unitPrice }] : [];
        })
      : [];
    orders.push({
      id,
      ticket,
      type,
      status,
      payment,
      paidCash: money(o.paidCash),
      paidCard: money(o.paidCard),
      tip: money(o.tip) ?? 0,
      tipMethod: o.tipMethod === "cash" || o.tipMethod === "card" ? o.tipMethod : null,
      total,
      deliveryFee: money(o.deliveryFee) ?? 0,
      vat: money(o.vat) ?? 0,
      service: money(o.service) ?? 0,
      staff: text(o.staff, 60),
      createdAt,
      items,
    });
  }

  const shifts: PosShift[] = [];
  for (const s of data.shifts as Record<string, unknown>[]) {
    const id = typeof s?.id === "string" && UUID.test(s.id) ? s.id : null;
    const openedAt = time(s?.openedAt);
    const openingCash = money(s?.openingCash);
    if (!id || openedAt === null || openingCash === null) continue;
    shifts.push({
      id,
      openedAt,
      closedAt: time(s.closedAt),
      openedBy: text(s.openedBy, 60),
      closedBy: text(s.closedBy, 60),
      openingCash,
      countedCash: maybeMoney(s.countedCash),
      expectedCash: maybeMoney(s.expectedCash),
      cashSales: maybeMoney(s.cashSales),
      cardSales: maybeMoney(s.cardSales),
      orderCount: maybeMoney(s.orderCount),
    });
  }
  return { orders, shifts, pc: parsePc(data.pc), reset: (raw as { reset?: unknown }).reset === true };
}

/** Sales keys a reset removes. The PC's own status, the last check-in and commands stay. */
const RESET_PATTERNS = ["fn:pos:o:*", "fn:pos:day:*", "fn:pos:agg:*", "fn:pos:s:*"];

/** The owner wiped the test sales on the shop PC: wipe the website's copy too. */
export async function wipePosSales() {
  for (const pattern of RESET_PATTERNS) {
    let cursor = "0";
    do {
      const [[next, keys]] = (await run([["SCAN", cursor, "MATCH", pattern, "COUNT", 500]])) as [[string, string[]]];
      cursor = String(next);
      if (keys.length) await run([["DEL", ...keys]]);
    } while (cursor !== "0");
  }
  await run([["DEL", posKeys.shifts]]);
}

/** Stores a batch and returns any command waiting for the PC (delivered once). */
export async function storePosPayload(
  payload: { orders: PosOrder[]; shifts: PosShift[]; pc?: PcInfo | null; reset?: boolean },
  now = Date.now()
) {
  if (payload.reset) await wipePosSales();
  const commands: (string | number)[][] = [];
  for (const o of payload.orders) {
    const day = posKeys.day(cairoDay(o.createdAt));
    commands.push(["SET", posKeys.order(o.id), JSON.stringify(o), "EX", KEEP_SECONDS]);
    commands.push(["ZADD", day, o.createdAt, o.id], ["EXPIRE", day, KEEP_SECONDS]);
  }
  for (const s of payload.shifts) {
    commands.push(["SET", posKeys.shift(s.id), JSON.stringify(s), "EX", KEEP_SECONDS]);
    commands.push(["ZADD", posKeys.shifts, s.openedAt, s.id]);
  }
  if (payload.shifts.length) commands.push(["ZREMRANGEBYRANK", posKeys.shifts, 0, -(SHIFTS_KEPT + 1)]);
  commands.push(["SET", posKeys.lastSync, String(now)]);
  if (payload.pc) commands.push(["SET", posKeys.pc, JSON.stringify(payload.pc)]);
  commands.push(["GET", posKeys.updateCommand], ["DEL", posKeys.updateCommand]);
  const results = await run(commands);
  const update = results[results.length - 2];
  await refreshDays([...new Set(payload.orders.map((o) => cairoDay(o.createdAt)))]);
  return update ? { update: true } : {};
}

/** Takes back an update request the PC hasn't picked up, and clears the progress bar. */
export async function cancelPcUpdate() {
  await run([["DEL", posKeys.updateCommand], ["DEL", posKeys.updateProgress]]);
}

/** The superadmin's "Update shop PC now": the PC picks it up on its next check-in (within 5 minutes). */
export async function requestPcUpdate(now = Date.now()) {
  await run([["SET", posKeys.updateCommand, String(now), "EX", 86_400], ["DEL", posKeys.updateProgress]]);
}

// ---------- daily summaries ----------
// Each day's sales are summed once, when its orders arrive, so a 30-day view
// reads 60 small summaries instead of thousands of orders.

export type DaySummary = {
  sales: number;
  orders: number;
  vat: number;
  service: number;
  cash: number;
  card: number;
  cancelled: number;
  cancelledValue: number;
  unpaid: number;
  talabatOrders: number;
  talabatSales: number;
  /** Tips (not in sales). Older days may not have them. */
  tipsCash?: number;
  tipsCard?: number;
  byHour: number[];
  byType: Record<string, { count: number; total: number }>;
  items: Record<string, { qty: number; revenue: number }>;
  staff: Record<string, { orders: number; sales: number }>;
};

const emptyDay = (): DaySummary => ({
  sales: 0, orders: 0, vat: 0, service: 0, cash: 0, card: 0, cancelled: 0, cancelledValue: 0,
  unpaid: 0, talabatOrders: 0, talabatSales: 0, tipsCash: 0, tipsCard: 0,
  byHour: Array(24).fill(0), byType: {}, items: {}, staff: {},
});

const cairoHour = (at: number) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", hourCycle: "h23" }).format(at)) % 24;

/**
 * Sums one day's orders. Cancelled orders count only as cancelled. Talabat is
 * settled by Talabat, so it has its own count and total and stays out of the rest.
 */
export function summarize(list: PosOrder[]): DaySummary {
  const d = emptyDay();
  for (const o of list) {
    if (o.type === "talabat") {
      if (o.status !== "cancelled") {
        d.talabatOrders++;
        d.talabatSales += o.total;
      }
      continue;
    }
    if (o.status === "cancelled") {
      d.cancelled++;
      d.cancelledValue += o.total;
      continue;
    }
    d.orders++;
    d.sales += o.total;
    d.vat += o.vat ?? 0;
    d.service += o.service ?? 0;
    if (o.payment) {
      // A split bill counts its cash part as cash and the rest as card.
      d.cash += o.paidCash ?? (o.payment === "cash" ? o.total : 0);
      d.card += o.paidCard ?? (o.payment === "card" ? o.total : 0);
      if (o.tip && o.tipMethod === "cash") d.tipsCash = (d.tipsCash ?? 0) + o.tip;
      if (o.tip && o.tipMethod === "card") d.tipsCard = (d.tipsCard ?? 0) + o.tip;
    } else d.unpaid++;
    d.byHour[cairoHour(o.createdAt)] += o.total;
    (d.byType[o.type] ??= { count: 0, total: 0 }).count++;
    d.byType[o.type].total += o.total;
    for (const i of o.items) {
      const item = (d.items[i.name] ??= { qty: 0, revenue: 0 });
      item.qty += i.qty;
      item.revenue += i.qty * i.unitPrice;
    }
    if (o.staff) {
      const p = (d.staff[o.staff] ??= { orders: 0, sales: 0 });
      p.orders++;
      p.sales += o.total;
    }
  }
  return d;
}

const parse = <T>(v: unknown): T | null => {
  try {
    return typeof v === "string" ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};

async function ordersFor(day: string) {
  const [ids] = await run([["ZRANGE", posKeys.day(day), 0, -1]]);
  const list = Array.isArray(ids) ? (ids as string[]) : [];
  if (!list.length) return [];
  const [values] = await run([["MGET", ...list.map(posKeys.order)]]);
  return ((values as unknown[]) ?? []).map((v) => parse<PosOrder>(v)).filter((o): o is PosOrder => Boolean(o));
}

/** Recomputes the summaries of days that just received orders (new, or changed like a cancellation). */
export async function refreshDays(days: string[]) {
  if (!days.length) return;
  const summaries = await Promise.all(days.map(async (day) => [day, summarize(await ordersFor(day))] as const));
  await run(summaries.map(([day, sum]) => ["SET", posKeys.agg(day), JSON.stringify(sum), "EX", KEEP_SECONDS]));
}

function combine(list: DaySummary[]): DaySummary {
  const t = emptyDay();
  for (const d of list) {
    for (const k of ["sales", "orders", "vat", "service", "cash", "card", "cancelled", "cancelledValue", "unpaid", "talabatOrders", "talabatSales"] as const)
      t[k] += d[k] ?? 0;
    t.tipsCash = (t.tipsCash ?? 0) + (d.tipsCash ?? 0);
    t.tipsCard = (t.tipsCard ?? 0) + (d.tipsCard ?? 0);
    d.byHour.forEach((v, h) => (t.byHour[h] += v));
    for (const [k, v] of Object.entries(d.byType)) {
      const x = (t.byType[k] ??= { count: 0, total: 0 });
      x.count += v.count;
      x.total += v.total;
    }
    for (const [k, v] of Object.entries(d.items)) {
      const x = (t.items[k] ??= { qty: 0, revenue: 0 });
      x.qty += v.qty;
      x.revenue += v.revenue;
    }
    for (const [k, v] of Object.entries(d.staff)) {
      const x = (t.staff[k] ??= { orders: 0, sales: 0 });
      x.orders += v.orders;
      x.sales += v.sales;
    }
  }
  return t;
}

export type Period = "today" | "week" | "month";
export const PERIOD_DAYS: Record<Period, number> = { today: 1, week: 7, month: 30 };

const totals = (d: DaySummary) => ({
  sales: d.sales,
  orders: d.orders,
  average: d.orders ? Math.round(d.sales / d.orders) : 0,
  vat: d.vat,
  service: d.service,
  cash: d.cash,
  card: d.card,
  cancelled: d.cancelled,
  cancelledValue: d.cancelledValue,
  unpaid: d.unpaid ?? 0,
  talabatOrders: d.talabatOrders ?? 0,
  talabatSales: d.talabatSales ?? 0,
});

/** What the admin's Restaurant section shows, for today, 7 or 30 days. */
export async function readPosStats(period: Period = "today", now = Date.now()) {
  const today = cairoDay(now);
  const days = PERIOD_DAYS[period];
  const span = Math.max(days * 2, 14);
  const dayList = Array.from({ length: span }, (_, i) => addDays(today, -i)); // newest first

  const [aggs, recentIds, shiftIds, lastSyncRaw, pcRaw, updateRaw, progressRaw, releaseRaw] = await run([
    ["MGET", ...dayList.map(posKeys.agg)],
    ["ZREVRANGE", posKeys.day(today), 0, 14],
    ["ZREVRANGE", posKeys.shifts, 0, 9],
    ["GET", posKeys.lastSync],
    ["GET", posKeys.pc],
    ["GET", posKeys.updateCommand],
    ["GET", posKeys.updateProgress],
    ["GET", posKeys.release],
  ]);
  const byDayMap = new Map<string, DaySummary>();
  ((aggs as unknown[]) ?? []).forEach((v, i) => byDayMap.set(dayList[i], parse<DaySummary>(v) ?? emptyDay()));
  const sum = (from: number, to: number) => combine(dayList.slice(from, to).map((d) => byDayMap.get(d)!));
  const current = sum(0, days);
  const previous = sum(days, days * 2);

  const recentList = Array.isArray(recentIds) ? (recentIds as string[]) : [];
  const shiftList = Array.isArray(shiftIds) ? (shiftIds as string[]) : [];
  const [recentValues, shiftValues] = await Promise.all([
    recentList.length ? run([["MGET", ...recentList.map(posKeys.order)]]).then(([v]) => (v as unknown[]) ?? []) : Promise.resolve([]),
    shiftList.length ? run([["MGET", ...shiftList.map(posKeys.shift)]]).then(([v]) => (v as unknown[]) ?? []) : Promise.resolve([]),
  ]);

  const chartDays = Math.max(days, 14);
  return {
    period,
    lastSync: Number(lastSyncRaw) || null,
    pc: parse<PcInfo>(pcRaw),
    updateRequestedAt: Number(updateRaw) || null,
    updateProgress: parse<UpdateProgress>(progressRaw),
    latestRelease: parse<ReleaseInfo>(releaseRaw),
    current: totals(current),
    previous: totals(previous),
    byDay: dayList
      .slice(0, chartDays)
      .reverse()
      .map((day) => ({ day, sales: byDayMap.get(day)!.sales, orders: byDayMap.get(day)!.orders })),
    byHour: current.byHour,
    byType: Object.entries(current.byType)
      .map(([type, v]) => ({ type, orders: v.count, sales: v.total }))
      .sort((a, b) => b.sales - a.sales),
    topItems: Object.entries(current.items)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10),
    byStaff: Object.entries(current.staff)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.sales - a.sales),
    recent: recentValues
      .map((v) => parse<PosOrder>(v))
      .filter((o): o is PosOrder => Boolean(o))
      .map(({ ticket, type, status, payment, total, createdAt, items, staff }) => ({ ticket, type, status, payment, total, createdAt, items, staff })),
    shifts: shiftValues.map((v) => parse<PosShift>(v)).filter((x): x is PosShift => Boolean(x)),
  };
}

export type PosStats = Awaited<ReturnType<typeof readPosStats>>;

export type DailyReport = { day: string; summary: DaySummary; shifts: PosShift[] };

/**
 * Finished days, newest first, for the "Daily reports" list: a day appears
 * once it is over (after midnight Cairo time) and had any sales.
 */
export async function listReportDays(now = Date.now(), howMany = 45) {
  const today = cairoDay(now);
  const days = Array.from({ length: howMany }, (_, i) => addDays(today, -(i + 1)));
  const [aggs] = await run([["MGET", ...days.map(posKeys.agg)]]);
  return ((aggs as unknown[]) ?? [])
    .map((v, i) => ({ day: days[i], summary: parse<DaySummary>(v) }))
    .filter((d) => d.summary && (d.summary.orders > 0 || d.summary.talabatOrders > 0 || d.summary.cancelled > 0))
    .map((d) => ({ day: d.day, sales: d.summary!.sales, orders: d.summary!.orders }));
}

/** The full report of one finished day: totals, payments, dishes, cashiers and that day's shifts. */
export async function readDailyReport(day: string): Promise<DailyReport | null> {
  const [agg, shiftIds] = await run([
    ["GET", posKeys.agg(day)],
    ["ZREVRANGE", posKeys.shifts, 0, SHIFTS_KEPT],
  ]);
  const summary = parse<DaySummary>(agg);
  if (!summary) return null;
  const ids = Array.isArray(shiftIds) ? (shiftIds as string[]) : [];
  const [values] = ids.length ? await run([["MGET", ...ids.map(posKeys.shift)]]) : [[]];
  const shifts = ((values as unknown[]) ?? [])
    .map((v) => parse<PosShift>(v))
    .filter((s): s is PosShift => Boolean(s))
    .filter((s) => cairoDay(s.openedAt) === day || (s.closedAt !== null && cairoDay(s.closedAt) === day))
    .sort((a, b) => a.openedAt - b.openedAt);
  return { day, summary, shifts };
}
