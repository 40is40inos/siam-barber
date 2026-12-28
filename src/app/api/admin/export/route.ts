import type { NextRequest } from "next/server";
import { fail, json, requireAdmin } from "@/lib/http";
import { getExport } from "@/lib/insights";
import { isDateString } from "@/lib/time";

/** Every booking between two dates (both included). The browser turns it into a file. */
export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isDateString(from) || !isDateString(to) || from > to) return fail("invalid_dates");
  return json({ ok: true, rows: await getExport(from, to) });
}
