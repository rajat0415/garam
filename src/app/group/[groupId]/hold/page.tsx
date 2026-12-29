import HoldClient from "@/components/HoldClient";

// Live game state, different for every player on every request: never prerender.
export const instant = false;

export default async function HoldPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <HoldClient groupId={groupId} />;
}
