import { MongoClient, type Db } from "mongodb";

declare global {
  var _garamMongoClientPromise: Promise<MongoClient> | undefined;
}

// Read lazily (inside the function), not at module top-level: under the
// custom server (server.ts), env vars are only loaded via loadEnvConfig()
// *after* this module is first imported, so a top-level `const uri =
// process.env.MONGODB_URI` would capture `undefined` permanently. Reading it
// inside the function means it's always read after env loading has happened,
// regardless of which entry point (Next's own, or the custom server) gets
// here first.
function createClientPromise(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to .env.local (see README).");
  }
  const client = new MongoClient(uri);
  return client.connect();
}

// Reuse the client across hot reloads in dev and across invocations on the
// same warm serverless instance in prod. Lazy so importing this module never
// throws at build/collection time when no env is configured yet.
function getClientPromise(): Promise<MongoClient> {
  if (!global._garamMongoClientPromise) {
    global._garamMongoClientPromise = createClientPromise();
  }
  return global._garamMongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getClientPromise();
  // `||`, not `??`: a blank MONGODB_DB_NAME (set but empty) must also fall
  // back, or the driver silently uses Mongo's own default "test" database.
  const dbName = process.env.MONGODB_DB_NAME || "garam";
  return client.db(dbName);
}
