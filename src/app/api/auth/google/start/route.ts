import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { googleAuthUrl } from "@/lib/auth/google";
import { shortCode } from "@/lib/auth/ids";

const STATE_COOKIE = "garam_oauth_state";

/**
 * Begins Sign in with Google. `redirect` (a same-app path, e.g. "/p/abc123")
 * is folded into the opaque `state` param so the callback can send the user
 * back to whatever page asked for sign-in, not just the homepage. The nonce
 * half of state is checked against this cookie on return, for CSRF safety.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRedirect(url.searchParams.get("redirect"));
  const nonce = shortCode(24);

  const store = await cookies();
  store.set(STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  const state = `${nonce}:${encodeURIComponent(redirectPath)}`;
  return NextResponse.redirect(googleAuthUrl(state));
}

/** Only ever a same-app path -- never trust this into an open redirect. */
function sanitizeRedirect(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
