import type { NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { eraseOldPersonalData } from "@/lib/bookings";
import { fail, json } from "@/lib/http";
import { sendDueSms } from "@/lib/sms";
import { sendDueReminders, siteOrigin } from "@/lib/telegram";

/**
 * The hourly job: sends due Telegram and SMS reminders and erases old personal data. Called by the Worker's cron
 * (`custom-worker.ts`), which passes TELEGRAM_WEBHOOK_SECRET in `x-cron-secret`.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get("x-cron-secret") ?? "";
  if (!secret || !safeEqual(given, secret)) return fail("unauthorized", 401);
  const erased = await eraseOldPersonalData();
  const telegram = await sendDueReminders(siteOrigin());
  const sms = await sendDueSms();
  return json({ telegram: telegram.sent, sms: sms.sent, erased });
}
