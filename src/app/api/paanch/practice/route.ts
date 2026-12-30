import { NextResponse } from "next/server";
import { startPracticeGame, getPracticeView } from "@/lib/engine/paanchPractice";
import { currentUserId } from "@/lib/auth/session";

/** Current practice session, if any (e.g. after a page reload). */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const view = getPracticeView(userId);
  return NextResponse.json({ view });
}

/** Starts a fresh practice word. */
export async function POST() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const view = await startPracticeGame(userId);
  return NextResponse.json({ view });
}
