import TrailClient from "@/components/TrailClient";

// Different for every group on every request: never prerender.
export const instant = false;

export default async function TrailPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <TrailClient groupId={groupId} />;
}
