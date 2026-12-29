import { OAuth2Client } from "google-auth-library";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Add it to .env.local (see README).`);
  return value;
}

function redirectUri(): string {
  const base = requiredEnv("NEXT_PUBLIC_BASE_URL");
  // TEMPORARY debug log -- remove once the redirect_uri mismatch is confirmed fixed.
  console.log(`[redirectUri] NEXT_PUBLIC_BASE_URL=${base}`);
  return `${base}/api/auth/google/callback`;
}

function client(): OAuth2Client {
  return new OAuth2Client(requiredEnv("GOOGLE_CLIENT_ID"), requiredEnv("GOOGLE_CLIENT_SECRET"), redirectUri());
}

/** Kicks off the Authorization Code flow; `state` is an opaque CSRF nonce (see the start route). */
export function googleAuthUrl(state: string): string {
  return client().generateAuthUrl({
    access_type: "online",
    scope: ["openid", "email"],
    state,
    prompt: "select_account",
  });
}

export interface GoogleIdentity {
  googleSub: string;
  email: string;
}

/**
 * Exchanges the one-time authorization code for tokens, then verifies the
 * id_token's signature against Google's public keys (google-auth-library
 * handles the JWKS fetch/verification) before trusting anything in it.
 */
export async function exchangeCodeForIdentity(code: string): Promise<GoogleIdentity> {
  const oauth2 = client();
  const { tokens } = await oauth2.getToken(code);
  if (!tokens.id_token) throw new Error("Google did not return an id_token");

  const ticket = await oauth2.verifyIdToken({
    idToken: tokens.id_token,
    audience: requiredEnv("GOOGLE_CLIENT_ID"),
  });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw new Error("Invalid Google id_token payload");

  return { googleSub: payload.sub, email: payload.email };
}
