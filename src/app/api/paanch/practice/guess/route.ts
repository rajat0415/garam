import { NextResponse } from "next/server";
import { z } from "zod";
import { submitPracticeGuess } from "@/lib/engine/paanchPractice";
import { currentUserId } from "@/lib/auth/session";

const bodySchema = z.object({
  word: z
    .string()
    .trim()
    .length(5)
    .regex(/^[a-zA-Z]+$/),
});

export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = submitPracticeGuess(userId, parsed.data.word);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ view: result.view });
}
