import JodiClient from "@/components/JodiClient";

export const instant = false;

export const metadata = {
  title: "Jodi — GARAM",
};

export default async function JodiPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return <JodiClient gameId={gameId} />;
}
