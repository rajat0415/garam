// Jodi's 24 card icons, one per JODI_SYMBOLS id (see src/lib/rules/jodi.ts).
// Rendered via Google's "Material Symbols Outlined" variable icon font
// (loaded in src/app/jodi/layout.tsx), per the reference design the user
// supplied (jodi_all_24_pairs.html). The symbol ids below are kept as-is
// (not renamed to match the new icon names) so stored game docs/board data
// don't need a migration -- only JODI_MATERIAL_ICON/JODI_LABELS, which are
// purely display-side, changed.

export const JODI_LABELS: Record<string, string> = {
  "auto-rickshaw": "Cake",
  "chai-glass": "Rocket",
  "filter-coffee": "Trophy",
  kite: "Diamond",
  dosa: "Bolt",
  "steel-dabba": "Flame",
  diya: "Star",
  "brass-bell": "Heart",
  mango: "Coffee",
  coconut: "Music",
  umbrella: "Umbrella",
  scooter: "Anchor",
  "cricket-bat": "Camera",
  "carrom-striker": "Key",
  tabla: "Moon",
  "peacock-feather": "Sun",
  jhumka: "Leaf",
  matka: "Paw",
  "pressure-cooker": "Pizza",
  "lock-and-key": "Dice",
  "hand-fan": "Compass",
  lotus: "Shield",
  train: "Plane",
  "banyan-tree": "Audio",
};

/** Material Symbols ligature name for each card id. */
const JODI_MATERIAL_ICON: Record<string, string> = {
  "auto-rickshaw": "cake",
  "chai-glass": "rocket_launch",
  "filter-coffee": "emoji_events",
  kite: "diamond",
  dosa: "bolt",
  "steel-dabba": "local_fire_department",
  diya: "star",
  "brass-bell": "favorite",
  mango: "local_cafe",
  coconut: "music_note",
  umbrella: "beach_access",
  scooter: "anchor",
  "cricket-bat": "photo_camera",
  "carrom-striker": "key",
  tabla: "bedtime",
  "peacock-feather": "wb_sunny",
  jhumka: "eco",
  matka: "pets",
  "pressure-cooker": "local_pizza",
  "lock-and-key": "casino",
  "hand-fan": "explore",
  lotus: "shield",
  train: "flight",
  "banyan-tree": "headphones",
};

export function JodiIcon({ symbol, className }: { symbol: string; className?: string }) {
  const icon = JODI_MATERIAL_ICON[symbol];
  if (!icon) return null;
  return (
    <span className={`material-symbols-outlined jodi-icon-glyph ${className ?? ""}`} aria-hidden="true">
      {icon}
    </span>
  );
}
