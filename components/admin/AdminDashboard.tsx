"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminStrings } from "@/lib/admin-i18n";
import { LanguageButton, useAdminStrings } from "./AdminFrame";
import PosPanel from "./PosPanel";
import ReportsPanel from "./ReportsPanel";

const PULSE_MS = 5_000;
// Slower checks on a screen nobody is touching, and a full reload now and then
// so average time stays current.
const IDLE_AFTER_MS = 20 * 60_000;
const IDLE_EVERY_TICKS = 6;
const FULL_LOAD_EVERY_TICKS = 12;
const NEW_ORDER_BANNER_MS = 15_000;

type Day = {
  day: string;
  visits: number;
  seconds: number;
  orders: number;
  revenue: number;
  home: number;
  order: number;
};
type Totals = { visits: number; seconds: number; orders: number; revenue: number };
type Stats = {
  live: number;
  today: Day;
  range: Totals & { from: string; to: string };
  days: Day[];
  items: { name: string; qty: number }[];
  recent: {
    at: number;
    total: number;
    lines: { name: string; variant?: string; qty: number }[];
  }[];
  telegram: { tokenSet: boolean; linked: boolean };
};

const shortDate = (day: string, t: AdminStrings) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(t.locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

const orderTime = (at: number, t: AdminStrings) =>
  new Date(at).toLocaleString(t.locale, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  });

const money = (amount: number, t: AdminStrings) =>
  `${amount.toLocaleString("en-US")} ${t.currency}`;

function avgTime({ visits, seconds }: { visits: number; seconds: number }, t: AdminStrings) {
  if (!visits) return "–";
  const avg = Math.round(seconds / visits);
  return `${Math.floor(avg / 60)}${t.minuteUnit} ${String(avg % 60).padStart(2, "0")}${t.secondUnit}`;
}

function Summary({ title, totals }: { title: string; totals: Totals }) {
  const { t } = useAdminStrings();
  const rows = [
    [t.visits, totals.visits.toLocaleString("en-US")],
    [t.averageTime, avgTime(totals, t)],
    [t.orders, totals.orders.toLocaleString("en-US")],
    [t.orderValue, money(totals.revenue, t)],
  ];
  return (
    <section>
      <h2 className="font-display text-2xl tracking-wide text-ink">{title}</h2>
      <dl className="mt-3 border-t border-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TelegramPanel({ telegram, onLinked }: { telegram: Stats["telegram"]; onLinked: () => void }) {
  const { t } = useAdminStrings();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const link = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/telegram", { method: "POST" });
      const data = await res.json();
      setMessage(res.ok ? t.telegramDone : (t.serverErrors[data.error] ?? data.error));
      if (res.ok) onLinked();
    } catch {
      setMessage(t.connectionError);
    }
    setBusy(false);
  };

  return (
    <section className="border-t border-line pt-6">
      <h2 className="font-display text-2xl tracking-wide text-ink">{t.orderAlerts}</h2>
      <p className="mt-2 text-sm text-muted">
        {!telegram.tokenSet
          ? t.tokenMissing
          : telegram.linked
            ? t.alertsOn
            : t.alertsOff}
      </p>
      {telegram.tokenSet && !telegram.linked && (
        <button
          type="button"
          onClick={link}
          disabled={busy}
          className="pressable mt-4 min-h-11 rounded-full border border-line px-5 text-sm font-bold text-ink hover:border-gold disabled:opacity-60"
        >
          {t.connect}
        </button>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm font-semibold text-gold">
          {message}
        </p>
      )}
    </section>
  );
}

function ResetPanel({ onReset }: { onReset: () => void }) {
  const { t } = useAdminStrings();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const reset = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "RESET" }),
      });
      const data = await res.json();
      setMessage(res.ok ? t.statsCleared : (t.serverErrors[data.error] ?? data.error));
      if (res.ok) onReset();
    } catch {
      setMessage(t.connectionError);
    }
    setAsking(false);
    setBusy(false);
  };

  return (
    <section className="mt-10 border-t border-line pt-6 pb-10">
      <h2 className="font-display text-2xl tracking-wide text-ink">{t.resetTitle}</h2>
      <p className="mt-2 text-sm text-muted">
        {t.resetNote}
      </p>
      {asking ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="w-full text-sm font-semibold text-gold">{t.resetAsk}</p>
          <button
            type="button"
            onClick={reset}
            disabled={busy}
            className="pressable min-h-11 rounded-full bg-accent px-5 text-sm font-bold text-accent-ink disabled:opacity-60"
          >
            {busy ? t.resetBusy : t.resetYes}
          </button>
          <button
            type="button"
            onClick={() => setAsking(false)}
            disabled={busy}
            className="pressable min-h-11 rounded-full border border-line px-5 text-sm font-bold text-ink hover:border-gold"
          >
            {t.cancel}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setMessage("");
            setAsking(true);
          }}
          className="pressable mt-4 min-h-11 rounded-full border border-line px-5 text-sm font-bold text-ink hover:border-gold"
        >
          {t.resetTitle}
        </button>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm font-semibold text-gold">
          {message}
        </p>
      )}
    </section>
  );
}

