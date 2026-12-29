/** Same red -> orange -> white-hot ramp as the canvas core, for server-rendered cards. */
export function heatColorRgb(heat: number): { r: number; g: number; b: number } {
  const h = Math.max(0, Math.min(1, heat));
  if (h < 0.6) {
    const t = h / 0.6;
    return { r: Math.round(140 + t * (235 - 140)), g: Math.round(20 + t * (110 - 20)), b: Math.round(10 + t * (20 - 10)) };
  }
  const t = (h - 0.6) / 0.4;
  return { r: Math.round(235 + t * (255 - 235)), g: Math.round(110 + t * (245 - 110)), b: Math.round(20 + t * (210 - 20)) };
}

export function heatColorCss(heat: number, alpha = 1): string {
  const { r, g, b } = heatColorRgb(heat);
  return `rgba(${r},${g},${b},${alpha})`;
}
