import { NextResponse } from "next/server";
import { joinByAreaSchema } from "@/lib/validation";
import { findOrJoinGroupByArea } from "@/lib/engine/groups";
import { currentUserId } from "@/lib/auth/session";

/**
 * The only way to join the game now: an area name, reverse-geocoded from GPS
 * entirely client-side (see /privacy). The signed-in Google account supplies
 * the nickname. Players are matched into one shared group per area
 * automatically -- no manual group name or invite code.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinByAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await findOrJoinGroupByArea({ area: parsed.data.area, userId });
    return NextResponse.json({ groupId: result.groupId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
