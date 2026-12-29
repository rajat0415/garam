# GARAM

A mobile-first games site, not a single game: nickname + area entry (`/`) leads
to a game picker (`/games`), which currently lists three games:
1. **GARAM** — one group passes one hot core through WhatsApp links and keeps a
   shared streak alive. The original, still the flagship game.
2. **Connect 4** — 1-on-1, matched with another player in the same area.
3. **Jodi** (memory match — see "Jodi" section below) — 1-on-1, 24 pairs on a
   shared 48-card board, against another player in the same area or a
   computer opponent.
First goal: a 7-day test with ~15 friends.

## Accounts (changed by explicit user decision, was anonymous nickname entry)
- Sign-in is Google OAuth, hand-rolled against Google's endpoints (not
  NextAuth/Auth.js) — `src/lib/auth/google.ts` (`googleAuthUrl`,
  `exchangeCodeForIdentity`), `/api/auth/google/start` and `/api/auth/google/callback`.
  The CSRF-safe `state` param is `"<nonce>:<redirect-path>"`: the nonce half is
  checked against a short-lived `garam_oauth_state` cookie on return, the
  redirect half is sanitized (must be a same-app path) before ever being
  redirected to, to rule out an open redirect.
- One account per Google sub (`UserDoc` in `users`, `src/lib/engine/users.ts`),
  identified by a single signed `garam_user` cookie (`src/lib/auth/session.ts`)
  shared across every game — not per-game cookies anymore. `currentUserId()`/
  `currentUser()` read it; `currentPlayerInGroup(groupId)` additionally resolves
  the GARAM `PlayerDoc` for that account in a given group.
- A brand-new account has `nickname: null` until it sets one (`/api/me/nickname`,
  `setNickname` in `users.ts`). Nicknames are globally unique across the whole
  site now (a unique partial index on `nicknameKey`, allowing many `null`s
  pre-onboarding) — not per-group/per-game anymore, since there is only one
  identity per person now.
- `/` (`page.tsx`): checks `/api/me` on load. Not signed in → "Continue with
  Google" button. Signed in but no nickname → a one-time nickname entry screen
  (not a separate page — shown right there). Signed in with a nickname →
  resolves/caches the GPS area (`src/lib/client/identity.ts`, now area-only,
  `localStorage` key `garam_area` — nickname is never cached client-side
  anymore, it lives on the account) and redirects to `/games`. Its look (brand
  emblem + wordmark over a card with the sign-in/nickname step inside) follows
  a reference the user supplied (`garam_nickname_entry.html`), the same
  satin-dark palette and Plus Jakarta Sans/DM Sans fonts as Connect 4's
  redesign. Scoped to `/` only via a font-var wrapper div in `page.tsx` (same
  pattern as `src/app/c4/layout.tsx`) and `home-*` classes in
  `src/app/globals.css`, so `/games` and the rest of GARAM are untouched.
- `/games` (`GamesClient.tsx`) reads the cached area and `/api/me`'s profile,
  offers each game as a card (POSTs just `{area}` to that game's "enter"
  endpoint — nickname comes from the account server-side), and has a profile
  icon next to `LogoutButton` that opens `ProfilePopup` (by explicit user
  decision, now just nickname + inline rename + delete account — no
  points/stats shown there anymore; those still live on `/leaderboard`).
  `LogoutButton` clears the cached area and calls `/api/logout`
  (`clearUserCookie`), then does a hard `window.location.href` navigation (not
  `router.push`) to dodge a Router Cache bug where a soft nav reactivates the
  stale, already-mounted `/` page instead of remounting it fresh.
- A platform-wide "N online" count sits next to the nickname/area line on
  `/games` — every account (not scoped to one area or one game) whose
  `UserDoc.lastActiveAt` is within `GARAM_CONFIG.platformPresence.onlineTimeoutMs`
  (30s) counts as online. `touchPresence` (`src/lib/engine/users.ts`) bumps
  `lastActiveAt` on every `/api/me` and `/api/presence` call; `GamesClient.tsx`
  polls `/api/presence` every `platformPresence.pollMs` (15s, a poll doubling
  as the heartbeat) once signed-in, same spirit as every other presence/poll
  pattern in this app, just platform-wide rather than per-game.
