import { ImageResponse } from "next/og";
import { buildPassPreview } from "@/lib/engine/passPreview";
import { CoreCard } from "@/lib/og/card";

export const alt = "GARAM — take the core?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = await buildPassPreview(token);

  if (!preview || preview.status !== "pending") {
    return new ImageResponse(
      (
        <CoreCard
          eyebrow="GARAM"
          heading="This link has moved on"
          subheading="Head to the group to see what's happening now."
          heat={0.2}
        />
      ),
      size,
    );
  }

  return new ImageResponse(
    (
      <CoreCard
        eyebrow={preview.groupName}
        heading={`Day ${preview.streakDay}`}
        subheading={`${preview.fromNickname} sent you the core. Take it before it melts.`}
        heat={preview.heatHint}
      />
    ),
    size,
  );
}
