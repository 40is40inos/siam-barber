import type { NextRequest } from "next/server";
import { recordCalendar } from "@/lib/bookings";
import { fail, json, readJson } from "@/lib/http";

/** Notes which calendar link the customer tapped (for the barber's insights). */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/bookings/[token]/calendar">) {
  const { token } = await ctx.params;
  const body = await readJson(request);
  return (await recordCalendar(token, body?.app)) ? json({ ok: true }) : fail("invalid_request");
}
