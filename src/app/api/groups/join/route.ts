import { NextResponse } from "next/server";
import { joinGroupSchema } from "@/lib/validation";
import { joinGroup } from "@/lib/engine/groups";
import { setPlayerCookie } from "@/lib/auth/session";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await joinGroup(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  await setPlayerCookie(result.playerId);

  return NextResponse.json({ groupId: result.groupId, recoverySecret: result.recoverySecret });
}