- A global leaderboard (`src/lib/engine/globalLeaderboard.ts`, `/api/leaderboard`,
  `/leaderboard` page, `GlobalLeaderboardClient.tsx`) ranks accounts by GARAM
  points, Connect 4 points, and the two combined — read fresh from `users` every
  call (not cached) so a rename shows up immediately. Separate from GARAM's own
  existing per-group weekly leaderboard (`src/lib/engine/leaderboard.ts`,
  `LeaderboardClient.tsx`), which is unchanged.
- Connect 4 credits `c4Wins`/`c4Losses`/`c4Draws`/`c4Points` to both accounts
  exactly once per game, right when it reaches a terminal status (a win/draw
  from a move, a presence-timeout forfeit, or an explicit "End game" forfeit)
  — see `creditC4Result` in `connect4.ts`. GARAM credits `garamPoints` to the
  account the moment a hold resolves safely (`letGo.ts`).
- Each game still owns its own gameplay state independently (GARAM's
  `PlayerDoc`, Connect 4's `C4GameDoc`) — only identity/auth and points are
  unified now. `PlayerDoc` carries a `userId` (denormalized `nickname`/
  `nicknameKey` snapshot at join time, not a live join against `users`) so a
  later rename doesn't retroactively relabel old GARAM history.
- Connect 4 matchmaking (`src/lib/engine/connect4.ts`): resumes a game you're
  already in for that area, else atomically joins someone else's single-player
  `waiting` game (same get-or-create-by-area spirit as GARAM groups), else starts
  a new waiting one. Moves use a `version` field as an optimistic-concurrency
  guard — the same "filter on expected current state" atomicity pattern as every
  GARAM core transition, just via a version number since board state is complex
  to filter on directly.
- Connect 4's look (smooth satin-disc arcade style, Plus Jakarta Sans display
  font + DM Sans body font + JetBrains Mono for the status-strip badge, coral/
  sky-blue discs, color-coded "arcade strip" status banner) follows a
  reference design the user supplied (`connect_4_smooth_redesign.html`, a
  second-pass restyle over the original `connect_4_match.html`). Scoped
  entirely to `/c4` -- fonts in `src/app/c4/layout.tsx`, colors/typography in
  the `c4-*` classes in `src/app/globals.css` -- so GARAM's own pages are
  untouched. The status strip's accent color (coral for P1's turn, sky for
  P2's, mint for a win, rose for a loss) is computed by the shared
  `statusVariant()` helper in `Connect4Client.tsx`, which both `StatusStrip`
  and the page-level background tint call so the two never drift out of sync.
  After a move, the board no longer dims (`disabled:opacity-40` was removed
  from the `Board` column buttons by explicit user decision -- it read as a
  harsh "disabled" look); instead, a `pointer-events-none`, absolutely
  positioned overlay behind all page content (`<main>` needs `relative z-0`
  so the overlay's `z-index: -1` is scoped to it, not escaped to a
  higher-up stacking context where it'd render under the page's own opaque
  background and be invisible) tints the whole page a low-opacity (7%)
  wash of whichever `ACCENT` color matches the current turn, with a
  `transition-colors duration-700` for a smooth shift -- "not high contrast,
  very low nice aesthetic contrast" per the user's own wording. Verified live
  via forged-cookie screenshots: pixel samples confirmed the tint is present
  and shifts from coral to sky as `turnSlot` flips.
- Connect 4 has an explicit "End game" control (`endC4Game` in
  `src/lib/engine/connect4.ts`, `POST /api/connect4/[gameId]/end`): a solo
  waiting lobby is just cancelled, an active match is forfeited to the other
  player immediately (no grace period -- unlike the presence timeout below,
  this is a deliberate choice), and a finished game is left untouched. There
  is no "Switch game" option inside a Connect 4 match -- only End game.
- Connect 4 moves render optimistically: `Connect4Client.tsx` drops the piece
  into the local board the instant a column is clicked (computed client-side
  from the board already in view), instead of waiting on the move's network
  round-trip -- removes the perceived lag of "click, then wait, then see it."
  The server remains the source of truth; the optimistic piece is discarded
  once the next poll confirms it (or on error). The most recently placed
  piece (`C4GameDoc.lastMove`, set by `applyC4Move`) gets a steady ring
  visible to both players; the 4 (or more) connected cells that won the game
  (`C4GameDoc.winningLine`, from `findWinningLine` in `src/lib/rules/connect4.ts`)
  pulse once the game ends -- both computed server-side so they're identical
  for both players and survive a refresh, not just a one-off animation.
  `POLL_MS` is 400ms (down from an original 1000ms): the mover sees their own
  drop instantly (the optimistic render above), but the *opponent* only sees
  it on their next poll tick, which lands somewhere between 0 and `POLL_MS`
  after the move -- so this constant directly is the felt "how late does the
  other player's screen update" delay the user reported (diagnosed live: it
  matched a 1000ms poll's average/worst case exactly). Dropping it to 400ms
  was safe to do precisely because of the heartbeat-write throttle above --
  the extra polls are now cheap reads, not extra write-concern round trips.
  Verified live (two real browser pages, forged cookies): the opponent's page
  reflected a drop in ~100ms with no interaction of its own.
