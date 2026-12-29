import { NextResponse } from "next/server";
import { createGroupSchema } from "@/lib/validation";
import { createGroup } from "@/lib/engine/groups";
import { setPlayerCookie } from "@/lib/auth/session";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await createGroup({
    name: parsed.data.name,
    area: parsed.data.area,
    nickname: parsed.data.nickname,
    playerArea: parsed.data.area,
  });

  await setPlayerCookie(result.playerId);

  return NextResponse.json({
    groupId: result.groupId,
    inviteCode: result.inviteCode,
    recoverySecret: result.recoverySecret,
  });
}
