import { NextResponse } from "next/server";
import { currentUserId, clearUserCookie } from "@/lib/auth/session";
import { deleteAccount } from "@/lib/engine/users";

/** Deliberate POST only, never a GET -- same "no mutation without an explicit tap" rule as everything else here. */
export async function POST() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  await deleteAccount(userId);
  await clearUserCookie();

  return NextResponse.json({ ok: true });
}
