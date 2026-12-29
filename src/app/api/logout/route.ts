import { NextResponse } from "next/server";
import { clearPlayerCookie } from "@/lib/auth/session";
import { clearC4UserCookie } from "@/lib/auth/c4session";

/**
 * Forgets who you are on this device: clears both game cookies. A deliberate
 * POST only, never a GET -- same "no mutation without an explicit tap" rule
 * as everything else in this app. The client also clears the saved
 * nickname/area (src/lib/client/identity.ts) alongside this call.
 */
export async function POST() {
  await clearPlayerCookie();
  await clearC4UserCookie();
  return NextResponse.json({ ok: true });
}
