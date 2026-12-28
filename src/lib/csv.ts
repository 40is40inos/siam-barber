import type { adminDict } from "./admin-i18n";
import { shop, type Lang } from "./config";
import type { ExportRow } from "./insights";

const OS: Record<string, string> = {
  iphone: "iPhone",
  ipad: "iPad",
  android: "Android",
  windows: "Windows",
  mac: "Mac",
  linux: "Linux",
};

// "sv-SE" writes dates as 2026-12-28 14:05, which spreadsheets recognise.
const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: shop.timeZone, dateStyle: "short", timeStyle: "short" });

function cell(value: string | number | null): string {
  let s = value === null ? "" : String(value);
  // Customers type names and notes: a leading = + - @ would run as a formula in a spreadsheet.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Semicolons, decimal commas and a BOM: what Excel expects on a computer with Greek settings. */
export function bookingsCsv(rows: ExportRow[], t: (typeof adminDict)["el"]["insights"], lang: Lang): string {
  const x = t.export;
  const when = (iso: string | null) => (iso ? stamp.format(new Date(iso)) : null);
  const name = (key: string | null) => (key === null ? null : (t.names[key] ?? key));
  const lines = rows.map((r) => [
    r.date,
    r.time,
    r.minutes,
    r.service?.[lang] ?? null,
    r.price === null ? null : String(r.price).replace(".", ","),
    x.states[r.state],
    r.name,
    r.phone,
    r.note,
    name(r.source),
    when(r.createdAt),
    when(r.cancelledAt),
    r.cancelledBy === null ? null : r.cancelledBy === "customer" ? x.customer : x.shop,
    name(r.lang),
    name(r.device),
    r.os === null ? null : (OS[r.os] ?? r.os),
    r.calendar?.split(",").map(name).join(", ") ?? null,
    r.telegram ? x.yes : x.no,
    when(r.telegramSentAt),
    when(r.smsSentAt),
  ]);
  return `\uFEFF${[x.columns, ...lines].map((line) => line.map(cell).join(";")).join("\r\n")}\r\n`;
}