- Connect 4 presence (`resolvePresence`/`touchPresence` in `src/lib/engine/connect4.ts`,
  `GARAM_CONFIG.c4Presence`): every view-poll or move from a player doubles as a
  heartbeat (`lastSeenAt`). No heartbeat for 10s marks them offline
  (`disconnectedSince` set); still offline 30s after that forfeits the match to
  the other player (`status: "abandoned"`, `winnerSlot` set) — lazy, recomputed
  on every read, no cron, same spirit as GARAM's `resolveLazyExpiry`. Coming back
  within the 30s window (another poll/move) clears the timer and nothing happens.
  `touchPresence`'s update filter only matches a player whose `lastSeenAt` is
  already older than `GARAM_CONFIG.presenceHeartbeatMinIntervalMs` (5s) or who's
  mid-disconnect — a poll that finds nothing to update writes nothing at all.
  This was a deliberate latency fix (diagnosed live, not theoretical): with
  `w=majority` in the Atlas connection string, every heartbeat write had been
  paying a full majority-write-concern round trip on literally every 1-2s poll
  from every active player; throttling the write to once per
  `presenceHeartbeatMinIntervalMs` cuts that write volume ~5x. Jodi's own
  `touchPresence` (`src/lib/engine/jodi.ts`) uses the identical throttled-filter
  shape, same reasoning. Verified live: back-to-back polls 0.4s apart only
  updated `lastSeenAt` on the first one.

## Jodi (memory match — built, all phases J1–J6 done)
Built as its own set of phases (J1–J6), separate from GARAM's phases below,
since it's a whole new game added after GARAM and Connect 4 were both already
live. Supabase Realtime (push notifications for live play) was in the user's
original spec but explicitly dropped by user decision — Jodi ships on
polling only (`GARAM_CONFIG.jodiPollMs`, 2s), the same pattern Connect4
already uses, and the polling fallback the spec itself calls for anyway.
- **J1 — rules engine:** `src/lib/rules/jodi.ts` — pure, DB-free board and
  turn logic. `JODI_SYMBOLS` is the canonical 24-symbol id list (doubles as
  the SVG asset name and screen-reader label once a card is flipped, J4).
  `shuffleJodiBoard` takes an injectable RNG so shuffling is testable.
  `flipJodiCard` is a pure reducer over `JodiCoreState`: a match scores a
  point and lets the same player go again; a mismatch doesn't resolve
  immediately — it sets `pendingMismatchAt` (now + `jodiMismatchDelayMs`) and
  blocks every further flip (`reason: "pending_mismatch"`, covering "ignore
  extra taps while two cards are open") until `resolveJodiMismatch` is called
  with a `now` past that deadline, which flips the pair back and passes the
  turn — lazy, no cron, same pattern as GARAM's melt/link expiry and
  Connect4's presence timeout. `jodiTurnTimeoutWinner` is the 24h stuck-turn
  rule (`GARAM_CONFIG.jodiTurnTimeout`): forfeits to the other player only if
  at least `minPairsForForfeit` (5) pairs were already found, otherwise the
  match is void. `jodiRematchStarter` alternates the starting player from
  whoever started the previous match. `src/lib/rules/jodiBot.ts` is the
  computer opponent's memory (see J5). Tests: `jodi.test.ts` (always-24-pairs,
  match-scores-and-replays, mismatch-passes-turn-after-delay,
  extra-taps-ignored, final-score-sums-to-24, draws at 12-12, the 24h rule at
  and below its 5-pair threshold, rematch alternation) and `jodiBot.test.ts`
  (memory capacity/forgetting, known-pair play, never using unwitnessed cards).
