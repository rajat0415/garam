import { NextResponse } from "next/server";
import { nicknameBodySchema } from "@/lib/validation";
import { currentUserId } from "@/lib/auth/session";
import { setNickname } from "@/lib/engine/users";

/** Sets or changes the signed-in account's nickname -- used by the one-time onboarding step and the profile popup's edit form alike. */
export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = nicknameBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await setNickname(userId, parsed.data.nickname);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
