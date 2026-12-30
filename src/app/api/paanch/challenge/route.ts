import { NextResponse } from "next/server";
import { createPaanchChallenge } from "@/lib/engine/paanch";
import { currentUserId } from "@/lib/auth/session";

/** Creates a shareable "Challenge a friend" link -- a fresh waiting game the friend fills as slot 2. */
export async function POST() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await createPaanchChallenge({ userId });
    return NextResponse.json({ token: result.token });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
