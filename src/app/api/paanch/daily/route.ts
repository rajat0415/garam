import { NextResponse } from "next/server";
import { getDailyView } from "@/lib/engine/paanchDaily";
import { currentUserId } from "@/lib/auth/session";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });

  const view = await getDailyView(userId);
  return NextResponse.json({ view });
}
