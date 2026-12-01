import type { Metadata } from "next";
import Image from "next/image";
import {
  IconSearch,
  IconUser,
  IconClock,
  IconWifi,
  IconMinus,
  IconPlus,
  IconTrash,
  IconCash,
  IconCreditCard,
  IconPrinter,
  IconNote,
  IconPercentage,
  IconPlayerPause,
  IconToolsKitchen2,
  IconMotorbike,
  IconShoppingBag,
  IconFlame,
  IconLayoutGrid,
  IconReceipt,
  IconChartBar,
  IconSettings,
} from "@tabler/icons-react";
import { MENU, cartUnitPrice, type MenuItem } from "@/lib/menu";
import { SITE } from "@/lib/site";

// A visual-only mockup of the in-shop POS screen. Nothing here is wired up:
// buttons don't do anything and the ticket is sample data.

export const metadata: Metadata = {
  title: "POS Preview",
  robots: { index: false, follow: false },
};

const ACTIVE_CATEGORY = "noodles";
const activeCategory = MENU.find((c) => c.id === ACTIVE_CATEGORY) ?? MENU[0];

const byId = (id: string) => MENU.flatMap((c) => c.items).find((i) => i.id === id);
const pick = (ids: string[]) => ids.map(byId).filter((i): i is MenuItem => !!i);

// Sample ticket — falls back to whatever exists if an id is renamed.
const sampleItems = pick([
  "korean-beef-ramen-kimchi",
  activeCategory.items[1]?.id ?? "",
  "noodles-combo-offer",
]);
const extra = MENU.find((c) => c.id === "appetizers")?.items[0];
const drink = MENU.find((c) => c.id === "drinks")?.items[0];
const ticket = [
  { item: sampleItems[0], qty: 2, note: "No kimchi on one" },
  { item: sampleItems[1], qty: 1, note: "Extra spicy, no onion" },
  { item: extra, qty: 1 },
  { item: sampleItems[2], qty: 1, note: "Drink: Pepsi" },
  { item: drink, qty: 2 },
].filter((l): l is { item: MenuItem; qty: number; note?: string } => !!l.item);

const subtotal = ticket.reduce((s, l) => s + cartUnitPrice(l.item) * l.qty, 0);
const service = Math.round(subtotal * 0.12);
const vat = Math.round((subtotal + service) * 0.14);
const total = subtotal + service + vat;

const egp = (n: number) => n.toLocaleString("en-US");

const queue = [
  { no: 142, type: "Dine-in", where: "T4", mins: 3, status: "Cooking" },
  { no: 143, type: "Delivery", where: "Talabat", mins: 6, status: "New" },
  { no: 144, type: "Takeaway", where: "Ahmed", mins: 1, status: "Ready" },
  { no: 145, type: "Delivery", where: "WhatsApp", mins: 0, status: "New" },
];

const statusStyle: Record<string, string> = {
  New: "bg-accent text-accent-ink",
  Cooking: "bg-gold text-gold-ink",
  Ready: "bg-[oklch(70%_0.17_150)] text-bg",
};

