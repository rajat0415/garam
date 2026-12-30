import PaanchChallengeClient from "@/components/PaanchChallengeClient";

export const instant = false;

export const metadata = {
  title: "Paanch Challenge — GARAM",
};

export default async function PaanchChallengePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PaanchChallengeClient token={token} />;
}
