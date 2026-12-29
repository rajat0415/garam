import { heatColorCss } from "./heatColor";

export interface CardProps {
  eyebrow: string;
  heading: string;
  subheading: string;
  heat: number;
  footer?: string;
}

/**
 * Shared layout for every generated image: the pass-link preview ("the main
 * invitation"), the group preview, and the melted share card. Built for
 * satori (next/og's ImageResponse), which needs explicit `display: flex` on
 * every container -- it doesn't support implicit block layout.
 */
export function CoreCard({ eyebrow, heading, subheading, heat, footer }: CardProps) {
  const core = heatColorCss(heat, 1);
  const coreDim = heatColorCss(Math.max(0, heat - 0.25), 1);
  const glow = heatColorCss(heat, 0.5);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: "linear-gradient(135deg, #0b0b0f 0%, #1a0e0a 100%)",
        color: "white",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 900, letterSpacing: 4, color: "rgba(255,255,255,0.5)" }}>
          GARAM
        </div>
        <div style={{ display: "flex", fontSize: 28, marginTop: 8, color: "rgba(255,255,255,0.6)" }}>{eyebrow}</div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
        <div
          style={{
            display: "flex",
            width: 220,
            height: 220,
            borderRadius: 110,
            background: `radial-gradient(circle at 35% 30%, ${core}, ${coreDim})`,
            boxShadow: `0 0 90px ${glow}`,
          }}
        />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 900 }}>{heading}</div>
          <div style={{ display: "flex", fontSize: 36, marginTop: 12, color: "rgba(255,255,255,0.75)", maxWidth: 640 }}>
            {subheading}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", fontSize: 26, color: "rgba(255,255,255,0.45)" }}>
        {footer ?? "Keep the core alive. Pass it before it melts."}
      </div>
    </div>
  );
}
