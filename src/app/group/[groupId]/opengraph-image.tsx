import { ImageResponse } from "next/og";
import { resolveLazyExpiry } from "@/lib/engine/expiry";
import { buildGroupView } from "@/lib/engine/view";
import { CoreCard } from "@/lib/og/card";

export const alt = "GARAM";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;

  try {
    const { group, core } = await resolveLazyExpiry(groupId);
    const view = await buildGroupView(group, core, null);

    const subheading =
      view.core.state === "held" && view.core.holderNickname
        ? `${view.core.holderNickname} is holding the core.`
        : view.core.state === "free"
          ? "The core is free -- someone should take it."
          : view.core.state === "melted"
            ? "The core just melted."
            : "Keep the streak alive.";

    return new ImageResponse(
      <CoreCard eyebrow={view.name} heading={`Day ${view.streakDay}`} subheading={subheading} heat={view.core.heatHint} />,
      size,
    );
  } catch {
    return new ImageResponse(
      <CoreCard eyebrow="GARAM" heading="Not found" subheading="This group link isn't working." heat={0.1} />,
      size,
    );
  }
}
