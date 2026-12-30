import { createServer } from "node:http";
import { parse } from "node:url";
import { loadEnvConfig } from "@next/env";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { getDb } from "./src/lib/db/client";
import { verifySignedId } from "./src/lib/auth/ids";
import { attachSocket, detachSocket, submitMove, registryInstanceId, flushAllRooms } from "./src/lib/engine/c4Rooms";
import {
  attachSocket as attachJodiSocket,
  detachSocket as detachJodiSocket,
  submitFlip,
  ackReplay,
  registryInstanceId as jodiRegistryInstanceId,
  flushAllRooms as flushAllJodiRooms,
} from "./src/lib/engine/jodiRooms";
import {
  attachSocket as attachPaanchSocket,
  detachSocket as detachPaanchSocket,
  submitGuess,
  requestRematch,
  registryInstanceId as paanchRegistryInstanceId,
  flushAllRooms as flushAllPaanchRooms,
} from "./src/lib/engine/paanchRooms";

// The `next()` programmatic API (unlike the `next start` CLI it replaces)
// does not load .env.local on its own -- this is the documented fix for
// custom servers. Must run before `next({dev})` below, or before anything
// else that reads process.env (e.g. getDb() inside watchCollection).
loadEnvConfig(process.cwd());

/**
 * Custom server (replaces `next start`) so a persistent WebSocket server and
 * MongoDB Change Stream watcher can live in the same always-on process --
 * neither is possible in Vercel's serverless functions.
 *
 * Two different live-play designs share this one socket server, on the same
 * `/ws` path, distinguished by the room-key prefix:
 *  - "garam:<groupId>" is a pure wake-up signal (see useLiveSignal.ts): a bare
 *    "update" message just tells the client to re-run its existing
 *    poll/fetch. Driven by MongoDB Change Streams.
 *  - "c4:<gameId>" and "jodi:<gameId>" carry the actual game state. The
 *    in-memory room (see c4Rooms.ts / jodiRooms.ts) is the live source of
 *    truth; Mongo is a durability record written after the fact, not read on
 *    the hot path. See CLAUDE.md's "Live push" section for the full design
 *    rationale.
 */

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT) || 3000;
const app = next({ dev });
const handle = app.getRequestHandler();

type Room = string; // "jodi:<gameId>" | "garam:<groupId>" -- c4 rooms are handled separately, see below
const rooms = new Map<Room, Set<WebSocket>>();

function broadcast(room: Room): void {
  const sockets = rooms.get(room);
  if (!sockets) return;
  for (const socket of sockets) {
    if (socket.readyState === WebSocket.OPEN) socket.send("update");
  }
}

function roomForChange(collectionName: string, documentKey: { _id: unknown }, fullDocument: Record<string, unknown> | null): Room | null {
  const id = String(documentKey._id);
  if (collectionName === "cores") return `garam:${id}`;
  if (collectionName === "players" || collectionName === "holds" || collectionName === "passLinks") {
    const groupId = fullDocument?.groupId;
    return typeof groupId === "string" ? `garam:${groupId}` : null;
  }
  return null;
}

/**
 * One change stream per collection (not a single db-level watch()) --
 * collection-level change streams are the most broadly supported form on
 * Atlas shared/free tiers. Each stream independently retries on error, since
 * a dropped stream shouldn't take the others down with it. Neither c4Games
 * nor jodiGames is in this list anymore -- both live in memory now (see
 * c4Rooms.ts / jodiRooms.ts) and push their own state directly, not through
 * Mongo.
 */