- **J2 — matchmaking, API, fairness:** `src/lib/engine/jodi.ts`, same
  get-or-create-by-area matchmaking spirit as Connect4 (`findOrJoinJodiGame`),
  atomic `findOneAndUpdate`s filtered on `version` (same optimistic-concurrency
  pattern as `C4GameDoc.version`). `/api/jodi/enter`, `/api/jodi/[gameId]`
  (view), `/api/jodi/[gameId]/flip`, `/api/jodi/[gameId]/end`,
  `/api/jodi/[gameId]/rematch`. Fairness: `getJodiView`'s `board` array is
  `null` for every index that isn't currently revealed or open — the real
  48-symbol `board` never leaves the server whole. `resolveJodiGame` is the
  lazy per-read/action resolver (mismatch auto-flip-back, 24h forfeit, and
  driving the bot's own turn -- see J5), same no-cron spirit as everything
  else here.
- **J3 — replay-on-return:** `JodiGameDoc.flipLog` (every flip, in order) plus
  a per-player `seenFlipCount`. `getJodiView`'s `pendingReplay` is
  `flipLog.slice(me.seenFlipCount)`, **including the symbol** for every
  entry (even a since-hidden mismatch) — safe because, by the time a player
  returns, that flip already happened live in front of the opponent and
  would have been visible to this player too had they been online; the only
  thing that must never leak is a card nobody has flipped yet. A present
  player's `seenFlipCount` auto-advances every time someone flips (in
  `attemptFlip`, for the mover and for anyone whose `lastSeenAt` is still
  within the normal online window) so a player who was live for a flip is
  never shown a "replay" of it — only a player who'd actually gone stale
  falls behind and gets the catch-up sequence on return. `JodiClient.tsx`
  plays the backlog back locally (one flip at a time, mismatches flipping
  back after ~1s) before `POST .../replay-ack` unblocks their own next move;
  a "Watch again" option re-runs the same snapshot.
- **J4 — visuals:** `src/components/jodi/JodiIcons.tsx` — 24 original,
  bold line-art SVGs (not copied art), one per `JODI_SYMBOLS` id, varied in
  silhouette (not just color) so they're distinguishable without relying on
  color alone; `JODI_LABELS` gives each a screen-reader name, announced only
  once a card is flipped. `.jodi-*` classes in `globals.css`: a 3D card flip
  (perspective + `backface-visibility`), a quick glow-pulse on match (with a
  chime via Web Audio, `JodiClient.tsx`), and a `prefers-reduced-motion`
  fallback that swaps the 3D rotation for a plain opacity cross-fade, per the
  spec. Same satin-dark palette/fonts as Connect4/home, scoped to `/jodi` via
  `src/app/jodi/layout.tsx` (same wrapper-div pattern as `c4/layout.tsx`).
