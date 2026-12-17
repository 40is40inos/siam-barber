import type { NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { fail, json } from "@/lib/http";
import { sendDueReminders, siteOrigin } from "@/lib/telegram";

/**
 * Sends due reminders. Called every hour by the Worker's cron (`custom-worker.ts`), which passes
 * TELEGRAM_WEBHOOK_SECRET in `x-cron-secret`.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get("x-cron-secret") ?? "";
  if (!secret || !safeEqual(given, secret)) return fail("unauthorized", 401);
  return json(await sendDueReminders(siteOrigin()));
}
