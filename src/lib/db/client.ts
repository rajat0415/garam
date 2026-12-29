import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI;
// `||`, not `??`: a blank MONGODB_DB_NAME (set but empty) must also fall
// back, or the driver silently uses Mongo's own default "test" database.
const dbName = process.env.MONGODB_DB_NAME || "garam";

declare global {
  var _garamMongoClientPromise: Promise<MongoClient> | undefined;
}

function createClientPromise(): Promise<MongoClient> {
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
  return client.db(dbName);
}
