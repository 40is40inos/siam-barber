import { shop } from "./config";
import { db } from "./db";
import { getSettings } from "./settings-store";
import { addDays, shopNow } from "./time";

/**
 * SMS reminders through web2sms.gr (paid per message). Off unless the barber switches them on and
 * WEB2SMS_API_KEY + WEB2SMS_SENDER are set. The API was read from web2sms.gr's own WooCommerce plugin.
 */

/** Retries after a failure stop at this shop-local hour, so nobody gets a text at night. */
const LAST_HOUR = 21;

/**
 * One SMS holds 160 characters (this is about 75). Greek arrives in capitals without accents.
 * web2sms strips "#" and "_", which our cancel links contain, so the text has no link.
 */
export function smsText(date: string, time: string): string {
  return `${shop.name}: Υπενθύμιση για το ραντεβού σου αύριο ${date.slice(8)}/${date.slice(5, 7)} στις ${time}.`;
}

/** Errors about one recipient; any other error (credits, key, sender…) would hit every message. */
const RECIPIENT_ERRORS = ["invalid_recipient", "no_recipients", "provider_error"];

/** Returns null when sent, or an error code. */
async function send(to: string, text: string, reference: string): Promise<string | null> {
  // WEB2SMS_API_URL only exists so local tests can point at a mock server.
  const api = process.env.WEB2SMS_API_URL || "https://www.web2sms.gr/api/v1";
  try {
    const res = await fetch(`${api}/sms`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WEB2SMS_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      // web2sms never sends (or charges) the same reference twice within 24 hours, so retries are safe.
      body: JSON.stringify({ sender: process.env.WEB2SMS_SENDER, to, text, reference }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json()) as { ok?: boolean; error?: { code?: string } };
    return res.ok && data.ok ? null : (data.error?.code ?? `http_${res.status}`);
  } catch {
    return "connection";
  }
}

/** Texts tomorrow's customers from the barber's chosen hour. Safe to run every hour. */
export async function sendDueSms(now = new Date()): Promise<{ sent: number }> {
  if (!process.env.WEB2SMS_API_KEY || !process.env.WEB2SMS_SENDER) return { sent: 0 };
  const { sms, smsHour } = await getSettings();
  const today = shopNow(now);
  const hour = Math.floor(today.minutes / 60);
  if (!sms || hour < smsHour || hour > Math.max(smsHour, LAST_HOUR)) return { sent: 0 };

  const client = await db();
  // Greek mobiles only. Customers linked to Telegram get their reminder there, for free.
  const due = await client.execute({
    sql: `SELECT id, date, time, phone, created_at FROM appointments
          WHERE status = 'active' AND kind = 'booking' AND date = ?
            AND phone LIKE '+3069%' AND telegram_chat_id IS NULL AND sms_sent_at IS NULL`,
    args: [addDays(today.date, 1)],
  });

  let sent = 0;
  for (const row of due.rows) {
    // Booked today after the reminder hour: they only just chose the time, so don't pay for a text.
    const created = shopNow(new Date(String(row.created_at)));
    if (created.date === today.date && created.minutes >= smsHour * 60) continue;

    const id = String(row.id);
    const error = await send(String(row.phone).slice(3), smsText(String(row.date), String(row.time)), `siam-${id}`);
    if (error) {
      console.error("sms reminder", id, error);
      if (RECIPIENT_ERRORS.includes(error)) continue;
      break;
    }
    await client.execute({ sql: "UPDATE appointments SET sms_sent_at = ? WHERE id = ?", args: [now.toISOString(), id] });
    sent++;
  }
  return { sent };
}
