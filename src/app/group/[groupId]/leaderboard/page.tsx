import LeaderboardClient from "@/components/LeaderboardClient";

// Different for every group on every request: never prerender.
export const instant = false;

export default async function LeaderboardPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <LeaderboardClient groupId={groupId} />;
}
