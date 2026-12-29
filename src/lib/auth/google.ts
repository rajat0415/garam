import { OAuth2Client } from "google-auth-library";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Add it to .env.local (see README).`);
  return value;
}

/**
 * The app's own public base URL, straight from config -- never derived from
 * a request's own `request.url`. Under the custom server (server.ts), Next's
 * `next({dev})` is never told what hostname/port it's bound to, so anything
 * that resolves a relative URL against `request.url` silently falls back to
 * Next's own internal default host instead of the real public one (this is
 * exactly what caused the login redirect to land on a `localhost` URL after
 * sign-in, even though this function always had the correct value). Every
 * absolute URL this app builds -- the OAuth redirect_uri and the callback's
 * post-login redirects -- goes through this single source of truth instead.
 */
export function baseUrl(): string {
  return requiredEnv("NEXT_PUBLIC_BASE_URL");
}

function redirectUri(): string {
  return `${baseUrl()}/api/auth/google/callback`;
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
