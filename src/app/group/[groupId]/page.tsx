import GroupHomeClient from "@/components/GroupHomeClient";

// Live game state, different for every player on every request: never prerender.
export const instant = false;

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <GroupHomeClient groupId={groupId} />;
}
