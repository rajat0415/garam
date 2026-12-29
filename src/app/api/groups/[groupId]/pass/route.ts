import { NextResponse } from "next/server";
import { passCore } from "@/lib/engine/passCore";
import { currentPlayerInGroup } from "@/lib/auth/session";
import { z } from "zod";

const bodySchema = z.object({ isResend: z.boolean().optional() });

/** Rule 6 (PASS): creates a single-use link for the current holder to share. */
export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const player = await currentPlayerInGroup(groupId);
  if (!player) {
    return NextResponse.json({ error: "Join the group first" }, { status: 401 });
  }

  const result = await passCore({ groupId, player, isResend: parsed.data.isResend ?? false });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }

  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "";
  const url = `${base}/p/${result.token}`;
  return NextResponse.json({ ok: true, token: result.token, url });
}
