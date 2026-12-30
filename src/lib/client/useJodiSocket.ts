"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { JodiRoomView } from "@/lib/engine/jodiRooms";
import { pushSample, median, percentile95 } from "./liveSocketMath";

export interface JodiDebugStats {
  pingMedianMs: number | null;
  pingP95Ms: number | null;
  flipToOpponentMedianMs: number | null;
  flipToOpponentP95Ms: number | null;
}

interface UseJodiSocketResult {
  connected: boolean;
  /** Returns true if the flip was sent over the socket; false means the caller should fall back to an HTTP POST. */
  sendFlip: (position: number, moveId: string, version: number) => boolean;
  /** Tells the room this player has actually shown flips up to `upTo` -- see the CLIENT replay contract in CLAUDE.md. */
  sendReplayAck: (upTo: number) => boolean;
  debugStats: JodiDebugStats;
}

/**
 * Jodi's live-state socket -- same design as Connect4's useC4Socket.ts: the
 * state itself arrives directly over this connection (see jodiRooms.ts's
 * broadcastRoom), not a wake-up signal that triggers a separate fetch.
 * `debug` turns on the same ping/offset calibration loop so a ?debug=1 panel
 * can show real cross-device timing.
 */
export function useJodiSocket(
  gameId: string | null,
  onState: (view: JodiRoomView) => void,
  onFlipRejected: (moveId: string, reason: string) => void,
  debug: boolean,
): UseJodiSocketResult {
  const [connected, setConnected] = useState(false);
  const [debugStats, setDebugStats] = useState<JodiDebugStats>({
    pingMedianMs: null,
    pingP95Ms: null,
    flipToOpponentMedianMs: null,
    flipToOpponentP95Ms: null,
  });

  const socketRef = useRef<WebSocket | null>(null);
  const onStateRef = useRef(onState);
  const onFlipRejectedRef = useRef(onFlipRejected);
  const lastVersionRef = useRef(-1);
  const pingSamplesRef = useRef<number[]>([]);
  const offsetSamplesRef = useRef<number[]>([]);
  const flipToOpponentSamplesRef = useRef<number[]>([]);

  useEffect(() => {
    onStateRef.current = onState;
  }, [onState]);

  useEffect(() => {
    onFlipRejectedRef.current = onFlipRejected;
  }, [onFlipRejected]);

  useEffect(() => {
    if (!gameId || typeof window === "undefined") return;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws?room=${encodeURIComponent(`jodi:${gameId}`)}`);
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

      if (data.type === "flipRejected" && typeof data.moveId === "string" && typeof data.reason === "string") {
        onFlipRejectedRef.current(data.moveId, data.reason);
        return;
      }

      if (data.type === "state") {
        const view = data as unknown as JodiRoomView;
        // Strictly older is ignored (out-of-order delivery); the same
        // version can legitimately repeat (a presence-only broadcast).
        if (typeof view.version === "number") {
          if (view.version < lastVersionRef.current) return;
          lastVersionRef.current = view.version;
        }
        if (debug && typeof view.broadcastAt === "number" && offsetSamplesRef.current.length > 0) {
          const estServerTimeNow = Date.now() + median(offsetSamplesRef.current)!;
          const flipToOpponentMs = estServerTimeNow - view.broadcastAt;
          flipToOpponentSamplesRef.current = pushSample(flipToOpponentSamplesRef.current, flipToOpponentMs);
          setDebugStats((prev) => ({
            ...prev,
            flipToOpponentMedianMs: median(flipToOpponentSamplesRef.current),
            flipToOpponentP95Ms: percentile95(flipToOpponentSamplesRef.current),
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

  const sendFlip = useCallback((position: number, moveId: string, version: number): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "flip", position, moveId, version }));
    return true;
  }, []);

  const sendReplayAck = useCallback((upTo: number): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "replayAck", upTo }));
    return true;
  }, []);

  return { connected, sendFlip, sendReplayAck, debugStats };
}
