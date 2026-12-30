"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { C4RoomView } from "@/lib/engine/c4Rooms";

export interface C4DebugStats {
  pingMedianMs: number | null;
  pingP95Ms: number | null;
  moveToOpponentMedianMs: number | null;
  moveToOpponentP95Ms: number | null;
}

interface UseC4SocketResult {
  connected: boolean;
  /** Returns true if the move was sent over the socket; false means the caller should fall back to an HTTP POST. */
  sendMove: (col: number, moveId: string) => boolean;
  debugStats: C4DebugStats;
}

const SAMPLE_WINDOW = 40;

function pushSample(samples: number[], value: number): number[] {
  const next = [...samples, value];
  return next.length > SAMPLE_WINDOW ? next.slice(next.length - SAMPLE_WINDOW) : next;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function percentile95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return sorted[idx];
}

/**
 * Connect 4's live-state socket: the state itself arrives directly over this
 * connection (see c4Rooms.ts's broadcastRoom), not a wake-up signal that
 * triggers a separate fetch -- there's no refetch-after-push step anymore.
 * `debug` turns on a lightweight ping/offset calibration loop so a ?debug=1
 * panel can show real cross-device timing (see CLAUDE.md's "Live play"
 * section for how the numbers are derived).
 */
export function useC4Socket(
  gameId: string | null,
  onState: (view: C4RoomView) => void,
  onMoveRejected: (moveId: string, reason: string) => void,
  debug: boolean,
): UseC4SocketResult {
  const [connected, setConnected] = useState(false);
  const [debugStats, setDebugStats] = useState<C4DebugStats>({
    pingMedianMs: null,
    pingP95Ms: null,
    moveToOpponentMedianMs: null,
    moveToOpponentP95Ms: null,
  });

  const socketRef = useRef<WebSocket | null>(null);
  const onStateRef = useRef(onState);
  const onMoveRejectedRef = useRef(onMoveRejected);
  const lastVersionRef = useRef(-1);
  const pingSamplesRef = useRef<number[]>([]);
  const offsetSamplesRef = useRef<number[]>([]);
  const moveToOpponentSamplesRef = useRef<number[]>([]);

  useEffect(() => {
    onStateRef.current = onState;
  }, [onState]);

  useEffect(() => {
    onMoveRejectedRef.current = onMoveRejected;
  }, [onMoveRejected]);

  useEffect(() => {
    if (!gameId || typeof window === "undefined") return;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws?room=${encodeURIComponent(`c4:${gameId}`)}`);
    socketRef.current = ws;
    lastVersionRef.current = -1;

    let pingTimer: ReturnType<typeof setInterval> | null = null;

    function sendPing() {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping", t: Date.now() }));
    }

    ws.onopen = () => {
      setConnected(true);
      if (debug) {
        sendPing();
        pingTimer = setInterval(sendPing, 3000);
      }
    };

    ws.onmessage = (event) => {
      let msg: unknown;
      try {
        msg = JSON.parse(event.data as string);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      const data = msg as Record<string, unknown>;

      if (data.type === "pong" && typeof data.t === "number" && typeof data.serverNow === "number") {
        const now = Date.now();
        const rtt = now - data.t;
        // Standard midpoint NTP-style offset estimate: serverClock - clientClock.
        const offset = data.serverNow - (data.t + now) / 2;
        pingSamplesRef.current = pushSample(pingSamplesRef.current, rtt);
        offsetSamplesRef.current = pushSample(offsetSamplesRef.current, offset);
        setDebugStats((prev) => ({
          ...prev,
          pingMedianMs: median(pingSamplesRef.current),
          pingP95Ms: percentile95(pingSamplesRef.current),
        }));
        return;
      }

      if (data.type === "moveRejected" && typeof data.moveId === "string" && typeof data.reason === "string") {
        onMoveRejectedRef.current(data.moveId, data.reason);
        return;
      }

      if (data.type === "state") {
        const view = data as unknown as C4RoomView;
        // Strictly older is ignored (out-of-order delivery); the same version
        // can legitimately repeat (a presence-only broadcast -- disconnect or
        // reconnect -- doesn't bump the game version, only its players[] data).
        if (typeof view.version === "number") {
          if (view.version < lastVersionRef.current) return;
          lastVersionRef.current = view.version;
        }
        if (debug && typeof view.broadcastAt === "number" && offsetSamplesRef.current.length > 0) {
          const estServerTimeNow = Date.now() + median(offsetSamplesRef.current)!;
          const moveToOpponentMs = estServerTimeNow - view.broadcastAt;
          moveToOpponentSamplesRef.current = pushSample(moveToOpponentSamplesRef.current, moveToOpponentMs);
          setDebugStats((prev) => ({
            ...prev,
            moveToOpponentMedianMs: median(moveToOpponentSamplesRef.current),
            moveToOpponentP95Ms: percentile95(moveToOpponentSamplesRef.current),
          }));
        }
        onStateRef.current(view);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      if (pingTimer) clearInterval(pingTimer);
    };

    return () => {
      if (pingTimer) clearInterval(pingTimer);
      ws.close();
      socketRef.current = null;
    };
  }, [gameId, debug]);

  const sendMove = useCallback((col: number, moveId: string): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "move", col, moveId }));
    return true;
  }, []);

  return { connected, sendMove, debugStats };
}
