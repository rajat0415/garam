import { NextResponse } from "next/server";
import { takeCoreSchema } from "@/lib/validation";
import { takeCore } from "@/lib/engine/takeCore";
import { currentPlayerInGroup } from "@/lib/auth/session";

/** Rule 3 (TAKE). Only ever reachable by an explicit POST from the "Take it" button. */
export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = takeCoreSchema.safeParse({ ...body, groupId });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const player = await currentPlayerInGroup(groupId);
  if (!player) {
    return NextResponse.json({ error: "Join the group first" }, { status: 401 });
  }

  const result = await takeCore({ groupId, player, passToken: parsed.data.passToken });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }

  return NextResponse.json({ ok: true, isPractice: result.isPractice });
}
