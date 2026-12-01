"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminStrings } from "@/lib/admin-i18n";
import type { PosStats } from "@/lib/analytics/pos";
import { useAdminStrings } from "./AdminFrame";

const REFRESH_MS = 30_000;
const STALE_AFTER_MS = 10 * 60_000;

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

function Figure({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`tabular-nums text-ink ${big ? "font-display text-3xl tracking-wide" : "text-lg font-semibold"}`}>{value}</dd>
    </div>
  );
}

function ShopPc({ stats, isSuper, onRequested }: { stats: PosStats; isSuper: boolean; onRequested: () => void }) {
  const { t } = useAdminStrings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const update = stats.pc?.update;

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
        {stats.updateRequestedAt && <p className="text-muted">{t.posUpdateWaiting}</p>}
        {message && <p role="status" className="font-semibold text-gold">{message}</p>}
      </div>
      {isSuper && (
        <button
          type="button"
          onClick={requestUpdate}
          disabled={busy || Boolean(stats.updateRequestedAt)}
          className="pressable min-h-11 rounded-full border border-line px-5 font-bold text-ink hover:border-gold disabled:opacity-50"
        >
          {t.posUpdateNow}
        </button>
      )}
    </div>
  );
}

/** The restaurant's own sales, pushed by the POS on the branch PC. */
export default function PosPanel({ isSuper }: { isSuper: boolean }) {
  const { t } = useAdminStrings();
  const [stats, setStats] = useState<PosStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/pos");
      if (res.status === 401) return window.location.reload();
      if (!res.ok) throw new Error();
      setStats(await res.json());
      setNow(Date.now());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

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

  return (
    <section className="mt-10 border-b border-line pb-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl tracking-wide text-accent">{t.posTitle}</h2>
        <p className={`text-sm font-semibold ${stale ? "text-gold" : "text-muted"}`}>
          {stats.lastSync ? `${t.posLastSync} ${ago(stats.lastSync, now, t)}` : t.posNeverSynced}
          {stale && stats.lastSync ? ` · ${t.posStale}` : ""}
        </p>
      </div>

      <ShopPc stats={stats} isSuper={isSuper} onRequested={load} />

      <div className="mt-6 grid gap-10 sm:grid-cols-2">
        <section>
          <h3 className="font-display text-2xl tracking-wide text-ink">{t.today}</h3>
          <dl className="mt-3 border-t border-line">
            <Figure label={t.posSales} value={money(stats.today.sales, t)} big />
            <Figure label={t.orders} value={stats.today.orders.toLocaleString("en-US")} />
            <Figure label={t.posCash} value={money(stats.today.cash, t)} />
            <Figure label={t.posCard} value={money(stats.today.card, t)} />
            {Object.entries(stats.today.byType).map(([type, v]) => (
              <Figure key={type} label={`${typeLabel[type] ?? type} · ${v.count}`} value={money(v.total, t)} />
            ))}
            {stats.today.cancelled > 0 && <Figure label={t.posCancelled} value={String(stats.today.cancelled)} />}
          </dl>
        </section>
        <section>
          <h3 className="font-display text-2xl tracking-wide text-ink">{t.posLast7}</h3>
          <dl className="mt-3 border-t border-line">
            <Figure label={t.posSales} value={money(stats.week.sales, t)} big />
            <Figure label={t.orders} value={stats.week.orders.toLocaleString("en-US")} />
          </dl>
          <ul className="mt-2">
            {stats.days.map((d) => (
              <li key={d.day} className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm">
                <span className="text-muted">{dayLabel(d.day, t)}</span>
                <span className="tabular-nums text-ink">
                  {d.orders} · {money(d.sales, t)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <h3 className="font-display text-2xl tracking-wide text-ink">{t.posBestToday}</h3>
          {stats.today.top.length === 0 ? (
            <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{t.posNoSales}</p>
          ) : (
            <ol className="mt-3 border-t border-line">
              {stats.today.top.map((item, i) => (
                <li key={item.name} className="flex items-baseline gap-3 border-b border-line py-2.5">
                  <span className="w-6 text-sm tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 text-ink">{item.name}</span>
                  <span className="font-semibold tabular-nums text-gold">{item.qty}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section>
          <h3 className="font-display text-2xl tracking-wide text-ink">{t.posRecent}</h3>
          {stats.recent.length === 0 ? (
            <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{t.posNoSales}</p>
          ) : (
            <ul className="mt-3 border-t border-line">
              {stats.recent.map((o) => (
                <li key={`${o.createdAt}-${o.ticket}`} className={`border-b border-line py-2.5 ${o.status === "cancelled" ? "opacity-50" : ""}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-muted">
                      #{o.ticket} · {typeLabel[o.type]} · {time(o.createdAt, t)}
                      {o.status === "cancelled" && ` · ${t.posCancelled}`}
                    </span>
                    <span className="font-semibold tabular-nums text-ink">{money(o.total, t)}</span>
                  </div>
                  <p className="text-sm text-ink">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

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
