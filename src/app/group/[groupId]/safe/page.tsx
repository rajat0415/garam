import SafeClient from "@/components/SafeClient";

// Live game state, different for every player on every request: never prerender.
export const instant = false;

export default async function SafePage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <SafeClient groupId={groupId} />;
}
