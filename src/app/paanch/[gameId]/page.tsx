import PaanchClient from "@/components/PaanchClient";

export const instant = false;

export const metadata = {
  title: "Paanch — GARAM",
};

export default async function PaanchPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return <PaanchClient gameId={gameId} />;
}
