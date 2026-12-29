// 24 original, bold line-art symbols for Jodi -- one per JODI_SYMBOLS id (see
// src/lib/rules/jodi.ts). Each is a simple, hand-drawn geometric shape, not a
// photo or copied icon, deliberately varied in silhouette (not just color) so
// they stay distinguishable at a glance and for anyone who can't rely on
// color alone. JODI_LABELS gives each a plain-English screen-reader name,
// only ever announced once a card is actually flipped.

import type { JSX } from "react";

export const JODI_LABELS: Record<string, string> = {
  "auto-rickshaw": "Auto rickshaw",
  "chai-glass": "Chai glass",
  "filter-coffee": "Filter coffee tumbler",
  kite: "Kite",
  dosa: "Dosa",
  "steel-dabba": "Steel dabba",
  diya: "Diya",
  "brass-bell": "Brass bell",
  mango: "Mango",
  coconut: "Coconut",
  umbrella: "Umbrella",
  scooter: "Scooter",
  "cricket-bat": "Cricket bat",
  "carrom-striker": "Carrom striker",
  tabla: "Tabla",
  "peacock-feather": "Peacock feather",
  jhumka: "Jhumka",
  matka: "Matka",
  "pressure-cooker": "Pressure cooker",
  "lock-and-key": "Lock and key",
  "hand-fan": "Hand fan",
  lotus: "Lotus",
  train: "Train",
  "banyan-tree": "Banyan tree",
};

