import { NextResponse } from "next/server";
import { clearUserCookie } from "@/lib/auth/session";

/**
 * Signs out of the Google account on this device. A deliberate POST only,
 * never a GET -- same "no mutation without an explicit tap" rule as
 * everything else in this app. The client also clears the cached area
 * (src/lib/client/identity.ts) alongside this call.
 */
export async function POST() {
  await clearUserCookie();
  return NextResponse.json({ ok: true });
}