/** From / to dates, plus quick picks. */
function RangePicker({
  from,
  to,
  today,
  onChange,
}: {
  from: string;
  to: string;
  today: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const { t } = useAdminStrings();
  const back = (days: number) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
  };
  const presets = [
    { label: t.rangeToday, from: today },
    { label: t.range7, from: back(6) },
    { label: t.range30, from: back(29) },
    { label: t.rangeMonth, from: `${today.slice(0, 8)}01` },
  ];
  const field = "rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink [color-scheme:dark]";
  return (
    <section className="mt-10 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4">
      <label className="text-xs font-semibold text-muted">
        {t.rangeFrom}
        <input
          type="date"
          value={from}
          min={back(119)}
          max={to}
          onChange={(e) => e.target.value && onChange({ from: e.target.value, to })}
          className={`mt-1 block ${field}`}
        />
      </label>
      <label className="text-xs font-semibold text-muted">
        {t.rangeTo}
        <input
          type="date"
          value={to}
          min={from}
          max={today}
          onChange={(e) => e.target.value && onChange({ from, to: e.target.value })}
          className={`mt-1 block ${field}`}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => {
          const active = from === p.from && to === today;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange({ from: p.from, to: today })}
              className={`pressable min-h-10 rounded-full px-4 text-sm font-bold ${active ? "bg-ink text-bg" : "border border-line text-muted hover:text-ink"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

type View = "home" | "restaurant" | "website";
const viewFromHash = (): View => {
  if (typeof window === "undefined") return "home";
  const h = window.location.hash.slice(1);
  return h === "restaurant" || h === "website" ? h : "home";
};

export default function AdminDashboard({ name, isSuper }: { name: string; isSuper: boolean }) {
  const { t } = useAdminStrings();
  const [view, setViewState] = useState<View>("home");
  const [restaurantTab, setRestaurantTab] = useState<"overview" | "reports">("overview");
  const [restaurantToday, setRestaurantToday] = useState<{ sales: number; orders: number } | null>(null);
  // Each section is its own page (#restaurant, #website), so the phone's back button works.
  useEffect(() => {
    const sync = () => setViewState(viewFromHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const go = (next: View) => {
    window.location.hash = next === "home" ? "" : next;
    setViewState(next);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (view !== "home") return;
    fetch("/api/admin/pos?period=today")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setRestaurantToday({ sales: d.current?.sales ?? 0, orders: d.current?.orders ?? 0 }))
      .catch(() => {});
  }, [view]);
  const [stats, setStats] = useState<Stats | null>(null);
  // Website stats for any dates: from and to (Cairo days). Empty = this week so far.
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [newOrder, setNewOrder] = useState<number | null>(null);
  const lastStamp = useRef<string | null>(null);
  const newestOrderAt = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/stats${range ? `?from=${range.from}&to=${range.to}` : ""}`);
      if (res.status === 401) return window.location.reload();
      if (!res.ok) throw new Error();
      const data: Stats = await res.json();
      setStats(data);
      setFailed(false);
      const newest = data.recent[0];
      if (newestOrderAt.current !== null && newest && newest.at > newestOrderAt.current) {
        setNewOrder(newest.total);
      }
      newestOrderAt.current = newest?.at ?? newestOrderAt.current ?? 0;
    } catch {
      setFailed(true);
    }
  }, [range]);

  const pulse = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/pulse");
      if (res.status === 401) return window.location.reload();
      if (!res.ok) throw new Error();
      const { live, stamp }: { live: number; stamp: string } = await res.json();
      setStats((prev) => prev && { ...prev, live });
      setFailed(false);
      if (lastStamp.current !== null && lastStamp.current !== stamp) void load();
      lastStamp.current = stamp;
    } catch {
      setFailed(true);
    }
  }, [load]);

  useEffect(() => {
    let lastActive = Date.now();
    let ticks = 0;
    const markActive = () => {
      lastActive = Date.now();
    };
    const refreshNow = () => {
      if (document.visibilityState === "visible") {
        markActive();
        void load();
      }
    };

    const first = setTimeout(() => {
      void load();
      void pulse();
    }, 0);
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      ticks += 1;
      const idle = Date.now() - lastActive > IDLE_AFTER_MS;
      if (idle && ticks % IDLE_EVERY_TICKS !== 0) return;
      if (ticks % FULL_LOAD_EVERY_TICKS === 0) void load();
      void pulse();
    }, PULSE_MS);

    document.addEventListener("visibilitychange", refreshNow);
    window.addEventListener("focus", refreshNow);
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshNow);
      window.removeEventListener("focus", refreshNow);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
    };
  }, [load, pulse]);

  useEffect(() => {
    if (newOrder === null) return;
    const clear = setTimeout(() => setNewOrder(null), NEW_ORDER_BANNER_MS);
    return () => clearTimeout(clear);
  }, [newOrder]);

  const signOut = async () => {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
    window.location.reload();
  };

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-10">
      <header className="flex items-center justify-between gap-4">
        <p className="font-display text-2xl tracking-wide text-accent">{t.dashboardTitle}</p>
        <div className="flex shrink-0 items-center gap-4">
          <span className="text-sm text-muted">{name}</span>
          <LanguageButton />
          <button type="button" onClick={signOut} className="sweep-link text-sm font-semibold text-muted">
            {t.signOut}
          </button>
        </div>
      </header>

      {view === "home" && (
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => go("restaurant")}
            className="pressable group rounded-2xl border border-line bg-surface p-6 text-start hover:border-gold"
          >
            <span className="flex items-baseline justify-between">
              <span className="font-display text-3xl tracking-wide text-accent">{t.posTitle}</span>
              <span aria-hidden className="text-2xl text-muted group-hover:text-gold">→</span>
            </span>
            <span className="mt-6 block text-sm text-muted">{t.today}</span>
            <span className="block font-display text-6xl leading-none tabular-nums text-ink">
              {restaurantToday ? restaurantToday.sales.toLocaleString("en-US") : "–"}
              <span className="ms-2 font-sans text-base font-bold text-muted">{t.currency}</span>
            </span>
            <span className="mt-2 block text-sm text-muted">
              {restaurantToday ? `${restaurantToday.orders} ${t.orders}` : t.loading}
            </span>
          </button>
          <button
            type="button"
            onClick={() => go("website")}
            className="pressable group rounded-2xl border border-line bg-surface p-6 text-start hover:border-gold"
          >
            <span className="flex items-baseline justify-between">
              <span className="font-display text-3xl tracking-wide text-accent">{t.websiteTitle}</span>
              <span aria-hidden className="text-2xl text-muted group-hover:text-gold">→</span>
            </span>
            <span className="mt-6 block text-sm text-muted">{t.viewingNow}</span>
            <span className="block font-display text-6xl leading-none tabular-nums text-gold">{stats ? stats.live : "–"}</span>
            <span className="mt-2 block text-sm text-muted">
              {stats ? `${t.today}: ${stats.today.orders} ${t.orders} · ${money(stats.today.revenue, t)}` : t.loading}
            </span>
          </button>
        </div>
      )}

      {view !== "home" && (
        <button type="button" onClick={() => go("home")} className="sweep-link mt-8 text-sm font-semibold text-muted">
          ← {t.back}
        </button>
      )}

      {view === "restaurant" && (
        <>
          <div role="tablist" className="mt-6 inline-flex rounded-full border border-line p-1">
            {(["overview", "reports"] as const).map((x) => (
              <button
                key={x}
                type="button"
                role="tab"
                aria-selected={restaurantTab === x}
                onClick={() => setRestaurantTab(x)}
                className={`pressable min-h-10 rounded-full px-5 text-sm font-bold ${restaurantTab === x ? "bg-ink text-bg" : "text-muted"}`}
              >
                {x === "overview" ? t.tabOverview : t.reportsTitle}
              </button>
            ))}
          </div>
          {restaurantTab === "overview" ? <PosPanel isSuper={isSuper} /> : <ReportsPanel />}
        </>
      )}

      {view === "website" && (
      <>
      <h2 className="mt-6 font-display text-3xl tracking-wide text-accent">{t.websiteTitle}</h2>

      {newOrder !== null && (
        <p role="status" className="mt-6 rounded-xl bg-gold px-4 py-3 text-sm font-bold text-gold-ink">
          {t.newOrder}: {money(newOrder, t)}
        </p>
      )}

      {failed && (
        <p role="alert" className="mt-6 rounded-xl border border-gold px-4 py-3 text-sm font-semibold text-gold">
          {t.loadFailed}
        </p>
      )}

      {!stats ? (
        !failed && <p className="mt-16 text-muted">{t.loading}</p>
      ) : (
        <>
          <section className="mt-10">
            <p className="font-display text-[clamp(5rem,20vw,9rem)] leading-none text-gold tabular-nums">
              {stats.live}
            </p>
            <h1 className="mt-1 text-lg font-semibold text-ink">{t.viewingNow}</h1>
            <p className="text-sm text-muted">{t.viewingNote}</p>
          </section>

          <RangePicker from={stats.range.from} to={stats.range.to} today={stats.today.day} onChange={setRange} />

          <div className="mt-8 grid gap-10 sm:grid-cols-2">
            <Summary title={t.today} totals={stats.today} />
            <Summary
              title={stats.range.from === stats.range.to ? shortDate(stats.range.from, t) : `${shortDate(stats.range.from, t)} → ${shortDate(stats.range.to, t)}`}
              totals={stats.range}
            />
          </div>

          <div className="mt-14 grid gap-10 lg:grid-cols-2">
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl tracking-wide text-ink">{t.mostOrdered}</h2>
<span className="text-sm text-muted">
                  {shortDate(stats.range.from, t)} → {shortDate(stats.range.to, t)}
                </span>
              </div>
              {stats.items.length === 0 ? (
                <p className="mt-4 border-t border-line pt-4 text-sm text-muted">{t.noOrdersThisWeek}</p>
              ) : (
                <ol className="mt-3 border-t border-line">
                  {stats.items.map((item, i) => (
                    <li key={item.name} className="flex items-baseline gap-3 border-b border-line py-3">
                      <span className="w-6 text-sm tabular-nums text-muted">{i + 1}</span>
                      <span className="min-w-0 flex-1 text-ink">{item.name}</span>
                      <span className="font-semibold tabular-nums text-gold">{item.qty}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section>
              <h2 className="font-display text-2xl tracking-wide text-ink">{t.recentOrders}</h2>
              {stats.recent.length === 0 ? (
                <p className="mt-4 border-t border-line pt-4 text-sm text-muted">{t.noOrdersYet}</p>
              ) : (
                <ul className="mt-3 border-t border-line">
                  {stats.recent.map((order) => (
                    <li key={order.at} className="border-b border-line py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-muted">{orderTime(order.at, t)}</span>
                        <span className="font-semibold tabular-nums text-ink">{money(order.total, t)}</span>
                      </div>
                      <ul className="mt-1 text-sm text-ink">
                        {order.lines.map((line, i) => (
                          <li key={i}>
                            {line.qty}x {line.name}
                            {line.variant && (
                              <span className="block text-xs text-muted">{line.variant}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted">
                {t.sendNote}
              </p>
            </section>
          </div>

          <section className="mt-14">
            <h2 className="font-display text-2xl tracking-wide text-ink">{t.rangeTotals}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-start text-sm">
                <thead className="text-muted">
                  <tr className="border-y border-line">
                    {[t.day, t.visits, t.avgTime, t.homeViews, t.orderPageViews, t.orders, t.value].map((h) => (
                      <th key={h} scope="col" className="py-2 pe-4 text-start font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums text-ink">
                  {stats.days.map((d) => (
                    <tr key={d.day} className="border-b border-line">
                      <th scope="row" className="py-2.5 pe-4 text-start font-medium">{shortDate(d.day, t)}</th>
                      <td className="pe-4">{d.visits}</td>
                      <td className="pe-4">{avgTime(d, t)}</td>
                      <td className="pe-4">{d.home}</td>
                      <td className="pe-4">{d.order}</td>
                      <td className="pe-4">{d.orders}</td>
                      <td>{money(d.revenue, t)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {isSuper ? (
            <>
              <div className="mt-14">
                <TelegramPanel telegram={stats.telegram} onLinked={load} />
              </div>
              <ResetPanel onReset={load} />
            </>
          ) : (
            <div className="pb-10" />
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
