import { NextResponse } from "next/server";
import { acceptPaanchChallenge } from "@/lib/engine/paanch";
import { currentUserId } from "@/lib/auth/session";

/** Only this mutates -- joins the signed-in, accepting account as slot 2. Opening the link (GET) never seats anyone. */
export async function POST(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  const result = await acceptPaanchChallenge(token, userId);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: result.reason === "not_found" ? 404 : 409 });
  }
  return NextResponse.json({ gameId: result.gameId });
}
