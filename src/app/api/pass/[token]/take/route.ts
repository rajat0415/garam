import { NextResponse } from "next/server";
import { z } from "zod";
import { passLinksCol, playersCol } from "@/lib/db/collections";
import { areaSchema } from "@/lib/validation";
import { currentPlayerInGroup, currentUserId } from "@/lib/auth/session";
import { joinGroupById } from "@/lib/engine/groups";
import { takeCore } from "@/lib/engine/takeCore";
import { resolveLazyExpiry } from "@/lib/engine/expiry";

const bodySchema = z.object({
  area: areaSchema.optional(),
});

/** Rule 6: the first explicit POST "Take it" tap on a pass link wins the core. */
export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const passLinks = await passLinksCol();
  const link = await passLinks.findOne({ token });
  if (!link) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  await resolveLazyExpiry(link.groupId);

  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  let player = await currentPlayerInGroup(link.groupId);
  if (!player) {
    if (!parsed.data.area) {
      return NextResponse.json({ error: "area_required" }, { status: 400 });
    }
    try {
      const joined = await joinGroupById({ groupId: link.groupId, userId, area: parsed.data.area });
      const players = await playersCol();
      player = await players.findOne({ _id: joined.playerId });
      if (!player) {
        return NextResponse.json({ error: "join_failed" }, { status: 500 });
      }
    } catch {
      return NextResponse.json({ error: "nickname_required" }, { status: 409 });
    }
  }

  const result = await takeCore({ groupId: link.groupId, player, passToken: token });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }

  return NextResponse.json({ ok: true, groupId: link.groupId, isPractice: result.isPractice });
}
