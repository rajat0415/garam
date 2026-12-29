/**
 * WhatsApp (and other apps) fetch a link with GET to build a preview card.
 * That GET must NEVER be able to take the core -- only an explicit POST from
 * the "Take it" button can. Every mutating route handler must guard with
 * this before touching the DB.
 */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export function isMutationAllowed(method: HttpMethod): boolean {
  return method === "POST";
}

export function assertMutationAllowed(method: HttpMethod): void {
  if (!isMutationAllowed(method)) {
    throw new Error(`Refusing to mutate core state on ${method}: only POST (an explicit user tap) may.`);
  }
}
