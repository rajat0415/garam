import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { baseUrl, exchangeCodeForIdentity } from "@/lib/auth/google";
import { findOrCreateUserByGoogle } from "@/lib/engine/users";
import { setUserCookie } from "@/lib/auth/session";

const STATE_COOKIE = "garam_oauth_state";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const [nonce, encodedRedirect] = state.split(":");

  const store = await cookies();
  const expectedNonce = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);

  if (!code || !nonce || !expectedNonce || nonce !== expectedNonce) {
    return NextResponse.redirect(new URL("/?error=auth_failed", baseUrl()));
  }

  const redirectPath = encodedRedirect ? decodeURIComponent(encodedRedirect) : "/";

  try {
    const identity = await exchangeCodeForIdentity(code);
    const user = await findOrCreateUserByGoogle(identity);
    await setUserCookie(user._id);
  } catch {
    return NextResponse.redirect(new URL("/?error=auth_failed", baseUrl()));
  }

  return NextResponse.redirect(new URL(redirectPath, baseUrl()));
}
