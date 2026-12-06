"use client";

import { useEffect, useState } from "react";
import type { DailyReport } from "@/lib/analytics/pos";
import { useAdminStrings } from "./AdminFrame";

type DayRow = { day: string; sales: number; orders: number };

const n = (v: number) => v.toLocaleString("en-US");

/**
 * End-of-day reports: each finished day gets its own report automatically
 * (it appears after midnight Cairo time). Pick a day to read it in full.
 */
export default function ReportsPanel() {
  const { t } = useAdminStrings();
  const [days, setDays] = useState<DayRow[] | null>(null);
  const [open, setOpen] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/admin/pos/report")
      .then((r) => (r.status === 401 ? window.location.reload() : r.json()))
      .then((d) => d && setDays(d.days ?? []))
      .catch(() => setFailed(true));
  }, []);

  const label = (day: string, long = false) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(t.locale, {
      weekday: long ? "long" : "short",
      day: "numeric",
      month: long ? "long" : "short",
      year: long ? "numeric" : undefined,
      timeZone: "UTC",
    });
  const time = (at: number) =>
    new Date(at).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });

  const show = async (day: string) => {
    setLoading(day);
    const res = await fetch(`/api/admin/pos/report?day=${day}`).catch(() => null);
    setLoading(null);
    if (res?.ok) {
      setOpen(await res.json());
      window.scrollTo({ top: 0 });
    }
  };

  if (open) {
    const s = open.summary;
    const avg = s.orders ? Math.round(s.sales / s.orders) : 0;
    const items = Object.entries(s.items).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
    const staff = Object.entries(s.staff).sort((a, b) => b[1].sales - a[1].sales);
    const types = Object.entries(s.byType).sort((a, b) => b[1].total - a[1].total);
    const typeName: Record<string, string> = { walk_in: t.posWalkIn, dine_in: t.posDineIn, delivery: t.posDelivery, talabat: t.posTalabat };
    const peak = Math.max(1, ...s.byHour);
    const hours = s.byHour.map((v, h) => ({ v, h })).filter((x) => x.v > 0);
    const kpi = (labelText: string, value: string, strong = false) => (
      <div className="rounded-xl border border-line bg-surface px-4 py-3">
        <p className="text-xs font-semibold text-muted">{labelText}</p>
        <p className={`mt-1 font-display leading-none tabular-nums ${strong ? "text-4xl text-gold" : "text-3xl text-ink"}`}>{value}</p>
      </div>
    );

    return (
      <section className="mt-6">
        <button type="button" onClick={() => setOpen(null)} className="sweep-link text-sm font-semibold text-muted">
          ← {t.reportsAll}
        </button>
        <p className="mt-4 text-sm font-semibold text-muted">{t.reportTitle}</p>
        <h2 className="font-display text-3xl tracking-wide text-accent">{label(open.day, true)}</h2>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpi(t.posSales, `${n(s.sales)} ${t.currency}`, true)}
          {kpi(t.posOrders, n(s.orders))}
          {kpi(t.reportAvg, `${n(avg)}`)}
          {kpi(t.posCash, n(s.cash))}
          {kpi(t.posCard, n(s.card))}
          {kpi(t.reportVat, n(s.vat))}
          {kpi(t.reportService, n(s.service))}
          {kpi(t.posTalabat, `${s.talabatOrders} · ${n(s.talabatSales)}`)}
          {kpi(t.reportTipsCash, n(s.tipsCash ?? 0))}
          {kpi(t.reportTipsCard, n(s.tipsCard ?? 0))}
        </div>

        {(s.unpaid > 0 || s.cancelled > 0) && (
          <p className="mt-4 rounded-xl border border-gold px-4 py-3 text-sm font-semibold text-gold">
            {s.unpaid > 0 && `${s.unpaid} ${t.reportUnpaid}`}
            {s.unpaid > 0 && s.cancelled > 0 && " · "}
            {s.cancelled > 0 && `${s.cancelled} ${t.reportCancelled} (${n(s.cancelledValue)} ${t.currency})`}
          </p>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <section>
            <h3 className="font-display text-2xl tracking-wide text-ink">{t.reportBestSellers}</h3>
            <ol className="mt-2 border-t border-line">
              {items.map(([name, v], i) => (
                <li key={name} className="flex items-baseline gap-3 border-b border-line py-2.5 text-sm">
                  <span className="w-5 tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 text-ink">{name}</span>
                  <span className="font-semibold tabular-nums text-gold">×{v.qty}</span>
                  <span className="w-20 text-end tabular-nums text-muted">{n(v.revenue)}</span>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h3 className="font-display text-2xl tracking-wide text-ink">{t.reportByType}</h3>
            <ul className="mt-2 border-t border-line">
              {types.map(([type, v]) => (
                <li key={type} className="flex justify-between border-b border-line py-2.5 text-sm">
                  <span className="text-ink">
                    {typeName[type] ?? type} · {v.count}
                  </span>
                  <span className="tabular-nums text-ink">{n(v.total)}</span>
                </li>
              ))}
            </ul>

            <h3 className="mt-6 font-display text-2xl tracking-wide text-ink">{t.reportCashiers}</h3>
            <ul className="mt-2 border-t border-line">
              {staff.map(([name, v]) => (
                <li key={name} className="flex justify-between border-b border-line py-2.5 text-sm">
                  <span className="text-ink">
                    {name} · {v.orders}
                  </span>
                  <span className="tabular-nums text-ink">{n(v.sales)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {hours.length > 0 && (
          <section className="mt-8">
            <h3 className="font-display text-2xl tracking-wide text-ink">{t.reportHours}</h3>
            <ul className="mt-3 grid gap-1.5">
              {hours.map(({ v, h }) => (
                <li key={h} className="grid grid-cols-[3.5rem_1fr_4.5rem] items-center gap-3 text-sm">
                  <span className="tabular-nums text-muted">{`${h % 12 || 12}${h < 12 ? "am" : "pm"}`}</span>
                  <span className="h-3 rounded-full bg-gold/80" style={{ width: `${Math.max(4, (v / peak) * 100)}%` }} />
                  <span className="text-end tabular-nums text-ink">{n(v)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {open.shifts.length > 0 && (
          <section className="mt-8 pb-10">
            <h3 className="font-display text-2xl tracking-wide text-ink">{t.reportShifts}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {open.shifts.map((sh) => {
                const diff = sh.countedCash != null && sh.expectedCash != null ? sh.countedCash - sh.expectedCash : null;
                return (
                  <div key={sh.id} className="rounded-xl border border-line bg-surface p-4 text-sm">
                    <p className="font-semibold text-ink">
                      {time(sh.openedAt)} → {sh.closedAt ? time(sh.closedAt) : t.reportStillOpen}
                    </p>
                    <p className="text-muted">
                      {sh.openedBy ?? "–"}
                      {sh.closedBy ? ` → ${sh.closedBy}` : ""}
                    </p>
                    <dl className="mt-3 grid grid-cols-2 gap-y-1 tabular-nums">
                      <dt className="text-muted">{t.reportOpening}</dt>
                      <dd className="text-end">{n(sh.openingCash)}</dd>
                      <dt className="text-muted">{t.reportExpected}</dt>
                      <dd className="text-end">{sh.expectedCash != null ? n(sh.expectedCash) : "–"}</dd>
                      <dt className="text-muted">{t.reportCounted}</dt>
                      <dd className="text-end">{sh.countedCash != null ? n(sh.countedCash) : "–"}</dd>
                      <dt className="font-semibold text-ink">{t.reportDifference}</dt>
                      <dd className={`text-end font-semibold ${diff === 0 ? "text-ink" : "text-gold"}`}>
                        {diff === null ? "–" : diff === 0 ? "0" : `${diff > 0 ? "+" : "−"}${n(Math.abs(diff))}`}
                      </dd>
                    </dl>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </section>
    );
  }

  return (
    <section className="mt-10 pb-10">
      <h2 className="font-display text-3xl tracking-wide text-accent">{t.reportsTitle}</h2>
      <p className="mt-1 text-sm text-muted">{t.reportsNote}</p>
      {failed ? (
        <p className="mt-4 text-sm text-gold">{t.posLoadFailed}</p>
      ) : !days ? (
        <p className="mt-4 text-sm text-muted">{t.loading}</p>
      ) : days.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{t.reportsNone}</p>
      ) : (
        <ul className="mt-4 border-t border-line">
          {days.map((d) => (
            <li key={d.day}>
              <button
                type="button"
                onClick={() => show(d.day)}
                className="pressable flex w-full items-baseline gap-4 border-b border-line py-3.5 text-start hover:text-gold"
              >
                <span className="flex-1 font-semibold text-ink">{label(d.day)}</span>
                <span className="text-sm text-muted">
                  {d.orders} {t.posOrders}
                </span>
                <span className="w-28 text-end font-display text-2xl tabular-nums text-ink">
                  {loading === d.day ? "…" : n(d.sales)}
                </span>
                <span aria-hidden className="text-muted">→</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
