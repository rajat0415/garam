import { NextResponse } from "next/server";
import { buildPassPreview } from "@/lib/engine/passPreview";

/**
 * Read-only preview info for screen 2 (the pass-link landing page). This is
 * exactly the request WhatsApp's own link-preview fetch makes: it must never
 * claim the link or take the core.
 */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const preview = await buildPassPreview(token);
  if (!preview) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(preview);
}
