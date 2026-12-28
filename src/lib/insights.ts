import type { Row } from "@libsql/client";
import type { Localized } from "./config";
import { db, LEGACY_MINUTES } from "./db";
import { findService, type Settings } from "./settings";
import { getSettings } from "./settings-store";
import { addDays, fromMinutes, shopNow, weekday } from "./time";
import { formatPhone } from "./validate";

/** Numbers for /admin/insights. Everything is grouped in SQL, because Workers allow very little CPU time. */

export const RANGES = ["30d", "3m", "12m", "all"] as const;
export type Range = (typeof RANGES)[number];
export const isRange = (v: unknown): v is Range => RANGES.includes(v as Range);

type Count = { key: string; count: number };
export type Customer = { name: string | null; phone: string; visits: number; last: string };

export type Insights = {
  /** Past, not cancelled and not marked as a no-show. */
  visits: number;
  income: number;
  /** Same length just before; null unless bookings go back that far, or the change would be misleading. */
  previous: { visits: number; income: number } | null;
  cancelled: { customer: number; shop: number };
  noShows: number;
  customers: { total: number; returning: number };
  upcoming: { count: number; income: number };
  bucket: "day" | "week" | "month";
  /** `key` is the first date of the bucket. */
  timeline: Count[];
  /** weekday 0 = Sunday. */
  heat: { weekday: number; hour: number; count: number }[];
  services: { name: Localized; count: number; income: number }[];
  sources: Count[];
  devices: Count[];
  languages: Count[];
  reminders: Count[];
  regulars: Customer[];
  /** At least 2 visits, none lately and nothing booked. Doesn't depend on the range. */
  lapsed: Customer[];
};

/** A regular who hasn't come for this long is listed as lapsed. */
export const LAPSED_DAYS = 45;

