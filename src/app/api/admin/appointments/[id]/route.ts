import type { NextRequest } from "next/server";
import { adminRelease, setNoShow } from "@/lib/bookings";
import { fail, json, readJson, requireAdmin } from "@/lib/http";

/** Cancel a booking or lift a block. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/admin/appointments/[id]">) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const result = await adminRelease(id);
  return result.ok ? json({ ok: true }) : fail(result.error, 404);
}

/** { noShow: boolean }: the customer didn't come, or the mark was a mistake. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/admin/appointments/[id]">) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = await readJson(request);
  if (typeof body?.noShow !== "boolean") return fail("invalid_request");
  const result = await setNoShow(id, body.noShow);
  return result.ok ? json({ ok: true }) : fail(result.error, 404);
}