- **J5 — computer opponent:** `src/lib/rules/jodiBot.ts`. `JodiBotMemory`
  only ever contains cards the bot has actually witnessed get flipped
  (its own flips and the human's, via `botWitnessCard` in `attemptFlip`),
  capped at `JODI_BOT_CAPACITY` entries (easy 8, medium 20, hard 48 ≈
  perfect memory) — oldest forgotten first. `chooseJodiBotFlip` plays a
  known match if one card is already open, else a known pair, else explores
  a card it hasn't seen (never peeking at the real board). A `vsComputer`
  match is a solo match (`findOrJoinJodiGame({vsComputer: true, botDifficulty})`);
  `resolveJodiGame` drives the bot's own turn(s) synchronously via
  `runBotTurn` the moment it becomes its turn (on the human's next
  poll/action), reusing its own ~1.2s mismatch delay before the turn
  actually passes back. Bot matches never credit `jodiWins/jodiLosses/
  jodiDraws/jodiPoints` (`creditJodiResult` returns early for
  `vsComputer` games) — no real second player to credit, and it would
  otherwise be free-farmable leaderboard points against a memory-capped
  opponent.
- **J6 — leaderboard + docs + verification:** `jodiWins`/`jodiLosses`/
  `jodiDraws`/`jodiPoints` on the account (`GARAM_CONFIG.jodiPoints`: win 10 /
  draw 5 / loss 2 — intentionally a different scale from Connect4's 3/1/0,
  since Jodi matches run longer), wired into `/leaderboard`
  (`GlobalLeaderboardClient`'s "Jodi" tab) and the profile popup. Verified
  live: a full 24-pair match played end-to-end between two real browser
  pages via forged session cookies (ending correctly at a 24-pair total
  score, a declared winner, every card revealed); a solo match against the
  computer opponent running to completion on its own; rematch creating a
  fresh game with the starter alternated; an out-of-turn flip rejected
  (409 `not_your_turn`); two simultaneous identical flips resolving to
  exactly one success (no double-flip from a fast double tap); and the raw
  `GET /api/jodi/[gameId]` response confirmed to carry no non-null board
  entries before any card is flipped (the fairness guarantee, checked at the
  wire level, not just in the UI).

## Stack
- Next.js App Router, TypeScript strict, Tailwind, deployed on **Render** as a single always-on Node process (not
  Vercel serverless functions anymore — changed by explicit user decision, to fix real move-sync latency; see "Live
  push" below) via a custom server (`server.ts`), which also hosts the WebSocket push layer. `npm run start` runs
  `tsx server.ts` (with `NODE_ENV=production` set explicitly — `tsx` doesn't set it the way the `next start` CLI
  does); `npm run dev` still uses plain `next dev`, unaffected.
- MongoDB Atlas (not Postgres/Supabase — changed by explicit user decision). No RLS; all access control is enforced in server code only. Connection string lives in `.env.local`, never in the browser or in git.
- Zod for input validation, Vitest for rules-engine tests, Playwright for a full pass-chain E2E test.
- All tunable numbers live in `src/lib/config.ts` (`GARAM_CONFIG`).

## Live push (WebSocket, replaces "wait for the next poll")
Every game page (Connect4, Jodi, GARAM's hold screen) used to rely purely on polling, which meant an opponent's move
only appeared on your screen on your *next poll tick* — up to the full poll interval late. Diagnosed live this
session (two real browser pages, forged cookies) down to the actual root cause, then fixed properly instead of just
shortening the interval further:
- **`server.ts`** (a custom server, replacing `next start`) opens one **MongoDB Change Stream per collection**
  (`c4Games`, `jodiGames`, `cores`, `players`, `holds`, `passLinks` — collection-level, not a single db-level
  `watch()`, since that's the most broadly supported form on Atlas shared/free tiers) and keeps a `Map<room,
  Set<WebSocket>>` of subscribers. Each change event maps to a room key (`c4:<gameId>`, `jodi:<gameId>`, or
  `garam:<groupId>` — see `roomForChange()`) and broadcasts a bare `"update"` message to every socket in that room.
- **The socket is a pure wake-up signal, never a data channel.** `src/lib/client/useLiveSignal.ts` opens
  `wss://<host>/ws?room=<key>` and calls the component's *existing* `poll()` function on any message — zero changes
  to move validation, fairness logic, or view-building anywhere; the risk surface was limited to "how does the
  client learn to re-fetch," not "how is game state computed."
- **Polling never went away — it's now a fallback only**, relaxed back up (Connect4/Jodi: 3000ms, GARAM:
  `GARAM_CONFIG.pollMs` 3000ms) since it's just a backstop for a missed/dropped socket message (or local `next dev`,
  which has no custom server/socket at all — the hook simply never connects there, and the fallback poll covers it
  untouched). Verified live: blocking the WebSocket outright (`page.routeWebSocket` in a throwaway Playwright script)
  still resolved correctly via the fallback poll, landing right in the expected window.
- A real gotcha hit along the way: `src/lib/db/client.ts` used to read `process.env.MONGODB_URI`/`MONGODB_DB_NAME` at
  **module top-level**. Under the custom server, that line (via ESM import evaluation order) ran *before*
  `server.ts`'s own `loadEnvConfig()` call had a chance to populate `process.env` — the programmatic `next()` API,
  unlike the `next start` CLI it replaces, does not load `.env.local` on its own. Fixed by reading both inside the
  function body instead (lazy), which removes the import-order hazard regardless of which entry point loads the
  module first.
- Verified live end-to-end (forged-cookie Playwright, same methodology as every other verification in this project):
  a real move reached the opponent's board in ~1.1s including the full round trip (move validation + write, change
  stream delivery, client fetch + render) — confirmed via an actual captured WebSocket frame, not just timing
  inference. An isolated Change Stream timing check (direct inserts, no HTTP in the loop) measured ~70-80ms
  steady-state delivery, confirming the mechanism itself is fast; the Connect4-specific number above is slower
  because it includes real move-validation and DB-write round trips on top.

## Rules (source of truth — do not drift from these without asking)

1. A group has a name (= its area), an area, an invite link and exactly one core. Players don't create or name groups: after Google sign-in and nickname setup, the home page resolves the player's area from GPS client-side (reverse-geocoded via OpenStreetMap, see `src/lib/client/geolocation.ts`), and matches them into the one shared group for that area, creating it on first use (`findOrJoinGroupByArea`, atomic get-or-create on a normalized `areaKey`). Changed by explicit user decision from the original manual-name/invite-code onboarding.
2. Core states: `free`, `held`, `waiting_to_pass`, `sent`, `melted`.
3. TAKE: tapping "Take it" starts a hold. The server secretly picks a melt time between 8–60s, shorter times more likely when the core is hot. That time is never sent or logged to the browser.
4. HOLD: points = `floor(seconds^2 / 2)`. Shown live.
5. LET GO: server compares its own clock to the melt time, 300ms grace. In time → points saved, state becomes `waiting_to_pass`. Late → melt. Closing the page never stops the clock (lazy expiry on next read/action).
6. PASS: single-use link, shared via native share sheet with `wa.me` fallback. First tap on "Take it" wins the core.
7. Unclaimed link after 2h → returns to sender, hotter, with 1h to resend. Then free for anyone. A holder who never passes for 2h → core goes free.
8. All these timers pause 11pm–7am IST (`GARAM_CONFIG.quietHours`).
9. A player can't retake the core until 2 other people have held it since (1 if group has <4 joined players).
10. STREAK: midnight–midnight Asia/Kolkata. Distinct holders required: 3 (days 1–3), 5 (days 4–7), 8 (day 8+) — capped at 60% of players active in the last 3 days, floor 2. Met → day++. Missed → day resets to 1.
11. MELT: holder loses that hold's points, streak resets to Day 1 (unless absorbed by a shield), and the core is free again immediately — anyone, including the player it just melted on, can take it right away. No holder cooldown and no delay before a new core appears. Changed by explicit user decision from the original 24h cooldown / 10-min delay.
12. SHIELD: one per 7 days, max stock 1, absorbs exactly one melt.
13. A player's first-ever hold is practice: can't melt before 15s, ends safely at 15s, UI says so.
14. Nicknames are unique globally, case-insensitively ("Rajat" and "rajat" collide) — `src/lib/rules/nickname.ts`, enforced on the account (`users.nicknameKey`), not per-group anymore. Re-entering a group you're already in (e.g. picking GARAM again from `/games`) reuses your existing player instead of erroring or duplicating.

## Technical invariants
- WhatsApp/any link-preview fetch is a GET. GET must NEVER mutate core state — only a POST from an explicit "Take it" tap can (`src/lib/rules/linkPreviewGuard.ts`).
- Every state transition is one atomic, single-document `findOneAndUpdate` with a filter on the expected current state (`src/lib/db/atomicActions.ts`) — this is the race-safety guarantee (MongoDB's per-document atomicity), replacing the originally-specified Postgres row-locked function.
- No cron. All expiry (link timeouts, holder timeouts, melt detection, day rollover, weekly leaderboard reset) is computed lazily from stored timestamps whenever anyone loads a page or takes an action.
- Heat shown to clients is a hint with small false alarms (`src/lib/rules/heat.ts`), never the exact melt deadline.
- No contacts, phone numbers, or real names. Nicknames are filtered (`src/lib/validation.ts`). GPS is used (changed by explicit user decision — originally "no GPS"), but only to resolve an area name client-side; raw coordinates never reach the server, only the resulting place name does.

## Working agreement
- Build in the phases below; stop and wait for explicit OK after each.
- After each phase: run typecheck (`npx tsc --noEmit`), tests (`npm test`), build (`npm run build`), and show phone-size screenshots once there's UI.
- Never push or deploy without asking first.

## Phases
These are GARAM's own original build phases — all done, the site has long
since moved past them into ongoing feature work (Connect4, accounts, and now
Jodi, which has its own J1–J6 phase list above rather than being renumbered
into this list).
1. **Rules engine + DB functions** (this phase) — done: config, types, pure rules functions, atomic Mongo actions + fake-store race tests, Zod validation, Vitest suite (races, link previews, expiry, midnight, quiet hours, melts, shields, practice hold).
2. Take / hold / let-go / pass — working end-to-end between two phones.
3. Group home, streak, leaderboard, trail, how-to-play.
4. Visuals (molten-core canvas/shader), sound, link preview images, share cards.
5. Admin page, privacy page, README with exact MongoDB Atlas + Vercel setup steps.
