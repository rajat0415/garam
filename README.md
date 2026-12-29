# GARAM

A mobile-first game: one group passes one hot core through WhatsApp links and keeps a shared streak alive.

Stack: Next.js (App Router) for both frontend and API routes, MongoDB Atlas for storage, deployed on Render as a
single always-on Node process (`server.ts`, a custom server) so a WebSocket layer can push live updates instead of
relying on polling alone. No cron — every expiry (melt, link timeout, midnight rollover) is computed lazily when
someone loads a page or takes an action. See `CLAUDE.md` for the full rules reference, including the "Live push"
section on how the WebSocket layer works.

## 1. Set up MongoDB Atlas (free tier)

1. Go to [mongodb.com/cloud/atlas/register](https://www.mongodb.com/cloud/atlas/register) and create a free account.
2. Create a new **Project** (any name, e.g. "garam").
3. Inside the project, click **Build a Database** → choose **M0 Free**. Pick any cloud/region close to your
   players. Click **Create**.
4. **Database user**: when prompted, create a username and a strong password. Save both — you'll need them for the
   connection string. (You can also add one later under **Database Access**.)
5. **Network access**: under **Network Access**, add an IP entry of `0.0.0.0/0` ("Allow access from anywhere"), since
   Render's IP isn't fixed either. The database is still protected by the username/password.
6. Once the cluster is up, click **Connect** → **Drivers** → copy the connection string. It looks like:
   ```
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
   ```
7. Replace `<username>` and `<password>` with the values from step 4. This full string is your `MONGODB_URI`.
8. Pick a database name (anything, e.g. `garam`) — this is `MONGODB_DB_NAME`. The app creates all collections and
   indexes automatically on first use; you don't need to create anything manually in Atlas.

## 2. Local development

```bash
cp .env.local.example .env.local
```

Fill in `.env.local`:

| Variable | Value |
|---|---|
| `MONGODB_URI` | The connection string from step 1.7 above |
| `MONGODB_DB_NAME` | `garam` (or whatever you chose) |
| `AUTH_SECRET` | A long random string — generate one with `openssl rand -hex 32` |
| `ADMIN_SECRET` | Another long random string (gate for `/admin`) — generate the same way |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | From a Google Cloud Console OAuth client (see `src/lib/auth/google.ts`) |
| `NEXT_PUBLIC_BASE_URL` | `http://localhost:3000` for local dev |

Then:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To test from a phone on the same Wi-Fi, set `NEXT_PUBLIC_BASE_URL` to `http://<your-laptop-LAN-IP>:3000` and add that
IP to `allowedDevOrigins` in `next.config.ts`, then restart `npm run dev`.

## 3. Deploy to Render

The app runs as a single always-on Node web service (not serverless functions), since the WebSocket push layer in
`server.ts` needs a persistent process to hold open connections and watch MongoDB Change Streams.

1. Push this repo to GitHub (already set up if you're reading this from a clone of it).
2. On [render.com](https://render.com), click **New → Web Service** and connect the repo.
3. Configure the service:
   - **Build command**: `npm install && npm run build`
   - **Start command**: `npm run start` (runs `server.ts` via `tsx`, not `next start`)
   - **Instance type**: a paid plan (e.g. Starter), **not** Free — Render's free tier sleeps after 15 minutes idle,
     which would drop every open WebSocket connection and defeat the point of this setup.
4. Add the environment variables under **Environment**:
   - `MONGODB_URI`
   - `MONGODB_DB_NAME`
   - `AUTH_SECRET`
   - `ADMIN_SECRET`
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
   - `NEXT_PUBLIC_BASE_URL` — set this to your Render URL, e.g. `https://garam.onrender.com` (or your custom domain
     once mapped). Pass links, share cards, OG images, and the Google OAuth redirect URI all depend on this being
     correct and public.
5. In Google Cloud Console, add `https://<your-render-url>/api/auth/google/callback` as an authorized redirect URI
   on your OAuth client.
6. Click **Create Web Service**. Render builds and deploys on every push to your connected branch.
7. If you later add a custom domain, update `NEXT_PUBLIC_BASE_URL` (and the Google OAuth redirect URI) and redeploy.

## 4. Verify it's working

- Open the deployed URL, create a group, and confirm you land on the group home page.
- Tap "Take it", confirm the core visual and timer work, then "Let go" before it melts.
- Share a pass link (native share sheet or copy link) to a second phone/browser and confirm it can claim the core.
- Visit `/admin` and enter your `ADMIN_SECRET` to see live metrics.

## Admin page

`/admin` is unlisted (not linked from the app) and gated by `ADMIN_SECRET`. It shows players/day, retention, melts,
pass-link take rates, average time-to-take, and per-group streak history — all computed directly from the database,
no outside analytics.

## Project structure

- `src/lib/rules/` — pure, unit-tested game rules (melt timing, points, streak, cooldowns, quiet hours).
- `src/lib/db/atomicActions.ts` — every state transition as a single atomic `findOneAndUpdate`, which is what makes
  concurrent taps (two phones racing for the same core) race-safe without database transactions.
- `src/lib/engine/` — orchestration that wires rules + DB together (take/let-go/pass flows, lazy expiry, metrics).
- `src/app/api/` — API routes, served by Next's request handler inside `server.ts`'s custom server.
- `src/app/` — pages (group home, hold, pass-link landing, leaderboard, trail, admin, privacy).
- `server.ts` — the custom server: wraps Next's request handler, runs the WebSocket push layer, and watches MongoDB
  Change Streams. Replaces `next start`; see CLAUDE.md's "Live push" section for how it works.

## Testing

```bash
npx tsc --noEmit   # typecheck
npm run lint       # eslint
npm test           # vitest — rules engine + race-condition tests
npm run build      # production build
```
