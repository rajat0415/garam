import { NextResponse } from "next/server";
import { resolveLazyExpiry } from "@/lib/engine/expiry";
import { buildGroupView } from "@/lib/engine/view";
import { currentPlayerInGroup } from "@/lib/auth/session";

/**
 * Read-only. Safe for a WhatsApp link-preview fetch: this only resolves
 * already-due lazy expiry (melts, timeouts, day rollover) and reports state,
 * it never lets a visitor take the core.
 */
export async function GET(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  try {
    const { group, core } = await resolveLazyExpiry(groupId);
    const player = await currentPlayerInGroup(groupId);
    const view = await buildGroupView(group, core, player ? player._id : null);
    return NextResponse.json({ view, yourPlayerId: player ? player._id : null });
  } catch {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
}
