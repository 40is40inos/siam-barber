import { getBookingByToken, type PublicBooking } from "./bookings";
import { shop, type Lang } from "./config";
import { db } from "./db";
import { dict, longDate, price } from "./i18n";
import { getSettings } from "./settings-store";
import { addDays, shopNow } from "./time";

/**
 * Optional Telegram messages. The customer opts in from the confirmation screen
 * (t.me/<bot>?start=<lang>_<token>); the bot then confirms, and reminds them the day before.
 * Without TELEGRAM_BOT_TOKEN everything here is a no-op. The admin's Telegram switch only hides the
 * button: customers who already opted in still get their messages.
 */

export function telegramBotUsername(): string | undefined {
  return (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME) || undefined;
}

/** Links in messages: SITE_URL wins, since the hourly cron run has no real request origin. */
export function siteOrigin(fallback = ""): string {
  return (process.env.SITE_URL || fallback).replace(/\/+$/, "");
}

type SendResult = "ok" | "blocked" | "failed";

async function send(chatId: string, text: string): Promise<SendResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return "failed";
  // TELEGRAM_API_URL only exists so local tests can point at a mock server.
  const api = process.env.TELEGRAM_API_URL || "https://api.telegram.org";
  try {
    const res = await fetch(`${api}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
    });
    if (res.status === 403) {
      // The customer blocked the bot: stop messaging that chat.
      const client = await db();
      await client.execute({
        sql: "UPDATE appointments SET telegram_chat_id = NULL WHERE telegram_chat_id = ?",
        args: [chatId],
      });
      return "blocked";
    }
    return res.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

function serviceLine(b: PublicBooking, lang: Lang): string | null {
  return b.serviceInfo ? `${b.serviceInfo.name[lang]} · ${price(b.serviceInfo.price, lang)}` : null;
}

function cancelLine(b: PublicBooking, lang: Lang, origin: string): string | null {
  return origin ? `${dict[lang].tgCancel} ${origin}/cancel#${b.token}` : null;
}

// Plain text (no parse_mode), so names and notes never need escaping.
function confirmationText(b: PublicBooking, lang: Lang, origin: string): string {
  const t = dict[lang];
  return [
    `${t.tgBooked} · ${shop.name}`,
    `${longDate(b.date, lang)}, ${b.time}`,
    serviceLine(b, lang),
    "",
    b.date > shopNow().date ? t.tgWillRemind : null, // same-day bookings get no reminder
    cancelLine(b, lang, origin),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

function reminderText(b: PublicBooking, lang: Lang, origin: string): string {
  return [`${dict[lang].tgReminder} ${b.time} · ${shop.name}`, serviceLine(b, lang), cancelLine(b, lang, origin)]
    .filter((line) => line !== null)
    .join("\n");
}

const both = (key: "tgNotFound" | "tgHowTo") => `${dict.el[key]}\n${dict.en[key]}`;

/** Handles one webhook update. Only private text messages matter; everything else is ignored. */
export async function handleUpdate(update: unknown, origin: string): Promise<void> {
  const message = (update as { message?: { chat?: { id?: unknown; type?: unknown }; text?: unknown } } | null)
    ?.message;
  const chatId = message?.chat?.id;
  if (typeof chatId !== "number" || message?.chat?.type !== "private") return;
  const chat = String(chatId);

  // Tokens may contain "_", so only the first "_" separates the language.
  const start = /^\/start(?:@\w+)?\s+(el|en)_([\w-]{16,64})\s*$/.exec(typeof message.text === "string" ? message.text : "");
  if (!start) {
    await send(chat, both("tgHowTo"));
    return;
  }
  const lang = start[1] as Lang;
  const booking = await getBookingByToken(start[2]);
  if (!booking || booking.status !== "active" || booking.started) {
    await send(chat, both("tgNotFound"));
    return;
  }
  const client = await db();
  await client.execute({
    sql: "UPDATE appointments SET telegram_chat_id = ?, telegram_lang = ? WHERE token = ? AND status = 'active'",
    args: [chat, lang, booking.token],
  });
  await send(chat, confirmationText(booking, lang, origin));
}

/** Sends tomorrow's reminders once the barber's chosen hour has come in the shop. Safe to run every hour. */
export async function sendDueReminders(origin: string, now = new Date()): Promise<{ sent: number }> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return { sent: 0 };
  const { reminderHour } = await getSettings();
  const today = shopNow(now);
  if (today.minutes < reminderHour * 60) return { sent: 0 };

  const client = await db();
  const due = await client.execute({
    sql: `SELECT token, telegram_chat_id, telegram_lang FROM appointments
          WHERE status = 'active' AND kind = 'booking' AND date = ?
            AND telegram_chat_id IS NOT NULL AND reminder_sent_at IS NULL`,
    args: [addDays(today.date, 1)],
  });

  let sent = 0;
  for (const row of due.rows) {
    const booking = await getBookingByToken(String(row.token));
    if (!booking || booking.status !== "active") continue;
    const lang: Lang = row.telegram_lang === "en" ? "en" : "el";
    if ((await send(String(row.telegram_chat_id), reminderText(booking, lang, origin))) !== "ok") continue;
    // Marked right after each send, so a crash mid-run never sends the same reminder twice.
    await client.execute({
      sql: "UPDATE appointments SET reminder_sent_at = ? WHERE token = ?",
      args: [now.toISOString(), booking.token],
    });
    sent++;
  }
  return { sent };
}
