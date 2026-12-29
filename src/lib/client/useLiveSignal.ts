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
    const url = `${protocol}://${window.location.host}/ws?room=${encodeURIComponent(room)}`;
    const ws = new WebSocket(url);
    // TEMPORARY debug logging -- remove once live push is confirmed working on Render.
    console.log(`[useLiveSignal] connecting ${url}`);
    ws.onopen = () => console.log(`[useLiveSignal] open ${room}`);
    ws.onmessage = () => {
      console.log(`[useLiveSignal] message ${room}`);
      onSignalRef.current();
    };
    ws.onerror = (e) => console.log(`[useLiveSignal] error ${room}`, e);
    ws.onclose = (e) => console.log(`[useLiveSignal] close ${room} code=${e.code} reason=${e.reason}`);

    return () => ws.close();
  }, [room]);
}
