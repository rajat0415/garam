import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth/session";
import { touchPresence, countOnlineUsers } from "@/lib/engine/users";

/** Polled from /games (and anywhere else showing "N online") -- a poll doubles as a heartbeat. */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ online: await countOnlineUsers() });
  }

  await touchPresence(userId);
  return NextResponse.json({ online: await countOnlineUsers() });
}
