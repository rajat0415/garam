"use client";

import { useEffect, useRef } from "react";

interface Spark {
  angle: number;
  radius: number;
  speed: number;
  life: number;
  maxLife: number;
}

interface Crack {
  points: { x: number; y: number }[];
}

/** Deep red -> orange -> white-hot, per the spec's color ramp. */
function heatColor(heat: number, alpha = 1): string {
  const h = Math.max(0, Math.min(1, heat));
  // 0: deep red (140,20,10), 0.6: orange (235,110,20), 1: white-hot (255,245,210)
  let r: number, g: number, b: number;
  if (h < 0.6) {
    const t = h / 0.6;
    r = 140 + t * (235 - 140);
    g = 20 + t * (110 - 20);
    b = 10 + t * (20 - 10);
  } else {
    const t = (h - 0.6) / 0.4;
    r = 235 + t * (255 - 235);
    g = 110 + t * (245 - 110);
    b = 20 + t * (210 - 20);
  }
  return `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
}

function makeCracks(seed: number, count: number): Crack[] {
  // Deterministic-ish jagged lines from the center outward, so they don't
  // visibly "jump" between re-renders at the same heat.
  const cracks: Crack[] = [];
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s % 1000) / 1000;
  };
  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * Math.PI * 2 + rand() * 0.5;
    const points: { x: number; y: number }[] = [];
    let angle = baseAngle;
    let radius = 0.12;
    for (let seg = 0; seg < 4; seg++) {
      radius += 0.08 + rand() * 0.08;
      angle += (rand() - 0.5) * 0.5;
      points.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    cracks.push({ points });
  }
  return cracks;
}

export default function CoreCanvas({
  heat,
  size = 200,
  intense = false,
  className,
}: {
  heat: number;
  size?: number;
  intense?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heatRef = useRef(heat);

  useEffect(() => {
    heatRef.current = heat;
  }, [heat]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cracks = makeCracks(42, 6);
    const sparks: Spark[] = [];
    const cx = size / 2;
    const cy = size / 2;
    const baseRadius = size * 0.38;

    let raf = 0;
    let t = 0;
    let lastSpawn = 0;

    function draw(time: number) {
      if (!ctx) return;
      const h = heatRef.current;
      t = reducedMotion ? 0 : time / 1000;
      ctx.clearRect(0, 0, size, size);

      // Heat haze: slow, gentle outer glow pulse (reduced motion: static).
      const pulse = reducedMotion ? 0 : Math.sin(t * 1.3) * 0.04;
      const glowRadius = baseRadius * (1.5 + pulse + h * 0.3);
      const haze = ctx.createRadialGradient(cx, cy, baseRadius * 0.6, cx, cy, glowRadius);
      haze.addColorStop(0, heatColor(h, 0.25 + h * 0.15));
      haze.addColorStop(1, heatColor(h, 0));
      ctx.fillStyle = haze;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Core body.
      const wobble = reducedMotion ? 0 : Math.sin(t * 2.1) * 0.015 * (intense ? 2 : 1);
      const r = baseRadius * (1 + wobble);
      const body = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
      body.addColorStop(0, heatColor(Math.min(1, h + 0.25), 1));
      body.addColorStop(0.7, heatColor(h, 1));
      body.addColorStop(1, heatColor(Math.max(0, h - 0.2), 1));
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Cracks: darker fissures that glow brighter as heat rises.
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const crack of cracks) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (const p of crack.points) {
          ctx.lineTo(cx + p.x * r * 1.6, cy + p.y * r * 1.6);
        }
        const glowFlicker = reducedMotion ? 0 : Math.sin(t * 3 + crack.points[0].x * 10) * 0.1;
        ctx.strokeStyle = heatColor(Math.min(1, h + 0.3 + glowFlicker), 0.8);
        ctx.lineWidth = 2;
        ctx.shadowColor = heatColor(1, 0.6);
        ctx.shadowBlur = 4 + h * 6;
        ctx.stroke();
      }
      ctx.restore();

      // Sparks: only once reasonably hot, and never when reduced motion is on.
      if (!reducedMotion && h > 0.45 && time - lastSpawn > (intense ? 90 : 220)) {
        lastSpawn = time;
        if (sparks.length < (intense ? 24 : 10)) {
          sparks.push({
            angle: Math.random() * Math.PI * 2,
            radius: r * (0.85 + Math.random() * 0.15),
            speed: 20 + Math.random() * 30,
            life: 0,
            maxLife: 0.6 + Math.random() * 0.5,
          });
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += 1 / 60;
        if (s.life > s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const dist = s.radius + s.speed * s.life;
        const x = cx + Math.cos(s.angle) * dist;
        const y = cy + Math.sin(s.angle) * dist;
        const alpha = 1 - s.life / s.maxLife;
        ctx.fillStyle = heatColor(1, alpha * 0.9);
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = reducedMotion ? 0 : requestAnimationFrame(draw);
    }

    if (reducedMotion) {
      draw(0);
    } else {
      raf = requestAnimationFrame(draw);
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [size, intense]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={className}
      aria-label="The core"
      role="img"
    />
  );
}
