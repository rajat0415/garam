import { NextResponse } from "next/server";
import { z } from "zod";
import { playersCol } from "@/lib/db/collections";
import { sha256Hex } from "@/lib/auth/ids";
import { setPlayerCookie } from "@/lib/auth/session";

const bodySchema = z.object({ recoverySecret: z.string().min(8).max(64) });

/** Private recovery link: lets a player move to a new device. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const players = await playersCol();
  const player = await players.findOne({ recoverySecretHash: sha256Hex(parsed.data.recoverySecret), leftAt: null });
  if (!player) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  await setPlayerCookie(player._id);
  return NextResponse.json({ ok: true, groupId: player.groupId });
}
