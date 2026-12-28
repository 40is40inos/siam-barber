"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { useLang } from "@/components/LangProvider";
import { LangToggle } from "@/components/LangToggle";
import { adminDict } from "@/lib/admin-i18n";
import { bookingsCsv } from "@/lib/csv";
import type { Lang } from "@/lib/config";
import { fmtDate, price } from "@/lib/i18n";
import type { Customer, ExportRow, Insights, Range } from "@/lib/insights";
import { formatPhone } from "@/lib/validate";

const RANGES: Range[] = ["30d", "3m", "12m", "all"];
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first

const euros = (n: number, lang: Lang) => price(Math.round(n), lang);
const percent = (n: number, of: number) => `${of ? Math.round((n / of) * 100) : 0}%`;
const shortDay = (d: string, lang: Lang) => fmtDate(d, lang, { day: "numeric", month: "short" }).replace(/\./g, "");

type Labels = (typeof adminDict)["el"]["insights"];

export function InsightsApp() {
  const { lang } = useLang();
  const a = adminDict[lang];
  const t = a.insights;
  const router = useRouter();
  const [range, setRange] = useState<Range>("30d");
  const [loaded, setLoaded] = useState<{ range: Range; data: Insights } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/insights?range=${range}`, { cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) return router.replace("/admin");
        if (!res.ok) throw new Error(String(res.status));
        const { insights } = await res.json();
        if (!alive) return;
        setLoaded({ range, data: insights });
        setFailed(false);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [range, router]);

  const data = loaded?.data;
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-5">
        <BrandMark />
        <div className="flex items-center gap-1.5 sm:gap-2">
          <LangToggle />
          <Link href="/admin" aria-label={t.back} className="btn btn--ghost h-9 whitespace-nowrap px-3 text-sm sm:px-4">
            ←<span className="hidden sm:inline">{t.back}</span>
          </Link>
        </div>
      </header>

      <h1 className="font-display text-2xl font-bold tracking-tight">{t.title}</h1>
      {data && <p className="mt-1 text-muted">{t.upcoming(data.upcoming.count, euros(data.upcoming.income, lang))}</p>}

      <Export t={t} lang={lang} />

      <div className="my-5 flex w-fit rounded-full bg-surface p-1 text-sm font-semibold shadow-[inset_0_0_0_1px_var(--line)]" role="group" aria-label={t.period}>
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => setRange(r)}
            className={`h-9 rounded-full px-3 transition-colors duration-150 sm:px-4 ${range === r ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
          >
            {t.ranges[r]}
          </button>
        ))}
      </div>

      {failed && (
        <p className="mb-5 text-accent" role="alert">
          {t.failed}
        </p>
      )}
      {!data && !failed && <p className="text-muted">{a.loading}</p>}
      {data && (
        <div className={`flex flex-col gap-5 transition-opacity duration-150 ${loaded.range !== range ? "opacity-50" : ""}`}>
          <Tiles data={data} t={t} lang={lang} />
          {data.visits === 0 ? (
            <Card title={t.emptyTitle} hint={t.empty} />
          ) : (
            <>
              <Timeline data={data} t={t} lang={lang} />
              <Heat data={data} t={t} days={a.weekdaysLong} />
              <Card title={t.services} hint={t.servicesHint}>
                <Bars rows={data.services.map((s) => ({ label: s.name[lang], detail: euros(s.income, lang), count: s.count }))} />
              </Card>
              <div className="grid gap-5 sm:grid-cols-2">
                <Shares title={t.sources} rows={data.sources} labels={t.names} />
                <Shares title={t.languages} hint={t.onlineOnly} rows={data.languages} labels={t.names} />
                <Shares title={t.devices} hint={t.onlineOnly} rows={data.devices} labels={t.names} />
                <Card title={t.reminders} hint={t.remindersHint}>
                  <Bars rows={data.reminders.map((r) => ({ label: t.names[r.key] ?? r.key, detail: percent(r.count, data.visits), count: r.count }))} max={data.visits} />
                </Card>
              </div>
              <Card title={t.regulars} hint={t.regularsHint}>
                <People list={data.regulars} empty={t.noRegulars} t={t} lang={lang} />
              </Card>
            </>
          )}
          <Card title={t.lapsed} hint={t.lapsedHint}>
            <People list={data.lapsed} empty={t.noLapsed} t={t} lang={lang} />
          </Card>
        </div>
      )}
    </main>
  );
}

