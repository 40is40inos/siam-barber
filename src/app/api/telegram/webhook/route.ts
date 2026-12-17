import type { NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { fail, json } from "@/lib/http";
import { handleUpdate, siteOrigin } from "@/lib/telegram";

/** Telegram calls this for every message to the bot (registered once with setWebhook + secret_token). */
export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!process.env.TELEGRAM_BOT_TOKEN || !secret || !safeEqual(given, secret)) return fail("unauthorized", 401);

  const update = await request.json().catch(() => null);
  try {
    await handleUpdate(update, siteOrigin(request.nextUrl.origin));
  } catch (err) {
    // Still answer 200: otherwise Telegram keeps retrying the same update.
    console.error("telegram webhook", err);
  }
  return json({ ok: true });
}
