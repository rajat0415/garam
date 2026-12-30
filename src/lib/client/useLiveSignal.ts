"use client";

import { useEffect, useRef } from "react";

/**
 * Subscribes to a WebSocket "room" on the custom server (see server.ts) and
 * calls `onSignal` the instant that room's state changes server-side -- a
 * pure wake-up signal, not a data channel, so `onSignal` should just be the
 * component's existing poll/fetch function. If the socket never connects
 * (local `next dev`, which has no custom server, or a dropped connection)
 * this silently does nothing; the caller's own polling interval is the
 * fallback and keeps working regardless.
 */
export function useLiveSignal(room: string | null, onSignal: () => void): void {
  const onSignalRef = useRef(onSignal);
  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!room || typeof window === "undefined") return;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws?room=${encodeURIComponent(room)}`);
    ws.onmessage = () => onSignalRef.current();

    return () => ws.close();
  }, [room]);
}