/** Asks for two dates and saves every booking between them as a CSV file. */
function Export({ t, lang }: { t: Labels; lang: Lang }) {
  const x = t.export;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<number | "failed" | null>(null);

  async function download(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/admin/export?from=${from}&to=${to}`, { cache: "no-store" });
      if (res.status === 401) return router.replace("/admin");
      if (!res.ok) throw new Error(String(res.status));
      const { rows }: { rows: ExportRow[] } = await res.json();
      if (rows.length) {
        const url = URL.createObjectURL(new Blob([bookingsCsv(rows, t, lang)], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `siam-barber_${from}_${to}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000); // Safari still reads it after the click
      }
      setResult(rows.length);
    } catch {
      setResult("failed");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "h-11 w-full min-w-0 rounded-xl bg-bg px-3.5 text-base text-ink outline-none [color-scheme:dark] focus:shadow-[inset_0_0_0_1px_var(--accent)]";
  return (
    <div className="mt-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="btn btn--ghost h-10 px-4 text-sm">
        {x.open}
      </button>
      {open && (
        <form onSubmit={download} className="mt-3 rounded-[24px] bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)] sm:p-6">
          <p className="text-sm text-muted">{x.hint}</p>
          <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label className="flex min-w-0 flex-col gap-2 text-sm">
              {x.from}
              <input type="date" required value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={field} />
            </label>
            <label className="flex min-w-0 flex-col gap-2 text-sm">
              {x.to}
              <input type="date" required value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={field} />
            </label>
            <button type="submit" disabled={busy} className="btn btn--primary col-span-2 h-11 px-5 text-sm disabled:opacity-60 sm:col-span-1">
              {x.download}
            </button>
          </div>
          <p role="status" className={`text-sm ${result === null ? "" : "mt-3"} ${result === "failed" ? "text-accent" : "text-muted"}`}>
            {result === "failed" ? x.failed : result === 0 ? x.empty : result && x.done(result)}
          </p>
        </form>
      )}
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-[24px] bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)] sm:p-6">
      <h2 className="font-display text-lg font-bold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
}

