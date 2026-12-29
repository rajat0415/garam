"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MUTE_KEY = "garam_muted";

function readStoredMute(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(MUTE_KEY) === "1";
}

/**
 * Low hum + heartbeat that speeds up with urgency (0..1), plus vibration
 * where supported. Must be started from a real user gesture (the "Take it"
 * tap) -- browsers block audio otherwise. Respects a persisted mute choice.
 *
 * Internals read from refs rather than React state, so the recursive
 * setTimeout heartbeat chain always sees the current mute/urgency value
 * instead of whatever was captured in a stale closure at schedule time.
 */
export function useGaramSound() {
  const ctxRef = useRef<AudioContext | null>(null);
  const humGainRef = useRef<GainNode | null>(null);
  const humOscRef = useRef<OscillatorNode | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const urgencyRef = useRef(0);
  const mutedRef = useRef(readStoredMute());
  const [muted, setMuted] = useState(readStoredMute);

  const toggleMuted = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    if (humGainRef.current) {
      humGainRef.current.gain.value = next ? 0 : 0.05;
    }
    setMuted(next);
  }, []);

  function beat() {
    const ctx = ctxRef.current;
    if (!ctx || mutedRef.current) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.14]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 55;
      gain.gain.setValueAtTime(0, now + offset);
      gain.gain.linearRampToValueAtTime(0.25, now + offset + 0.02);
      gain.gain.linearRampToValueAtTime(0, now + offset + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate([40, 80, 40]);
      } catch {
        // vibration not actually supported on this device; ignore
      }
    }
  }

  function scheduleNextBeat() {
    // 1100ms at low urgency down to ~400ms at full urgency.
    const interval = 1100 - urgencyRef.current * 700;
    heartbeatTimerRef.current = window.setTimeout(() => {
      beat();
      scheduleNextBeat();
    }, interval);
  }

  const start = useCallback(() => {
    if (ctxRef.current) return;
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    ctxRef.current = ctx;

    const hum = ctx.createOscillator();
    const gain = ctx.createGain();
    hum.type = "sine";
    hum.frequency.value = 58;
    gain.gain.value = mutedRef.current ? 0 : 0.05;
    hum.connect(gain).connect(ctx.destination);
    hum.start();
    humOscRef.current = hum;
    humGainRef.current = gain;

    scheduleNextBeat();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scheduleNextBeat/beat read everything through refs, so any render's copy of them behaves identically
  }, []);

  const setUrgency = useCallback((value: number) => {
    urgencyRef.current = Math.max(0, Math.min(1, value));
    if (humOscRef.current && ctxRef.current) {
      humOscRef.current.frequency.setTargetAtTime(58 + urgencyRef.current * 40, ctxRef.current.currentTime, 0.3);
    }
  }, []);

  const stop = useCallback(() => {
    if (heartbeatTimerRef.current) {
      window.clearTimeout(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    humOscRef.current?.stop();
    humOscRef.current = null;
    humGainRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  return { start, stop, setUrgency, muted, toggleMuted };
}