export default function PosPreviewPage() {
  return (
    <div className="flex h-dvh min-h-[720px] min-w-[1180px] flex-col overflow-hidden bg-bg text-ink">
      {/* ---------- Top bar ---------- */}
      <header className="flex h-16 shrink-0 items-center gap-6 border-b border-line bg-surface px-5">
        <div className="flex items-center gap-3">
          <Image src="/brand/logo.jpg" alt="Fresh Noodles" width={40} height={40} className="rounded-lg" />
          <div className="leading-tight">
            <p className="font-display text-2xl tracking-wide">{SITE.name}</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Agora Mall · Register 1</p>
          </div>
        </div>

        <div className="ms-4 flex h-10 flex-1 items-center gap-2 rounded-xl border border-line bg-bg px-3 text-muted">
          <IconSearch size={18} aria-hidden />
          <span className="text-sm">Search dishes, or scan…</span>
          <kbd className="ms-auto rounded border border-line px-1.5 py-0.5 text-[11px]">F2</kbd>
        </div>

        <div className="flex items-center gap-5 text-sm text-muted">
          <span className="flex items-center gap-1.5 text-[oklch(78%_0.15_150)]">
            <IconWifi size={18} aria-hidden /> Online
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <IconClock size={18} aria-hidden /> 8:42 PM
          </span>
          <span className="flex items-center gap-2 rounded-full bg-surface-2 py-1 ps-1 pe-3 text-ink">
            <span className="grid size-7 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">MS</span>
            Mariam · Cashier
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* ---------- Side rail ---------- */}
        <nav className="flex w-20 shrink-0 flex-col items-center gap-2 border-e border-line bg-surface py-4">
          {[
            { icon: IconLayoutGrid, label: "Order", active: true },
            { icon: IconReceipt, label: "Tickets" },
            { icon: IconToolsKitchen2, label: "Kitchen" },
            { icon: IconChartBar, label: "Reports" },
          ].map(({ icon: Icon, label, active }) => (
            <span
              key={label}
              className={`flex w-16 flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold ${
                active ? "bg-accent text-accent-ink" : "text-muted"
              }`}
            >
              <Icon size={22} aria-hidden />
              {label}
            </span>
          ))}
          <span className="mt-auto flex w-16 flex-col items-center gap-1 py-2.5 text-[11px] font-semibold text-muted">
            <IconSettings size={22} aria-hidden />
            Settings
          </span>
        </nav>

        {/* ---------- Menu area ---------- */}
        <section className="flex min-w-0 flex-1 flex-col">
          {/* Live order strip */}
          <div className="flex shrink-0 items-center gap-3 overflow-hidden border-b border-line px-5 py-3">
            <p className="font-display text-lg tracking-wide whitespace-nowrap text-muted">Open orders</p>
            {queue.map((q) => (
              <span key={q.no} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-sm">
                <span className="font-semibold tabular-nums">#{q.no}</span>
                <span className="text-muted">{q.where}</span>
                <span className="tabular-nums text-muted">{q.mins}m</span>
                <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase ${statusStyle[q.status]}`}>
                  {q.status}
                </span>
              </span>
            ))}
          </div>

          {/* Category tabs */}
          <div className="flex shrink-0 gap-2 overflow-hidden px-5 pt-4">
            {MENU.map((c) => {
              const active = c.id === activeCategory.id;
              return (
                <span
                  key={c.id}
                  className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold ${
                    active ? "bg-ink text-bg" : "border border-line bg-surface text-muted"
                  }`}
                >
                  {c.title}
                  <span className={`ms-2 tabular-nums ${active ? "text-bg/60" : "text-muted/60"}`}>{c.items.length}</span>
                </span>
              );
            })}
          </div>

          {/* Item grid */}
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3 overflow-y-auto p-5">
            {activeCategory.items.map((item, i) => {
              const inTicket = i === 1;
              return (
                <div
                  key={item.id}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-surface ${
                    inTicket ? "border-accent ring-2 ring-accent/40" : "border-line"
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-surface-2">
                    {item.image ? (
                      <Image src={item.image} alt="" fill sizes="220px" className="object-cover" />
                    ) : (
                      <div className="grid h-full place-items-center font-display text-4xl text-line">FN</div>
                    )}
                    {item.spicy && (
                      <span className="absolute start-2 top-2 flex items-center rounded-md bg-bg/80 px-1.5 py-0.5 text-accent">
                        {Array.from({ length: item.spicy }).map((_, k) => (
                          <IconFlame key={k} size={14} aria-hidden />
                        ))}
                      </span>
                    )}
                    {inTicket && (
                      <span className="absolute end-2 top-2 grid size-7 place-items-center rounded-full bg-accent text-sm font-bold text-accent-ink">
                        1
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <p className="line-clamp-2 text-sm font-semibold leading-snug">{item.name}</p>
                    <p className="mt-auto flex items-baseline gap-1.5">
                      <span className="text-lg font-bold tabular-nums text-gold">{egp(cartUnitPrice(item))}</span>
                      <span className="text-xs text-muted">EGP</span>
                      {item.options && (
                        <span className="ms-auto rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
                          Options
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ---------- Ticket ---------- */}
        <aside className="flex w-[400px] shrink-0 flex-col border-s border-line bg-surface">
          <div className="shrink-0 border-b border-line p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-display text-3xl leading-none tracking-wide">Order #146</p>
                <p className="mt-1 text-xs text-muted">Opened 8:39 PM · 3 min</p>
              </div>
              <span className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm text-muted">
                <IconUser size={16} aria-hidden /> Walk-in
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-bg p-1 text-sm font-semibold">
              {[
                { icon: IconToolsKitchen2, label: "Dine-in", active: true },
                { icon: IconShoppingBag, label: "Takeaway" },
                { icon: IconMotorbike, label: "Delivery" },
              ].map(({ icon: Icon, label, active }) => (
                <span
                  key={label}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                    active ? "bg-surface-2 text-ink" : "text-muted"
                  }`}
                >
                  <Icon size={16} aria-hidden /> {label}
                </span>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">
              Table <span className="font-semibold text-ink">T7</span> · 3 guests
            </p>
          </div>

          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {ticket.map(({ item, qty, note }, i) => (
              <li key={item.id} className={`flex gap-3 px-4 py-3 ${i === 1 ? "bg-surface-2" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.name}</p>
                  {note && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-gold">
                      <IconNote size={12} aria-hidden /> {note}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs tabular-nums text-muted">{egp(cartUnitPrice(item))} each</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="font-semibold tabular-nums">{egp(cartUnitPrice(item) * qty)}</p>
                  <div className="flex items-center gap-1">
                    {i === 1 && (
                      <span className="me-1 grid size-7 place-items-center rounded-lg text-accent">
                        <IconTrash size={16} aria-hidden />
                      </span>
                    )}
                    <span className="grid size-7 place-items-center rounded-lg border border-line text-muted">
                      <IconMinus size={14} aria-hidden />
                    </span>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{qty}</span>
                    <span className="grid size-7 place-items-center rounded-lg border border-line text-muted">
                      <IconPlus size={14} aria-hidden />
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="shrink-0 border-t border-line p-4">
            <div className="mb-3 grid grid-cols-3 gap-2 text-xs font-semibold text-muted">
              {[
                { icon: IconPercentage, label: "Discount" },
                { icon: IconNote, label: "Note" },
                { icon: IconPlayerPause, label: "Hold" },
              ].map(({ icon: Icon, label }) => (
                <span key={label} className="flex items-center justify-center gap-1.5 rounded-lg border border-line py-2">
                  <Icon size={15} aria-hidden /> {label}
                </span>
              ))}
            </div>

            <dl className="space-y-1.5 text-sm">
              {[
                ["Subtotal", subtotal],
                ["Service 12%", service],
                ["VAT 14%", vat],
              ].map(([label, v]) => (
                <div key={label} className="flex justify-between text-muted">
                  <dt>{label}</dt>
                  <dd className="tabular-nums">{egp(v as number)}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between border-t border-dashed border-line pt-2">
                <dt className="font-display text-2xl tracking-wide">Total</dt>
                <dd className="font-display text-4xl tabular-nums text-gold">
                  {egp(total)} <span className="text-lg text-muted">EGP</span>
                </dd>
              </div>
            </dl>

            <div className="mt-4 grid grid-cols-[auto_1fr_1fr] gap-2">
              <span className="grid size-14 place-items-center rounded-xl border border-line text-muted">
                <IconPrinter size={22} aria-hidden />
              </span>
              <span className="flex items-center justify-center gap-2 rounded-xl bg-surface-2 text-sm font-semibold">
                <IconCreditCard size={20} aria-hidden /> Card
              </span>
              <span className="flex items-center justify-center gap-2 rounded-xl bg-accent text-base font-bold text-accent-ink">
                <IconCash size={22} aria-hidden /> Cash
              </span>
            </div>
            <span className="mt-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-gold font-display text-xl tracking-wider text-gold-ink">
              <IconToolsKitchen2 size={20} aria-hidden /> Send to kitchen
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
