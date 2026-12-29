import { NextResponse } from "next/server";
import { matchesAdminSecret } from "@/lib/auth/ids";
import { buildAdminMetrics } from "@/lib/engine/adminMetrics";

export async function GET(request: Request) {
  const secret = request.headers.get("x-admin-secret");
  if (!matchesAdminSecret(secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const metrics = await buildAdminMetrics();
  return NextResponse.json(metrics);
}
