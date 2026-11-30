// Restaurant (POS) sales pushed by the branch PC. Only sales data arrives here:
// the POS never sends customer names, phones or addresses. Stored by id, so a
// batch sent twice changes nothing.
import { addDays, cairoDay, run } from "./store";

const KEEP_SECONDS = 400 * 86_400;
const SHIFTS_KEPT = 60;

export const posKeys = {
  order: (id: string) => `fn:pos:o:${id}`,
  day: (day: string) => `fn:pos:day:${day}`,
  shift: (id: string) => `fn:pos:s:${id}`,
  shifts: "fn:pos:shifts",
  lastSync: "fn:pos:last",
};

/** The admin "Reset stats" button clears website stats only, never restaurant sales. */
export const isPosKey = (key: string) => key.startsWith("fn:pos:");

const TYPES = ["walk_in", "dine_in", "delivery", "talabat"] as const;
const STATUSES = ["new", "ready", "cancelled"] as const;
const PAYMENTS = ["cash", "card"] as const;

export type PosOrder = {
  id: string;
  ticket: number;
  type: (typeof TYPES)[number];
  status: (typeof STATUSES)[number];
  payment: (typeof PAYMENTS)[number];
  total: number;
  deliveryFee: number;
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
export function parsePosPayload(raw: unknown): { orders: PosOrder[]; shifts: PosShift[] } | null {
  const data = raw as { orders?: unknown; shifts?: unknown };
  if (!data || !Array.isArray(data.orders) || !Array.isArray(data.shifts)) return null;
  if (data.orders.length > 500 || data.shifts.length > 100) return null;

  const orders: PosOrder[] = [];
  for (const o of data.orders as Record<string, unknown>[]) {
    const id = typeof o?.id === "string" && UUID.test(o.id) ? o.id : null;
    const type = oneOf(TYPES, o?.type);
    const status = oneOf(STATUSES, o?.status);
    const payment = oneOf(PAYMENTS, o?.payment);
    const total = money(o?.total);
    const createdAt = time(o?.createdAt);
    const ticket = Number.isInteger(o?.ticket) ? (o.ticket as number) : null;
    if (!id || !type || !status || !payment || total === null || createdAt === null || ticket === null) continue;
    const items = Array.isArray(o.items)
      ? (o.items as Record<string, unknown>[]).slice(0, 60).flatMap((i) => {
          const name = text(i?.name, 120);
          const qty = Number.isInteger(i?.qty) && (i.qty as number) > 0 && (i.qty as number) <= 100 ? (i.qty as number) : null;
          const unitPrice = money(i?.unitPrice);
          return name && qty && unitPrice !== null ? [{ name, qty, unitPrice }] : [];
        })
      : [];
    orders.push({ id, ticket, type, status, payment, total, deliveryFee: money(o.deliveryFee) ?? 0, createdAt, items });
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
  return { orders, shifts };
}

export async function storePosPayload(payload: { orders: PosOrder[]; shifts: PosShift[] }, now = Date.now()) {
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
  await run(commands);
}

type Totals = { orders: number; sales: number; cash: number; card: number; cancelled: number };
const emptyTotals = (): Totals => ({ orders: 0, sales: 0, cash: 0, card: 0, cancelled: 0 });

function addUp(list: PosOrder[]) {
  const totals = emptyTotals();
  const byType: Record<string, { count: number; total: number }> = {};
  const items = new Map<string, number>();
  for (const o of list) {
    if (o.status === "cancelled") {
      totals.cancelled++;
      continue;
    }
    totals.orders++;
    totals.sales += o.total;
    totals[o.payment] += o.total;
    byType[o.type] ??= { count: 0, total: 0 };
    byType[o.type].count++;
    byType[o.type].total += o.total;
    for (const i of o.items) items.set(i.name, (items.get(i.name) ?? 0) + i.qty);
  }
  const top = [...items.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 8);
  return { totals, byType, top };
}

const parse = <T>(v: unknown): T | null => {
  try {
    return typeof v === "string" ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};

/** What the admin's Restaurant section shows. */
export async function readPosStats(now = Date.now()) {
  const today = cairoDay(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const lists = await run([...days.map((d) => ["ZRANGE", posKeys.day(d), 0, -1]), ["ZREVRANGE", posKeys.shifts, 0, 9], ["GET", posKeys.lastSync]]);
  const idsByDay = lists.slice(0, days.length).map((l) => (Array.isArray(l) ? (l as string[]) : []));
  const shiftIds = Array.isArray(lists[days.length]) ? (lists[days.length] as string[]) : [];
  const lastSync = Number(lists[days.length + 1]) || null;

  const allIds = idsByDay.flat();
  const [orderValues, shiftValues] = await Promise.all([
    allIds.length ? run([["MGET", ...allIds.map(posKeys.order)]]).then(([v]) => (v as unknown[]) ?? []) : Promise.resolve([]),
    shiftIds.length ? run([["MGET", ...shiftIds.map(posKeys.shift)]]).then(([v]) => (v as unknown[]) ?? []) : Promise.resolve([]),
  ]);
  const byId = new Map<string, PosOrder>();
  allIds.forEach((id, i) => {
    const o = parse<PosOrder>(orderValues[i]);
    if (o) byId.set(id, o);
  });

  const perDay = days.map((day, i) => {
    const list = idsByDay[i].map((id) => byId.get(id)).filter((o): o is PosOrder => Boolean(o));
    return { day, list };
  });
  const todayList = perDay[0].list;
  const todayStats = addUp(todayList);

  return {
    lastSync,
    today: { ...todayStats.totals, byType: todayStats.byType, top: todayStats.top },
    days: perDay.map(({ day, list }) => ({ day, ...addUp(list).totals })),
    week: addUp(perDay.flatMap((d) => d.list)).totals,
    recent: [...todayList]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 15)
      .map(({ ticket, type, status, payment, total, createdAt, items }) => ({ ticket, type, status, payment, total, createdAt, items })),
    shifts: shiftValues.map((v) => parse<PosShift>(v)).filter((s): s is PosShift => Boolean(s)),
  };
}

export type PosStats = Awaited<ReturnType<typeof readPosStats>>;
