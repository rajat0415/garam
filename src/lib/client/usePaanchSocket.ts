"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PaanchRoomView } from "@/lib/engine/paanchRooms";
import { pushSample, median, percentile95 } from "./liveSocketMath";

export interface PaanchDebugStats {
  pingMedianMs: number | null;
  pingP95Ms: number | null;
  guessToOpponentMedianMs: number | null;
  guessToOpponentP95Ms: number | null;
}

interface UsePaanchSocketResult {
  connected: boolean;
  /** Returns true if the guess was sent over the socket; false means the caller should fall back to an HTTP POST. */
  sendGuess: (word: string, guessId: string, version?: number) => boolean;
  sendRematchRequest: () => boolean;
  debugStats: PaanchDebugStats;
}

/**
 * Paanch's live-state socket -- same design as Connect4/Jodi's: the state
 * itself arrives directly over this connection (see paanchRooms.ts's
 * broadcastRoom), not a wake-up signal that triggers a separate fetch.
 */
export function usePaanchSocket(
  gameId: string | null,
  onState: (view: PaanchRoomView) => void,
  onGuessRejected: (guessId: string, reason: string) => void,
  debug: boolean,
): UsePaanchSocketResult {
  const [connected, setConnected] = useState(false);
  const [debugStats, setDebugStats] = useState<PaanchDebugStats>({
    pingMedianMs: null,
    pingP95Ms: null,
    guessToOpponentMedianMs: null,
    guessToOpponentP95Ms: null,
  });

  const socketRef = useRef<WebSocket | null>(null);
  const onStateRef = useRef(onState);
  const onGuessRejectedRef = useRef(onGuessRejected);
  const lastVersionRef = useRef(-1);
  const pingSamplesRef = useRef<number[]>([]);
  const offsetSamplesRef = useRef<number[]>([]);
  const guessToOpponentSamplesRef = useRef<number[]>([]);

  useEffect(() => {
    onStateRef.current = onState;
  }, [onState]);

  useEffect(() => {
    onGuessRejectedRef.current = onGuessRejected;
  }, [onGuessRejected]);

  useEffect(() => {
    if (!gameId || typeof window === "undefined") return;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws?room=${encodeURIComponent(`paanch:${gameId}`)}`);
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

      if (data.type === "guessRejected" && typeof data.guessId === "string" && typeof data.reason === "string") {
        onGuessRejectedRef.current(data.guessId, data.reason);
        return;
      }

      if (data.type === "state") {
        const view = data as unknown as PaanchRoomView;
        if (typeof view.version === "number") {
          if (view.version < lastVersionRef.current) return;
          lastVersionRef.current = view.version;
        }
        if (debug && typeof view.broadcastAt === "number" && offsetSamplesRef.current.length > 0) {
          const estServerTimeNow = Date.now() + median(offsetSamplesRef.current)!;
          const guessToOpponentMs = estServerTimeNow - view.broadcastAt;
          guessToOpponentSamplesRef.current = pushSample(guessToOpponentSamplesRef.current, guessToOpponentMs);
          setDebugStats((prev) => ({
            ...prev,
            guessToOpponentMedianMs: median(guessToOpponentSamplesRef.current),
            guessToOpponentP95Ms: percentile95(guessToOpponentSamplesRef.current),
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

  const sendGuess = useCallback((word: string, guessId: string, version?: number): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "guess", word, guessId, version }));
    return true;
  }, []);

  const sendRematchRequest = useCallback((): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "rematchRequest" }));
    return true;
  }, []);

  return { connected, sendGuess, sendRematchRequest, debugStats };
}