function Tiles({ data, t, lang }: { data: Insights; t: Labels; lang: Lang }) {
  const cancelled = data.cancelled.customer + data.cancelled.shop;
  const change = (now: number, before?: number) => {
    if (!before) return null;
    const p = Math.round((now / before - 1) * 100);
    return t.change(`${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`);
  };
  const tiles = [
    { label: t.visits, value: String(data.visits), note: change(data.visits, data.previous?.visits) ?? t.visitsNote },
    { label: t.income, value: euros(data.income, lang), note: change(data.income, data.previous?.income) ?? t.incomeNote },
    {
      label: t.customers,
      value: String(data.customers.total),
      note: t.returning(percent(data.customers.returning, data.customers.total)),
    },
    {
      label: t.cancellations,
      value: percent(cancelled, cancelled + data.visits + data.noShows),
      note: t.cancelledBy(data.cancelled.customer, data.cancelled.shop),
    },
    { label: t.noShows, value: percent(data.noShows, data.visits + data.noShows), note: t.visitsCount(data.noShows) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {tiles.map((x) => (
        <div key={x.label} className="rounded-[20px] bg-surface p-4 first:col-span-2 sm:first:col-span-1 shadow-[inset_0_0_0_1px_var(--line)]">
          <dt className="text-sm text-muted">{x.label}</dt>
          <dd className="mt-1 text-3xl font-semibold tracking-tight sm:text-2xl">{x.value}</dd>
          <dd className="mt-1 text-xs leading-relaxed text-muted">{x.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function Timeline({ data, t, lang }: { data: Insights; t: Labels; lang: Lang }) {
  const [active, setActive] = useState<number | null>(null);
  const { timeline, bucket } = data;
  const max = Math.max(...timeline.map((x) => x.count));
  const name = (k: string) =>
    bucket === "month"
      ? fmtDate(k, lang, { month: "short", year: "numeric" }).replace(/\./g, "")
      : bucket === "week"
        ? t.weekOf(shortDay(k, lang))
        : fmtDate(k, lang, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
  // Without a pointed-at column, the readout names the best one.
  const shown = timeline[active !== null && active < timeline.length ? active : timeline.findIndex((x) => x.count === max)];
  return (
    <Card title={t.timeline[bucket]} hint={bucket === "day" ? undefined : t.timelineHint}>
      <p className="mb-3 text-sm" aria-live="polite">
        <span className="font-semibold">{t.visitsCount(shown.count)}</span>{" "}
        <span className="text-muted">
          · {name(shown.key)}
          {active === null && ` (${t.best})`}
        </span>
      </p>
      <div className="flex h-36 border-b border-line-strong" onPointerLeave={() => setActive(null)}>
        {timeline.map((x, i) => (
          <button
            key={x.key}
            type="button"
            aria-label={`${name(x.key)}: ${t.visitsCount(x.count)}`}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onClick={() => setActive(i)}
            className="flex min-w-0 flex-1 items-end justify-center px-px"
          >
            <span
              className={`w-full max-w-6 rounded-t bg-accent transition-opacity duration-150 ${active !== null && active !== i ? "opacity-50" : ""}`}
              style={{ height: `${(x.count / max) * 100}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span>{name(timeline[0].key)}</span>
        {timeline.length > 1 && <span>{name(timeline[timeline.length - 1].key)}</span>}
      </div>
    </Card>
  );
}

/** Weekday × hour, as a real table: the numbers are in the cells, the color only helps the eye. */
function Heat({ data, t, days }: { data: Insights; t: Labels; days: readonly string[] }) {
  const hours = data.heat.map((h) => h.hour);
  const first = Math.min(...hours);
  const cols = Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => first + i);
  const max = Math.max(...data.heat.map((h) => h.count));
  const at = new Map(data.heat.map((h) => [`${h.weekday}-${h.hour}`, h.count]));
  return (
    <Card title={t.heat} hint={t.heatHint}>
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs tabular">
        <thead>
          <tr className="text-muted">
            <th className="w-9 sm:w-24">
              <span className="sr-only">{t.day}</span>
            </th>
            {cols.map((h) => (
              <th key={h} scope="col" className="pb-1 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEK.map((d, i) => (
            <tr key={d}>
              <th scope="row" className="pr-1 text-left font-normal text-muted">
                <span className="sm:hidden">{days[i].slice(0, 3)}</span>
                <span className="hidden sm:inline">{days[i]}</span>
              </th>
              {cols.map((h) => {
                const n = at.get(`${d}-${h}`) ?? 0;
                const share = n / max;
                return (
                  <td
                    key={h}
                    className={`h-8 rounded-md ${share > 0.55 ? "text-accent-ink" : "text-ink"}`}
                    style={{ background: n ? `color-mix(in oklab, var(--accent) ${Math.round(15 + share * 85)}%, var(--surface))` : "var(--surface-2)" }}
                  >
                    {n || ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Bars({ rows, max }: { rows: { label: string; detail: string; count: number }[]; max?: number }) {
  const top = max ?? Math.max(...rows.map((r) => r.count));
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              {r.label} <span className="text-muted">· {r.detail}</span>
            </span>
            <span className="font-semibold tabular">{r.count}</span>
          </div>
          <div className="mt-1.5 h-2 rounded-r bg-surface-2">
            <div className="h-full rounded-r bg-accent" style={{ width: `${top ? (r.count / top) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Shares({ title, hint, rows, labels }: { title: string; hint?: string; rows: { key: string; count: number }[]; labels: Record<string, string> }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <Card title={title} hint={hint}>
      {rows.length ? (
        <Bars rows={rows.map((r) => ({ label: labels[r.key] ?? r.key, detail: percent(r.count, total), count: r.count }))} max={total} />
      ) : (
        <p className="text-sm text-muted">—</p>
      )}
    </Card>
  );
}

function People({ list, empty, t, lang }: { list: Customer[]; empty: string; t: Labels; lang: Lang }) {
  if (!list.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {list.map((c) => (
        <li key={c.phone} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{c.name ?? "—"}</span>
            <a href={`tel:${c.phone}`} className="text-sm text-muted link-draw tabular hover:text-ink">
              {formatPhone(c.phone)}
            </a>
          </span>
          <span className="shrink-0 text-right text-sm">
            <span className="block font-semibold">{t.visitsCount(c.visits)}</span>
            <span className="text-muted">{t.last(fmtDate(c.last, lang, { day: "numeric", month: "short", year: "numeric" }))}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