type IconProps = { className?: string };
const STROKE = { stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function Svg({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

function AutoRickshaw({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 22V13a4 4 0 0 1 4-4h6l5 5h2a2 2 0 0 1 2 2v6" {...STROKE} />
      <path d="M6 22h18M6 13h12" {...STROKE} />
      <circle cx="10" cy="24" r="2.3" {...STROKE} />
      <circle cx="22" cy="24" r="2.3" {...STROKE} />
    </Svg>
  );
}

function ChaiGlass({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M11 8h10l-1.5 17a2 2 0 0 1-2 1.8h-3a2 2 0 0 1-2-1.8L11 8Z" {...STROKE} />
      <path d="M10 13h12" {...STROKE} />
      <path d="M13 5c0 1.2-1 1.2-1 2.4M19 5c0 1.2-1 1.2-1 2.4" {...STROKE} />
    </Svg>
  );
}

function FilterCoffee({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 6h8l-2 8h-4l-2-8Z" {...STROKE} />
      <path d="M10 14h12l-1.5 11a2 2 0 0 1-2 1.8h-5a2 2 0 0 1-2-1.8L10 14Z" {...STROKE} />
    </Svg>
  );
}

function Kite({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 3 26 15 16 29 6 15Z" {...STROKE} />
      <path d="M16 3v26M6 15h20" {...STROKE} />
      <path d="M16 29c0 2-1 2-1 4s1 1 1 3" {...STROKE} />
    </Svg>
  );
}

function Dosa({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5 20c2-9 10-13 20-11 2 8-2 15-11 16-4 .5-8-1-9-5Z" {...STROKE} />
      <path d="M9 18c3-5 9-7 14-6M10 22c3-4 8-6 12-5" {...STROKE} />
    </Svg>
  );
}

function SteelDabba({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect x="8" y="6" width="16" height="6" rx="1" {...STROKE} />
      <rect x="8" y="13" width="16" height="6" rx="1" {...STROKE} />
      <rect x="8" y="20" width="16" height="6" rx="1" {...STROKE} />
    </Svg>
  );
}

function Diya({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M14 20c-4-5 1-8 2-10 1 2 6 5 2 10" {...STROKE} />
      <path d="M5 23c3 3 19 3 22 0-2-2-20-2-22 0Z" {...STROKE} />
    </Svg>
  );
}

function BrassBell({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 5v3M11 24h10l2 3H9l2-3Z" {...STROKE} />
      <path d="M11 24c-2-7 0-14 5-16 5 2 7 9 5 16Z" {...STROKE} />
      <circle cx="16" cy="29" r="1.4" {...STROKE} />
    </Svg>
  );
}

function Mango({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M9 10c7-3 15 1 15 11 0 6-5 9-9 9s-9-4-8-11c.5-4 2-7 2-9Z" {...STROKE} />
      <path d="M9 10c-1-2-3-2-5-1 1 2 3 3 5 3" {...STROKE} />
    </Svg>
  );
}

function Coconut({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="16" cy="18" r="10" {...STROKE} />
      <path d="M11 8c1-3 3-4 5-3M21 8c-1-3-3-4-5-3" {...STROKE} />
      <circle cx="13" cy="15" r="1" fill="currentColor" />
      <circle cx="16" cy="13" r="1" fill="currentColor" />
      <circle cx="19" cy="15" r="1" fill="currentColor" />
    </Svg>
  );
}

function Umbrella({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5 16a11 11 0 0 1 22 0Z" {...STROKE} />
      <path d="M16 5v20a2.5 2.5 0 0 1-4.5 1.5M16 16V5" {...STROKE} />
    </Svg>
  );
}

function Scooter({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 24h3l3-9h8l4 6h2" {...STROKE} />
      <path d="M12 15V9h4" {...STROKE} />
      <circle cx="9" cy="25" r="2.3" {...STROKE} />
      <circle cx="23" cy="25" r="2.3" {...STROKE} />
    </Svg>
  );
}

function CricketBat({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M20 4 27 11 15 23l-5-5Z" {...STROKE} />
      <path d="M10 18 5 23l4 4 5-5" {...STROKE} />
    </Svg>
  );
}

function CarromStriker({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="16" cy="16" r="10" {...STROKE} />
      <circle cx="16" cy="16" r="4" {...STROKE} />
    </Svg>
  );
}

function Tabla({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5 14a6 5 0 0 1 12 0v6a6 5 0 0 1-12 0Z" {...STROKE} />
      <path d="M17 17a5 4.5 0 0 1 10 0v4a5 4.5 0 0 1-10 0Z" {...STROKE} />
      <ellipse cx="11" cy="14" rx="6" ry="3" {...STROKE} />
    </Svg>
  );
}

function PeacockFeather({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 6c6 2 8 9 4 13s-10 2-9-4 4-7 5-9Z" {...STROKE} />
      <circle cx="16" cy="13" r="2.3" {...STROKE} />
      <path d="M16 19v10" {...STROKE} />
    </Svg>
  );
}

function Jhumka({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 4v4" {...STROKE} />
      <path d="M10 12a6 5 0 0 1 12 0c0 3-2 5-6 6s-6-3-6-6Z" {...STROKE} />
      <path d="M12 22v3M16 22v4M20 22v3" {...STROKE} />
    </Svg>
  );
}

function Matka({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M13 5h6v3h-6z" {...STROKE} />
      <path d="M12 8h8c3 3 4 7 4 10 0 6-5 9-8 9s-8-3-8-9c0-3 1-7 4-10Z" {...STROKE} />
    </Svg>
  );
}

function PressureCooker({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M7 13h18v8a4 4 0 0 1-4 4h-10a4 4 0 0 1-4-4Z" {...STROKE} />
      <path d="M4 15h3M25 15h3" {...STROKE} />
      <path d="M14 13V9h4v4" {...STROKE} />
      <path d="M16 9V5" {...STROKE} />
      <circle cx="16" cy="4" r="1.3" fill="currentColor" />
    </Svg>
  );
}

function LockAndKey({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect x="6" y="15" width="12" height="11" rx="2" {...STROKE} />
      <path d="M9 15v-4a3 3 0 0 1 6 0v4" {...STROKE} />
      <circle cx="12" cy="20" r="1.4" fill="currentColor" />
      <circle cx="24" cy="12" r="3" {...STROKE} />
      <path d="M26.2 14.2 24 24h3" {...STROKE} />
    </Svg>
  );
}

function HandFan({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 27 6 10a14 7 0 0 1 20 0Z" {...STROKE} />
      <path d="M11 13v14M16 11v16M21 13v14" {...STROKE} />
    </Svg>
  );
}

function Lotus({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 27c-7-3-9-9-7-15 4 1 7 5 7 9 0-4 3-8 7-9 2 6 0 12-7 15Z" {...STROKE} />
      <path d="M16 21c-5-1-9-5-8-10 4 0 7 2 8 6M16 21c5-1 9-5 8-10-4 0-7 2-8 6" {...STROKE} />
    </Svg>
  );
}

function Train({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect x="6" y="11" width="20" height="11" rx="2" {...STROKE} />
      <path d="M6 15h20M12 7v4M12 7h6" {...STROKE} />
      <circle cx="11" cy="25" r="2" {...STROKE} />
      <circle cx="21" cy="25" r="2" {...STROKE} />
    </Svg>
  );
}

function BanyanTree({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16 6a8 8 0 0 1 8 8c0 4-3 6-8 6s-8-2-8-6a8 8 0 0 1 8-8Z" {...STROKE} />
      <path d="M12 20v4M16 20v6M20 20v4" {...STROKE} />
    </Svg>
  );
}

export const JODI_ICONS: Record<string, (props: IconProps) => JSX.Element> = {
  "auto-rickshaw": AutoRickshaw,
  "chai-glass": ChaiGlass,
  "filter-coffee": FilterCoffee,
  kite: Kite,
  dosa: Dosa,
  "steel-dabba": SteelDabba,
  diya: Diya,
  "brass-bell": BrassBell,
  mango: Mango,
  coconut: Coconut,
  umbrella: Umbrella,
  scooter: Scooter,
  "cricket-bat": CricketBat,
  "carrom-striker": CarromStriker,
  tabla: Tabla,
  "peacock-feather": PeacockFeather,
  jhumka: Jhumka,
  matka: Matka,
  "pressure-cooker": PressureCooker,
  "lock-and-key": LockAndKey,
  "hand-fan": HandFan,
  lotus: Lotus,
  train: Train,
  "banyan-tree": BanyanTree,
};

export function JodiIcon({ symbol, className }: { symbol: string; className?: string }) {
  const Icon = JODI_ICONS[symbol];
  if (!Icon) return null;
  return <Icon className={className} />;
}
