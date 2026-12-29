import type { Metadata } from "next";
import PassLandingClient from "@/components/PassLandingClient";
import { buildPassPreview } from "@/lib/engine/passPreview";

// Live game state, different for every link on every request: never prerender.
export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const preview = await buildPassPreview(token);
  if (!preview || preview.status !== "pending") {
    return { title: "GARAM — this link has moved on" };
  }
  return {
    title: `${preview.fromNickname} sent you the core — GARAM Day ${preview.streakDay}`,
    description: "Take it before it melts.",
  };
}

export default async function PassLandingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PassLandingClient token={token} />;
}
