import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth/session";
import { getPublicProfile, touchPresence } from "@/lib/engine/users";

/** Used by the home page (to route a returning sign-in correctly) and the profile popup. */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ signedIn: false });
  }

  await touchPresence(userId);

  const profile = await getPublicProfile(userId);
  if (!profile) {
    return NextResponse.json({ signedIn: true, needsNickname: true });
  }

  return NextResponse.json({ signedIn: true, needsNickname: false, profile });
}
