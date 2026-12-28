import type { NextRequest } from "next/server";
import { json, requireAdmin } from "@/lib/http";
import { getInsights, isRange } from "@/lib/insights";

export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const range = request.nextUrl.searchParams.get("range");
  return json({ ok: true, insights: await getInsights(isRange(range) ? range : "30d") });
}
