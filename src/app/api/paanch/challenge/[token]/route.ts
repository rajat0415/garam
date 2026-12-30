import { NextResponse } from "next/server";
import { getPaanchChallengePreview } from "@/lib/engine/paanch";

/**
 * Read-only preview for the challenge-link landing page. This is exactly the
 * request WhatsApp's own link-preview fetch makes: it must never seat the
 * challenger -- see linkPreviewGuard.ts.
 */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const preview = await getPaanchChallengePreview(token);
  if (!preview) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(preview);
}