const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
const monday = (date: string) => addDays(date, -((weekday(date) + 6) % 7));
function addMonths(date: string, n: number): string {
  const d = new Date(`${firstOfMonth(date)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

const counts = (rows: Row[]): Count[] => rows.map((r) => ({ key: String(r.key), count: Number(r.n) }));
const customers = (rows: Row[]): Customer[] =>
  rows.map((r) => ({
    name: r.name === null ? null : String(r.name),
    phone: String(r.phone),
    visits: Number(r.n),
    last: String(r.last),
  }));

/** Visits and income per service. Bookings from before prices were stored count at today's price. */
function perService(rows: Row[], settings: Settings) {
  return rows.map((r) => {
    const s = findService(settings, r.service === null ? null : String(r.service));
    return {
      name: s?.name ?? { el: "—", en: "—" },
      count: Number(r.n),
      income: Number(r.paid ?? 0) + Number(r.unpriced) * (s?.price ?? 0),
    };
  });
}
const sum = (list: { count: number; income: number }[]) => ({
  count: list.reduce((n, x) => n + x.count, 0),
  income: list.reduce((n, x) => n + x.income, 0),
});

const BOOKED = "kind = 'booking' AND status = 'active' AND no_show_at IS NULL";
/** Already started, so it counts as a visit. Takes one argument: "YYYY-MM-DD HH:MM" now. */
const DONE = `${BOOKED} AND date || ' ' || time <= ?`;
const PER_SERVICE = "SELECT service, COUNT(*) n, SUM(price) paid, SUM(price IS NULL) unpriced FROM appointments";

export async function getInsights(range: Range, at = new Date()): Promise<Insights> {
  const client = await db();
  const settings = await getSettings();
  const { date: today, minutes } = shopNow(at);
  const now = `${today} ${fromMinutes(minutes)}`;

  const oldest = await client.execute({ sql: `SELECT MIN(date) d FROM appointments WHERE ${DONE}`, args: [now] });
  const first = String(oldest.rows[0]?.d ?? today);
  let from: string;
  if (range === "30d") from = addDays(today, -29);
  else if (range === "3m") from = addDays(monday(today), -12 * 7);
  else if (range === "12m") from = addMonths(today, -11);
  else from = firstOfMonth(first);
  const bucket = range === "30d" ? "day" : range === "3m" ? "week" : "month";
  const key = {
    day: "date",
    week: "date(date, '-' || ((strftime('%w', date) + 6) % 7) || ' days')",
    month: "substr(date, 1, 7) || '-01'",
  }[bucket];
  const days = Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000) + 1;
  const previousFrom = addDays(from, -days);

  const inRange = `${DONE} AND date >= ?`;
  const args = [now, from];
  const online = `${inRange} AND source = 'online'`;
  const group = (expr: string, where = online) => ({
    sql: `SELECT ${expr} key, COUNT(*) n FROM appointments WHERE ${where} GROUP BY 1 ORDER BY n DESC`,
    args,
  });

  const res = await client.batch(
    [
      { sql: `${PER_SERVICE} WHERE ${inRange} GROUP BY service ORDER BY n DESC`, args },
      {
        sql: `${PER_SERVICE} WHERE ${BOOKED} AND date >= ? AND date < ? GROUP BY service`,
        args: [previousFrom, from],
      },
      { sql: `${PER_SERVICE} WHERE ${BOOKED} AND date || ' ' || time > ? GROUP BY service`, args: [now] },
      {
        sql: `SELECT SUM(status = 'cancelled' AND cancelled_by = 'customer') customer, SUM(status = 'cancelled') cancelled,
                SUM(status = 'active' AND no_show_at IS NOT NULL) no_shows
              FROM appointments WHERE kind = 'booking' AND date || ' ' || time <= ? AND date >= ?`,
        args,
      },
      {
        sql: `SELECT COUNT(*) total, SUM(n >= 2) returning_ FROM
              (SELECT COUNT(*) n, MAX(date) last FROM appointments WHERE ${DONE} AND phone IS NOT NULL GROUP BY phone)
              WHERE last >= ?`,
        args,
      },
      group(key, inRange),
      {
        sql: `SELECT strftime('%w', date) d, substr(time, 1, 2) h, COUNT(*) n FROM appointments
              WHERE ${inRange} GROUP BY 1, 2`,
        args,
      },
      group("source", inRange),
      group(`CASE WHEN device = 'phone' THEN os ELSE COALESCE(device, 'unknown') END`),
      group("COALESCE(lang, 'unknown')"),
      {
        sql: `SELECT SUM(telegram_lang IS NOT NULL) telegram, SUM(sms_sent_at IS NOT NULL) sms,
                SUM(instr(calendar, 'google') > 0) google, SUM(instr(calendar, 'apple') > 0) apple,
                SUM(instr(calendar, 'outlook') > 0) outlook
              FROM appointments WHERE ${inRange}`,
        args,
      },
      {
        // SQLite takes the bare "name" from the row that has MAX(date), i.e. the latest one.
        sql: `SELECT name, phone, COUNT(*) n, MAX(date) last FROM appointments WHERE ${inRange} AND phone IS NOT NULL
              GROUP BY phone HAVING n >= 2 ORDER BY n DESC, last DESC LIMIT 8`,
        args,
      },
      {
        sql: `SELECT name, phone, COUNT(*) n, MAX(date) last FROM appointments WHERE ${BOOKED} AND phone IS NOT NULL
              GROUP BY phone HAVING n >= 2 AND last < ? ORDER BY last DESC LIMIT 8`,
        args: [addDays(today, -LAPSED_DAYS)],
      },
    ],
    "read",
  );
  const [services, before, next, cancel, people, timeline, heat, sources, devices, languages, extras, regulars, lapsed] =
    res.map((r) => r.rows);

  const list = perService(services, settings);
  const total = sum(list);
  const prev = sum(perService(before, settings));

  // Empty days, weeks and months still get a (zero) column.
  const found = new Map(counts(timeline).map((c) => [c.key, c.count]));
  const filled: Count[] = [];
  for (let k = from; k <= today; k = bucket === "day" ? addDays(k, 1) : bucket === "week" ? addDays(k, 7) : addMonths(k, 1)) {
    filled.push({ key: k, count: found.get(k) ?? 0 });
  }

  const byCustomer = Number(cancel[0].customer ?? 0);
  return {
    visits: total.count,
    income: total.income,
    previous: first <= previousFrom && prev.count > 0 ? { visits: prev.count, income: prev.income } : null,
    cancelled: { customer: byCustomer, shop: Number(cancel[0].cancelled ?? 0) - byCustomer },
    noShows: Number(cancel[0].no_shows ?? 0),
    customers: { total: Number(people[0].total), returning: Number(people[0].returning_ ?? 0) },
    upcoming: sum(perService(next, settings)),
    bucket,
    timeline: filled,
    heat: heat.map((r) => ({ weekday: Number(r.d), hour: Number(r.h), count: Number(r.n) })),
    services: list,
    sources: counts(sources),
    devices: counts(devices),
    languages: counts(languages),
    reminders: ["telegram", "sms", "google", "apple", "outlook"].map((k) => ({ key: k, count: Number(extras[0][k] ?? 0) })),
    regulars: customers(regulars),
    lapsed: customers(lapsed),
  };
}

export type ExportRow = {
  date: string;
  time: string;
  minutes: number;
  service: Localized | null;
  /** Null for bookings from before prices were stored. */
  price: number | null;
  state: "done" | "upcoming" | "no_show" | "cancelled";
  name: string | null;
  phone: string | null;
  note: string | null;
  source: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  lang: string | null;
  device: string | null;
  os: string | null;
  calendar: string | null;
  telegram: boolean;
  telegramSentAt: string | null;
  smsSentAt: string | null;
};

/** Every booking between two dates, cancelled ones included. Never the cancel token or the Telegram chat. */
export async function getExport(from: string, to: string, at = new Date()): Promise<ExportRow[]> {
  const client = await db();
  const settings = await getSettings();
  const { date, minutes } = shopNow(at);
  const { rows } = await client.execute({
    sql: `SELECT *, CASE WHEN status = 'cancelled' THEN 'cancelled' WHEN no_show_at IS NOT NULL THEN 'no_show'
            WHEN date || ' ' || time <= ? THEN 'done' ELSE 'upcoming' END state
          FROM appointments WHERE kind = 'booking' AND date >= ? AND date <= ? ORDER BY date, time, created_at`,
    args: [`${date} ${fromMinutes(minutes)}`, from, to],
  });
  const text = (v: unknown) => (v == null ? null : String(v));
  return rows.map((r) => ({
    date: String(r.date),
    time: String(r.time),
    minutes: Number(r.minutes ?? LEGACY_MINUTES),
    service: findService(settings, text(r.service))?.name ?? null,
    price: r.price === null ? null : Number(r.price),
    state: String(r.state) as ExportRow["state"],
    name: text(r.name),
    phone: r.phone === null ? null : formatPhone(String(r.phone)),
    note: text(r.note),
    source: String(r.source),
    createdAt: String(r.created_at),
    cancelledAt: text(r.cancelled_at),
    cancelledBy: text(r.cancelled_by),
    lang: text(r.lang),
    device: text(r.device),
    os: text(r.os),
    calendar: text(r.calendar),
    telegram: r.telegram_lang !== null,
    telegramSentAt: text(r.reminder_sent_at),
    smsSentAt: text(r.sms_sent_at),
  }));
}
