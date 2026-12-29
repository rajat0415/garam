import { ImageResponse } from "next/og";
import { buildMeltedCard } from "@/lib/engine/meltedCard";
import { CoreCard } from "@/lib/og/card";

const size = { width: 1200, height: 630 };

/**
 * A plain route (not opengraph-image) so the melted screen can show this as
 * a regular <img> and let the player actively share or save it -- the
 * share card, as distinct from a link preview.
 */
export async function GET(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const card = await buildMeltedCard(groupId);

  if (!card) {
    return new ImageResponse(
      <CoreCard eyebrow="GARAM" heading="Melted" subheading="The core melted." heat={0.05} />,
      size,
    );
  }

  return new ImageResponse(
    (
      <CoreCard
        eyebrow={`Day ${card.dayEnded} ended`}
        heading="Melted"
        subheading={`${card.nickname} held it for ${card.heldSeconds.toFixed(1)}s and lost ${card.pointsLost} points.`}
        heat={0.08}
        footer="GARAM -- keep the core alive."
      />
    ),
    size,
  );
}
