import { NextResponse } from "next/server";
import { letGo } from "@/lib/engine/letGo";
import { currentPlayerInGroup } from "@/lib/auth/session";

/** Rule 5 (LET GO). */
export async function POST(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const player = await currentPlayerInGroup(groupId);
  if (!player) {
    return NextResponse.json({ error: "Join the group first" }, { status: 401 });
  }

  const result = await letGo({ groupId, player });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }

  return NextResponse.json(result);
}
