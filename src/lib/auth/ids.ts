import { randomBytes, randomUUID, createHmac, timingSafeEqual } from "crypto";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Short, URL-safe, human-shareable code (invite codes, pass tokens). */
export function shortCode(length = 10): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += BASE62[bytes[i] % BASE62.length];
  }
  return out;
}

export function newId(): string {
  return randomUUID();
}

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set. Add it to .env.local (see README).");
  return secret;
}

export function sha256Hex(value: string): string {
  return createHmac("sha256", authSecret()).update(value).digest("hex");
}

/** Signs an id so a forged cookie value can't impersonate another player. */
export function signId(id: string): string {
  return `${id}.${sha256Hex(id)}`;
}

export function verifySignedId(signed: string | undefined | null): string | null {
  if (!signed) return null;
  const dot = signed.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = signed.slice(0, dot);
  const sig = signed.slice(dot + 1);
  const expected = sha256Hex(id);
  const sigBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;
  return id;
}

/** Constant-time comparison for the admin secret, so response timing can't leak it. */
export function matchesAdminSecret(candidate: string | undefined | null): boolean {
  const expected = process.env.ADMIN_SECRET;
  if (!expected || !candidate) return false;
  const candidateBuf = Buffer.from(candidate);
  const expectedBuf = Buffer.from(expected);
  if (candidateBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(candidateBuf, expectedBuf);
}
