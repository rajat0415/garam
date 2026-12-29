import MeltedClient from "@/components/MeltedClient";

// Live game state, different for every player on every request: never prerender.
export const instant = false;

export default async function MeltedPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <MeltedClient groupId={groupId} />;
}
