import Connect4Client from "@/components/Connect4Client";

export const instant = false;

export const metadata = {
  title: "Connect 4 — GARAM",
};

export default async function Connect4Page({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return <Connect4Client gameId={gameId} />;
}
