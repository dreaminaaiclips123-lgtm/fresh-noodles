"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminStrings } from "@/lib/admin-i18n";
import type { PosStats } from "@/lib/analytics/pos";
import { useAdminStrings } from "./AdminFrame";

const REFRESH_MS = 30_000;
// New versions check in every minute, older ones every 5; 7 minutes without word means it's off or offline.
const STALE_AFTER_MS = 7 * 60_000;

const money = (n: number, t: AdminStrings) => `${n.toLocaleString("en-US")} ${t.currency}`;
const time = (at: number, t: AdminStrings) =>
  new Date(at).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });
const dayLabel = (day: string, t: AdminStrings) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(t.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function ago(at: number, now: number, t: AdminStrings) {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return t.posJustNow;
  if (minutes < 60) return `${minutes} ${t.posMinutesAgo}`;
  return time(at, t);
}

/** Rough seconds each update stage takes on the shop PC (slow shop internet). */
const STAGE_SECONDS = { wait: 300, download: 360, install: 30, start: 90 } as const;
const STAGE_ORDER = ["wait", "download", "install", "start"] as const;
type ActiveStage = (typeof STAGE_ORDER)[number];

/** Where an update is, or null when nothing is happening. */
export function updateState(stats: Pick<PosStats, "updateRequestedAt" | "updateProgress">, now: number) {
  const p = stats.updateProgress;
  let stage: ActiveStage | null = null;
  let since = 0;
  if (stats.updateRequestedAt) {
    stage = "wait";
    since = stats.updateRequestedAt;
  } else if (p && (p.stage === "download" || p.stage === "install" || p.stage === "start")) {
    stage = p.stage;
    since = p.at;
  }
  if (p && (p.stage === "done" || p.stage === "failed" || p.stage === "current") && !stats.updateRequestedAt) {
    return { active: false as const, finished: p };
  }
  if (!stage) return null;
  const index = STAGE_ORDER.indexOf(stage);
  const total = STAGE_ORDER.reduce((sum, s) => sum + STAGE_SECONDS[s], 0);
  const before = STAGE_ORDER.slice(0, index).reduce((sum, s) => sum + STAGE_SECONDS[s], 0);
  // While downloading, the PC reports real progress; otherwise estimate from the time spent.
  const real = stage === "download" && p?.stage === "download" && typeof p.percent === "number" ? p.percent : null;
  const inStage =
    real !== null ? (STAGE_SECONDS.download * real) / 100 : Math.min(Math.max(0, (now - since) / 1000), STAGE_SECONDS[stage] * 0.95);
  const done = before + inStage;
  const minutesLeft = Math.max(1, Math.ceil((total - done) / 60));
  const mb = stage === "download" && p?.stage === "download" ? { got: p.mb, total: p.totalMb } : null;
  return { active: true as const, stage, step: index + 1, steps: STAGE_ORDER.length, percent: Math.round((done / total) * 100), minutesLeft, mb };
}

function UpdateProgressBar({ stats, now }: { stats: PosStats; now: number }) {
  const { t } = useAdminStrings();
  const state = updateState(stats, now);
  if (!state) return null;
  if (!state.active) {
    const p = state.finished;
    if (now - p.at > 30 * 60_000) return null;
    const label = p.stage === "done" ? `${t.posProgressDone} ${p.to ?? ""}` : p.stage === "current" ? t.posUpToDate : `${t.posUpdateProblem}: ${p.error ?? ""}`;
    return <p className={p.stage === "failed" ? "mt-2 font-semibold text-gold" : "mt-2 font-semibold text-ink"}>{label}</p>;
  }
  const labels: Record<ActiveStage, string> = {
    wait: t.posProgressWait,
    download: t.posProgressDownload,
    install: t.posProgressInstall,
    start: t.posProgressStart,
  };
  return (
    <div className="mt-3 w-full" role="status">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold text-ink">
          {state.step}/{state.steps} · {labels[state.stage]}
        </p>
        <p className="tabular-nums text-muted">
          {state.mb?.got !== undefined && (
            <span className="font-semibold text-ink">
              {state.mb.got.toFixed(1)}
              {state.mb.total ? ` / ${state.mb.total.toFixed(1)}` : ""} MB ·{" "}
            </span>
          )}
          {t.posProgressAbout} {state.minutesLeft} {t.posProgressMinLeft}
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="h-full rounded-full bg-gold transition-[width] duration-700 ease-out" style={{ width: `${state.percent}%` }} />
      </div>
    </div>
  );
}

function ShopPc({ stats, now, isSuper, onRequested }: { stats: PosStats; now: number; isSuper: boolean; onRequested: () => void }) {
  const { t } = useAdminStrings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const update = stats.pc?.update;
  const active = Boolean(updateState(stats, now)?.active);
  // Nothing new to install: the PC already runs the latest release (unknown release: keep the button).
  const upToDate = Boolean(stats.latestRelease && stats.pc?.version === stats.latestRelease.version);

  const cancelUpdate = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/pos/update", { method: "DELETE" });
      setMessage(res.ok ? t.posUpdateCancelled : t.posUpdateFailed);
      if (res.ok) onRequested();
    } catch {
      setMessage(t.connectionError);
    }
    setBusy(false);
  };

  const requestUpdate = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/pos/update", { method: "POST" });
      setMessage(res.ok ? t.posUpdateRequested : t.posUpdateFailed);
      if (res.ok) onRequested();
    } catch {
      setMessage(t.connectionError);
    }
    setBusy(false);
  };

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="text-ink">
          {t.posShopPc}: <span className="font-semibold tabular-nums">{stats.pc?.version ?? "–"}</span>
        </p>
        {update && (
          <p className={update.ok ? "text-muted" : "font-semibold text-gold"}>
            {update.ok
              ? update.note
                ? t.posUpToDate
                : `${t.posUpdatedTo} ${update.to}`
              : `${t.posUpdateProblem}: ${update.error ?? ""}`}
          </p>
        )}
        {message && !stats.updateRequestedAt && <p role="status" className="font-semibold text-gold">{message}</p>}
      </div>
      {isSuper && upToDate && !active && <p className="font-semibold text-muted">{t.posNoNewUpdate}</p>}
      {isSuper && !upToDate && (
        <button
          type="button"
          onClick={requestUpdate}
          disabled={busy || active}
          className="pressable min-h-11 rounded-full border border-line px-5 font-bold text-ink hover:border-gold disabled:opacity-50"
        >
          {t.posUpdateNow}
        </button>
      )}
      {isSuper && active && (
        <button
          type="button"
          onClick={cancelUpdate}
          disabled={busy}
          className="pressable min-h-11 rounded-full border border-line px-5 font-bold text-muted hover:border-gold hover:text-ink disabled:opacity-50"
        >
          {t.posUpdateCancel}
        </button>
      )}
      <UpdateProgressBar stats={stats} now={now} />
      {stats.pc?.printers && (
        <div className="w-full text-muted">
          <p>
            {t.posReceiptPrinter}: <span className="font-semibold text-ink">{stats.pc.printers.receipt ?? t.posNoPrinter}</span>
            {" · "}
            {t.posKitchenPrinter}:{" "}
            <span className="font-semibold text-ink">{stats.pc.printers.kitchen ?? t.posSameAsReceipt}</span>
          </p>
          {stats.pc.lastPrint && (
            <p className={stats.pc.lastPrint.ok ? "" : "font-semibold text-gold"}>
              {t.posLastPrint}: {stats.pc.lastPrint.ok ? t.posPrintOk : t.posPrintFailed} · {stats.pc.lastPrint.label} ·{" "}
              {stats.pc.lastPrint.printer ?? t.posNoPrinter} · {time(Date.parse(stats.pc.lastPrint.at), t)}
              {stats.pc.lastPrint.error ? ` · ${stats.pc.lastPrint.error}` : ""}
            </p>
          )}
          {stats.pc.printers.installed.length > 0 && (
            <p className="text-xs">
              {t.posPrintersFound}: {stats.pc.printers.installed.join(", ")}
            </p>
          )}
          {stats.pc.printers.installed.length === 0 && (
            <p className="font-semibold text-gold">
              {t.posNoPrintersFound}
              {stats.pc.printerDiag && ` · ${t.posPrintService}: ${stats.pc.printerDiag.spooler}`}
              {stats.pc.printerDiag?.error ? ` · ${stats.pc.printerDiag.error}` : ""}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

type Period = PosStats["period"];

function Change({ now, before }: { now: number; before: number }) {
  const { t } = useAdminStrings();
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return (
    <span className={`text-xs font-bold ${pct >= 0 ? "text-ink" : "text-gold"}`}>
      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% <span className="font-normal text-muted">{t.posVsBefore}</span>
    </span>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl leading-none tracking-wide tabular-nums text-ink">{value}</p>
      {sub && <div className="mt-1.5">{sub}</div>}
    </div>
  );
}

function Bars({ values, labels, highlight }: { values: number[]; labels: (string | null)[]; highlight?: number }) {
  const max = Math.max(1, ...values);
  return (
    <div>
      <div className="flex h-32 items-end gap-[3px]">
        {values.map((v, i) => (
          <div
            key={i}
            title={v.toLocaleString("en-US")}
            className={`min-w-0 flex-1 rounded-t-sm ${i === highlight ? "bg-gold" : v ? "bg-accent" : "bg-line"}`}
            style={{ height: `${Math.max(v ? 6 : 2, (v / max) * 100)}%` }}
          />
        ))}
      </div>
      <div dir="ltr" className="mt-1.5 flex gap-[3px] text-[10px] text-muted">
        {labels.map((l, i) => (
          <span key={i} className="min-w-0 flex-1 text-center">{l ?? ""}</span>
        ))}
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line p-4 sm:p-5">
      <h3 className="font-display text-2xl tracking-wide text-ink">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** The restaurant's own sales, pushed by the POS on the branch PC. */
export default function PosPanel({ isSuper }: { isSuper: boolean }) {
  const { t } = useAdminStrings();
  const [stats, setStats] = useState<PosStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);
  const [period, setPeriod] = useState<Period>("today");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/pos?period=${period}`);
      if (res.status === 401) return window.location.reload();
      if (!res.ok) throw new Error();
      setStats(await res.json());
      setNow(Date.now());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [period]);

  const updating = Boolean(stats && updateState(stats, now)?.active);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => document.visibilityState === "visible" && load(), updating ? 5_000 : REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, updating]);

  if (!stats) {
    return (
      <section className="mt-10">
        <h2 className="font-display text-3xl tracking-wide text-accent">{t.posTitle}</h2>
        <p className="mt-3 text-sm text-muted">{failed ? t.posLoadFailed : t.loading}</p>
      </section>
    );
  }

  const stale = !stats.lastSync || now - stats.lastSync > STALE_AFTER_MS;
  const typeLabel: Record<string, string> = { walk_in: t.posWalkIn, dine_in: t.posDineIn, delivery: t.posDelivery, talabat: t.posTalabat };
  const c = stats.current;
  const p = stats.previous;
  const typeTotal = stats.byType.reduce((n, x) => n + x.sales, 0) || 1;
  const busiest = stats.byHour.reduce((best, v, h) => (v > stats.byHour[best] ? h : best), 0);
  const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
  const dayNumber = (day: string) => String(Number(day.slice(8)));
  const n = (v: number) => v.toLocaleString("en-US");

  return (
    <section className="mt-10 border-b border-line pb-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl tracking-wide text-accent">{t.posTitle}</h2>
{isSuper && (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span
            aria-hidden
            className={`inline-block h-2.5 w-2.5 rounded-full ${stale ? "bg-gold" : "bg-[#3fae6a]"}`}
          />
          <span className="text-ink">{stale ? t.posPcOffline : t.posPcOnline}</span>
          <span className="text-muted">
            · {stats.lastSync ? `${t.posLastSync} ${ago(stats.lastSync, now, t)}` : t.posNeverSynced}
          </span>
        </p>
        )}
      </div>

      {isSuper && <ShopPc stats={stats} now={now} isSuper={isSuper} onRequested={load} />}

      <div className="mt-6 grid grid-cols-3 gap-1 rounded-xl border border-line p-1" role="tablist">
        {(["today", "week", "month"] as const).map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={period === x}
            onClick={() => setPeriod(x)}
            className={`pressable rounded-lg py-2.5 text-sm font-bold ${period === x ? "bg-ink text-bg" : "text-muted"}`}
          >
            {x === "today" ? t.today : x === "week" ? t.pos7Days : t.pos30Days}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-line p-5">
        <p className="text-sm font-semibold text-muted">{t.posSales}</p>
        <p className="mt-1 font-display text-6xl leading-none tracking-wide tabular-nums text-ink">
          {n(c.sales)} <span className="font-sans text-base font-bold text-muted">{t.currency}</span>
        </p>
        <div className="mt-2"><Change now={c.sales} before={p.sales} /></div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.orders} value={n(c.orders)} sub={<Change now={c.orders} before={p.orders} />} />
        <Stat label={t.posAverage} value={n(c.average)} sub={<Change now={c.average} before={p.average} />} />
        <Stat label={t.posCash} value={n(c.cash)} />
        <Stat label={t.posCard} value={n(c.card)} />
        <Stat label={t.posVat} value={n(c.vat)} />
        <Stat label={t.posService} value={n(c.service)} />
        <Stat label={t.posCancelled} value={n(c.cancelled)} sub={c.cancelled ? <span className="text-xs text-muted">{money(c.cancelledValue, t)}</span> : null} />
        {c.unpaid > 0 && <Stat label={t.posUnpaid} value={n(c.unpaid)} />}
      </div>

      <div className="mt-3 rounded-2xl border border-line p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-2xl tracking-wide text-ink">{t.posTalabatSeparate}</h3>
          <span className="text-xs text-muted">{t.posTalabatNote}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
          <span className="text-sm text-muted">{t.orders}: <span className="font-semibold text-ink">{n(c.talabatOrders)}</span></span>
          <span className="font-display text-4xl leading-none tabular-nums text-ink">
            {n(c.talabatSales)} <span className="font-sans text-sm font-bold text-muted">{t.currency}</span>
          </span>
        </div>
        <div className="mt-1 text-end"><Change now={c.talabatSales} before={p.talabatSales} /></div>
      </div>

      <div className="mt-4 grid gap-4">
        <Block title={t.posByDay}>
          <Bars
            values={stats.byDay.map((d) => d.sales)}
            highlight={stats.byDay.length - 1}
            labels={stats.byDay.map((d, i) => (stats.byDay.length <= 14 || i % 3 === 0 || i === stats.byDay.length - 1 ? dayNumber(d.day) : null))}
          />
        </Block>
        <Block title={t.posBusyHours}>
          {stats.byHour[busiest] > 0 && (
            <p className="-mt-1 mb-3 text-sm text-muted">
              {t.posBusiest}: <span dir="ltr" className="font-bold text-ink">{hourLabel(busiest)}–{hourLabel((busiest + 1) % 24)}</span>
            </p>
          )}
          <Bars values={stats.byHour} labels={stats.byHour.map((_, h) => (h % 6 === 0 ? hourLabel(h) : null))} />
        </Block>

        <div className="grid gap-4 lg:grid-cols-2">
          <Block title={t.posOrderTypes}>
            {stats.byType.length === 0 ? (
              <p className="text-sm text-muted">{t.posNoSales}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {stats.byType.map((x) => (
                  <li key={x.type}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-semibold text-ink">{typeLabel[x.type] ?? x.type} <span className="font-normal text-muted">· {x.orders}</span></span>
                      <span className="tabular-nums text-ink">{n(x.sales)}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-line">
                      <div className="h-2 rounded-full bg-accent" style={{ width: `${(x.sales / typeTotal) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Block>
          <Block title={t.posByCashier}>
            {stats.byStaff.length === 0 ? (
              <p className="text-sm text-muted">{t.posNoSales}</p>
            ) : (
              <ul>
                {stats.byStaff.map((s) => (
                  <li key={s.name} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
                    <span className="font-semibold text-ink">{s.name}</span>
                    <span className="text-sm tabular-nums text-muted">{t.orders}: {s.orders} · <span className="text-ink">{n(s.sales)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>

        <Block title={t.posBestSellers}>
          {stats.topItems.length === 0 ? (
            <p className="text-sm text-muted">{t.posNoSales}</p>
          ) : (
            <ol>
              {stats.topItems.map((item, i) => (
                <li key={item.name} className="flex items-baseline gap-3 border-b border-line py-2.5 last:border-0">
                  <span className="w-5 text-sm tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{item.name}</span>
                  <span className="font-display text-xl text-gold">{item.qty}</span>
                  <span className="w-16 text-end text-sm tabular-nums text-muted">{n(item.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Block>
      </div>

      <section className="mt-10">
        <h3 className="font-display text-2xl tracking-wide text-ink">{t.posRecent}</h3>
        {stats.recent.length === 0 ? (
          <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{t.posNoSalesToday}</p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {stats.recent.map((o) => (
              <li key={`${o.createdAt}-${o.ticket}`} className={`border-b border-line py-2.5 ${o.status === "cancelled" ? "opacity-50" : ""}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-muted">
                    #{o.ticket} · {typeLabel[o.type]} · {time(o.createdAt, t)}
                    {o.staff && ` · ${o.staff}`}
                    {o.status === "cancelled" && ` · ${t.posCancelled}`}
                    {o.status !== "cancelled" && o.type !== "talabat" && !o.payment && ` · ${t.posUnpaid}`}
                  </span>
                  <span className="font-semibold tabular-nums text-ink">{money(o.total, t)}</span>
                </div>
                <p className="text-sm text-ink">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h3 className="font-display text-2xl tracking-wide text-ink">{t.posShifts}</h3>
        {stats.shifts.length === 0 ? (
          <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{t.posNoShifts}</p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {stats.shifts.map((s) => {
              const diff = s.countedCash !== null && s.expectedCash !== null ? s.countedCash - s.expectedCash : null;
              return (
                <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-3 text-sm">
                  <span className="text-muted">
                    {dayLabel(new Date(s.openedAt).toISOString().slice(0, 10), t)} {time(s.openedAt, t)}
                    {s.openedBy && ` · ${s.openedBy}`}
                  </span>
                  {s.closedAt === null ? (
                    <span className="font-semibold text-ink">{t.posShiftOpen}</span>
                  ) : (
                    <span className="tabular-nums text-ink">
                      {money((s.cashSales ?? 0) + (s.cardSales ?? 0), t)} ·{" "}
                      <span className={`font-bold ${diff === 0 ? "text-ink" : "text-gold"}`}>
                        {diff === 0 ? t.posDrawerOk : diff !== null && diff < 0 ? `${t.posShort} ${money(-diff, t)}` : `${t.posOver} ${money(diff ?? 0, t)}`}
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
