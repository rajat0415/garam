import { createServer } from "node:http";
import { parse } from "node:url";
import { loadEnvConfig } from "@next/env";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { getDb } from "./src/lib/db/client";

// The `next()` programmatic API (unlike the `next start` CLI it replaces)
// does not load .env.local on its own -- this is the documented fix for
// custom servers. Must run before `next({dev})` below, or before anything
// else that reads process.env (e.g. getDb() inside watchCollection).
loadEnvConfig(process.cwd());

/**
 * Custom server (replaces `next start`) so a persistent WebSocket server and
 * MongoDB Change Stream watcher can live in the same always-on process --
 * neither is possible in Vercel's serverless functions. The sockets are a
 * pure wake-up signal, never a data channel: every game/view-fetching
 * endpoint and its validation/fairness logic is completely unchanged. See
 * CLAUDE.md's "Live push" section for the full design rationale.
 */

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT) || 3000;
const app = next({ dev });
const handle = app.getRequestHandler();

type Room = string; // "c4:<gameId>" | "jodi:<gameId>" | "garam:<groupId>"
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
  if (collectionName === "c4Games") return `c4:${id}`;
  if (collectionName === "jodiGames") return `jodi:${id}`;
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
 * a dropped stream shouldn't take the others down with it.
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

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url ?? "/", true);
    handle(req, res, parsedUrl);
  });

  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket, req) => {
    const { query } = parse(req.url ?? "", true);
    const room = typeof query.room === "string" ? query.room : null;
    if (!room) {
      socket.close();
      return;
    }
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room)!.add(socket);
    socket.on("close", () => {
      rooms.get(room)?.delete(socket);
      if (rooms.get(room)?.size === 0) rooms.delete(room);
    });
  });

  for (const collectionName of ["c4Games", "jodiGames", "cores", "players", "holds", "passLinks"]) {
    watchCollection(collectionName);
  }

  server.listen(port, () => {
    console.log(`> Ready on http://localhost:${port} (custom server, WebSocket push on /ws)`);
  });
});
