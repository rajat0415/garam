import { NextResponse } from "next/server";
import { resolveLazyExpiry } from "@/lib/engine/expiry";
import { buildTrail } from "@/lib/engine/trail";

export async function GET(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  try {
    await resolveLazyExpiry(groupId);
    const trail = await buildTrail(groupId);
    return NextResponse.json({ trail });
  } catch {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
}