async function watchCollection(collectionName: string): Promise<void> {
  const db = await getDb();
  for (;;) {
    try {
      const stream = db.collection(collectionName).watch([], { fullDocument: "updateLookup" });
      for await (const change of stream) {
        if (!("documentKey" in change)) continue;
        const fullDocument = "fullDocument" in change ? (change.fullDocument as Record<string, unknown> | null) : null;
        const room = roomForChange(collectionName, change.documentKey, fullDocument);
        if (room) broadcast(room);
      }
    } catch (err) {
      console.error(`[changestream:${collectionName}] error, retrying in 2s`, err);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

/** Parses the one cookie this app's WebSocket auth needs, without pulling in a cookie library. */
function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

/** Same-origin check for the socket handshake -- moves now flow over this socket, so (unlike the old bare wake-up signal) it must not accept a connection from another origin. */
function originIsAllowed(req: { headers: { origin?: string; host?: string } }): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url ?? "/", true);
    handle(req, res, parsedUrl);
  });

  const wss = new WebSocketServer({ server, path: "/ws" });
  console.log(`[c4Rooms] registry instance ${registryInstanceId()} (server.ts)`);
  console.log(`[jodiRooms] registry instance ${jodiRegistryInstanceId()} (server.ts)`);
  console.log(`[paanchRooms] registry instance ${paanchRegistryInstanceId()} (server.ts)`);

  wss.on("connection", (socket, req) => {
    const { query } = parse(req.url ?? "", true);
    const room = typeof query.room === "string" ? query.room : null;
    if (!room) {
      socket.close();
      return;
    }

    if (room.startsWith("c4:")) {
      void handleC4Connection(room.slice(3), socket, req);
      return;
    }

    if (room.startsWith("jodi:")) {
      void handleJodiConnection(room.slice(5), socket, req);
      return;
    }

    if (room.startsWith("paanch:")) {
      void handlePaanchConnection(room.slice(7), socket, req);
      return;
    }

    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room)!.add(socket);
    socket.on("close", () => {
      rooms.get(room)?.delete(socket);
      if (rooms.get(room)?.size === 0) rooms.delete(room);
    });
  });

  async function handleC4Connection(gameId: string, socket: WebSocket, req: import("node:http").IncomingMessage): Promise<void> {
    if (!originIsAllowed(req)) {
      socket.close(4003, "bad_origin");
      return;
    }
    const userId = verifySignedId(readCookie(req.headers.cookie, "garam_user"));
    if (!userId) {
      socket.close(4001, "unauthenticated");
      return;
    }

    const joined = await attachSocket(gameId, userId, socket);
    if (!joined.ok) {
      socket.close(4004, "not_a_player");
      return;
    }
    // attachSocket already broadcast this room's state to every connected
    // socket, including this new one -- covers both the very first load and
    // a reconnect, so there's no separate "send initial state" step needed.

    socket.on("message", (raw) => {
      let msg: unknown;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      const data = msg as Record<string, unknown>;

      if (data.type === "ping" && typeof data.t === "number") {
        socket.send(JSON.stringify({ type: "pong", t: data.t, serverNow: Date.now() }));
        return;
      }

      if (data.type === "move" && typeof data.col === "number" && typeof data.moveId === "string") {
        const moveId = data.moveId;
        void submitMove(gameId, { userId, col: data.col, moveId }).then((result) => {
          if (!result.ok && socket.readyState === socket.OPEN) {
            socket.send(JSON.stringify({ type: "moveRejected", moveId, reason: result.reason }));
          }
        });
      }
    });

    socket.on("close", () => {
      detachSocket(gameId, userId, socket);
    });
  }

  async function handleJodiConnection(gameId: string, socket: WebSocket, req: import("node:http").IncomingMessage): Promise<void> {
    if (!originIsAllowed(req)) {
      socket.close(4003, "bad_origin");
      return;
    }
    const userId = verifySignedId(readCookie(req.headers.cookie, "garam_user"));
    if (!userId) {
      socket.close(4001, "unauthenticated");
      return;
    }

    const joined = await attachJodiSocket(gameId, userId, socket);
    if (!joined.ok) {
      socket.close(4004, "not_a_player");
      return;
    }
    // attachJodiSocket already broadcast this room's state to every connected
    // socket, including this new one -- covers both the very first load and
    // a reconnect, so there's no separate "send initial state" step needed.

    socket.on("message", (raw) => {
      let msg: unknown;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      const data = msg as Record<string, unknown>;

      if (data.type === "ping" && typeof data.t === "number") {
        socket.send(JSON.stringify({ type: "pong", t: data.t, serverNow: Date.now() }));
        return;
      }

      if (data.type === "flip" && typeof data.position === "number" && typeof data.moveId === "string") {
        const moveId = data.moveId;
        const version = typeof data.version === "number" ? data.version : undefined;
        void submitFlip(gameId, { userId, position: data.position, moveId, version }).then((result) => {
          if (!result.ok && socket.readyState === socket.OPEN) {
            socket.send(JSON.stringify({ type: "flipRejected", moveId, reason: result.reason }));
          }
        });
        return;
      }

      if (data.type === "replayAck" && typeof data.upTo === "number") {
        void ackReplay(gameId, userId, data.upTo);
      }
    });

    socket.on("close", () => {
      detachJodiSocket(gameId, userId, socket);
    });
  }

  async function handlePaanchConnection(gameId: string, socket: WebSocket, req: import("node:http").IncomingMessage): Promise<void> {
    if (!originIsAllowed(req)) {
      socket.close(4003, "bad_origin");
      return;
    }
    const userId = verifySignedId(readCookie(req.headers.cookie, "garam_user"));
    if (!userId) {
      socket.close(4001, "unauthenticated");
      return;
    }

    const joined = await attachPaanchSocket(gameId, userId, socket);
    if (!joined.ok) {
      socket.close(4004, "not_a_player");
      return;
    }
    // attachPaanchSocket already broadcast this room's state to every
    // connected socket, including this new one -- covers both the very first
    // load and a reconnect, so there's no separate "send initial state" step.

    socket.on("message", (raw) => {
      let msg: unknown;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      const data = msg as Record<string, unknown>;

      if (data.type === "ping" && typeof data.t === "number") {
        socket.send(JSON.stringify({ type: "pong", t: data.t, serverNow: Date.now() }));
        return;
      }

      if (data.type === "guess" && typeof data.word === "string" && typeof data.guessId === "string") {
        const guessId = data.guessId;
        const version = typeof data.version === "number" ? data.version : undefined;
        void submitGuess(gameId, { userId, word: data.word, guessId, version }).then((result) => {
          if (!result.ok && socket.readyState === socket.OPEN) {
            socket.send(JSON.stringify({ type: "guessRejected", guessId, reason: result.reason }));
          }
        });
        return;
      }

      if (data.type === "rematchRequest") {
        void requestRematch(gameId, userId);
      }
    });

    socket.on("close", () => {
      detachPaanchSocket(gameId, userId, socket);
    });
  }

  for (const collectionName of ["cores", "players", "holds", "passLinks"]) {
    watchCollection(collectionName);
  }

  server.listen(port, () => {
    console.log(`> Ready on http://localhost:${port} (custom server, WebSocket push on /ws)`);
  });
});

// Render sends SIGTERM before killing the instance (a deploy, a restart) --
// every in-flight Connect4/Jodi save must actually land in Mongo first, or a
// move/flip made in the final seconds before a restart could be silently lost.
process.on("SIGTERM", () => {
  console.log("[server] SIGTERM received, flushing Connect4 + Jodi + Paanch room saves...");
  Promise.all([flushAllRooms(), flushAllJodiRooms(), flushAllPaanchRooms()])
    .catch((err) => console.error("[server] error flushing rooms on SIGTERM", err))
    .finally(() => process.exit(0));
});
