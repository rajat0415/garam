# GARAM

A mobile-first games site, not a single game: sign in + nickname entry (`/`)
leads to a game picker (`/games`), which currently lists four games:
1. **GARAM** — one group passes one hot core through WhatsApp links and keeps a
   shared streak alive. The original, still the flagship game. Still
   area-based (see "Location" below): the GPS prompt now happens only when a
   signed-in, onboarded player actually clicks into GARAM from `/games`, not
   anywhere earlier in onboarding.
2. **Connect 4** — 1-on-1, matched globally with the next waiting player
   (changed by explicit user decision from area-matched — area added latency
   and friction with no real benefit once the player base isn't large per
   area).
3. **Jodi** (memory match — see "Jodi" section below) — 1-on-1, 24 pairs on a
   shared 48-card board, against the next globally-waiting player (same
   change as Connect4).
4. **Paanch** (word-guess race — see "Paanch" section below) — 1-on-1, both
   players race to guess the same secret 5-letter word with no turns, matched
   by area like GARAM (not globally like Connect4/Jodi — see "Location").
First goal: a 7-day test with ~15 friends.

## Location (changed by explicit user decision — used to be asked before `/games`, for every game)
GPS/area resolution is no longer part of onboarding and is no longer a
blocking step before any game. `/` only handles sign-in + nickname; `/games`
loads with no area dependency at all.
- **GARAM** is the only game left that's area-matched. `GamesClient.tsx`'s
  `enterGaram()` resolves the area lazily, right when the player taps the
  GARAM card: reuses a cached area (`loadArea()`) if one exists, otherwise
  calls `resolveCurrentArea()` (GPS → reverse-geocode) and caches the result,
  showing "Finding your area…" on the button meanwhile. Only then does it
  POST `{area}` to `/api/groups/join`.
- **Connect 4 and Jodi** take no area at all anymore — `findOrJoinC4Game`/
  `findOrJoinJodiGame` match the next globally-waiting player, full stop.
  `C4GameDoc`/`JodiGameDoc` no longer have `areaKey`/`area` fields, and their
  Mongo indexes were updated to match (old `areaKey`-prefixed indexes are
  dropped on startup in `ensureIndexes()`, replaced with non-area versions).
- **Paanch** is the one newer game that IS area-matched, like GARAM —
  `GamesClient.tsx`'s `enterPaanch()` resolves the area the same lazy way as
  `enterGaram()` (cached or freshly GPS-resolved) before POSTing `{area}` to
  `/api/paanch/enter`. A "Challenge a friend" link (see "Paanch" below)
  bypasses area matching entirely, the same way GARAM's own pass-link flow
  isn't area-gated either.
- **Leaderboard** (`/leaderboard`) defaults to the same global rankings as
  before, plus a new opt-in "Nearby" toggle (`GlobalLeaderboardClient.tsx`):
  resolves the area the same lazy way as GARAM's entry (cached or freshly
  GPS-resolved, never requested up front), then POSTs it to
  `/api/leaderboard/nearby`, which looks up the matching GARAM group by
  `areaKey` and scopes the same ranking shape
  (`buildLeaderboardForUserIds` in `globalLeaderboard.ts`, sharing its
  aggregation with `buildGlobalLeaderboard`) to that group's player accounts.
  A location that was never resolved for GARAM/leaderboard just shows the
  overall view — there is no forced prompt anywhere in the app now.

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
  redirects straight to `/games` — no GPS/area step here anymore (see
  "Location" above; that moved to GARAM's own entry button). Its look (brand
  emblem + wordmark over a card with the sign-in/nickname step inside) follows
  a reference the user supplied (`garam_nickname_entry.html`), the same
  satin-dark palette and Plus Jakarta Sans/DM Sans fonts as Connect 4's
  redesign. Scoped to `/` only via a font-var wrapper div in `page.tsx` (same
  pattern as `src/app/c4/layout.tsx`) and `home-*` classes in
  `src/app/globals.css`, so `/games` and the rest of GARAM are untouched.
- `/games` (`GamesClient.tsx`) reads just `/api/me`'s profile (no area gate
  anymore) and offers each game as a card. Connect4/Jodi POST an empty body to
  their "enter" endpoint (nickname comes from the account server-side, no area
  at all); GARAM's card alone resolves/caches area lazily on tap (see
  "Location" above) before POSTing `{area}` to `/api/groups/join`. Has a
  profile icon next to `LogoutButton` that opens `ProfilePopup` (by explicit
  user decision, now just nickname + inline rename + delete account — no
  points/stats shown there anymore; those still live on `/leaderboard`). Both
  the page itself and the popup follow references the user supplied
  (`garam_pick_a_game.html`, `garam_profile_popup.html`): a centered "Pick a
  game" heading with a nickname/online-count status pill, three game cards
  (icon chip + title + description + arrow, GARAM coral / Connect4 sky /
  Jodi mint accents) and a pill "Leaderboard" link with a trophy icon;
  the popup is a centered sheet with a circular avatar initial, full-width
  pill action buttons ("Change nickname" neutral, "Delete my account" in red
  text), and a circular close button top-right. Both follow the same
  satin-dark palette/fonts as Connect4/Jodi/home/leaderboard, scoped via
  `src/app/games/layout.tsx` (same wrapper-div + Material Symbols link
  pattern as the other scoped layouts) and `games-*`/`profile-*` classes in
  `globals.css`. `LogoutButton` clears the cached area and calls `/api/logout`
  (`clearUserCookie`), then does a hard `window.location.href` navigation (not
  `router.push`) to dodge a Router Cache bug where a soft nav reactivates the
  stale, already-mounted `/` page instead of remounting it fresh.
- A platform-wide "N online" count sits next to the nickname on `/games` —
  every account (not scoped to one area or one game) whose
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
  `LeaderboardClient.tsx`), which is unchanged. Its look (trophy emblem, a
  segmented pill tab bar for Overall/Nearby scope and another for the
  GARAM/Connect4/Jodi category, minimal floating pill rows with rank 1/2
  colored coral/sky and the rest muted, a pill "Back to games" button with a
  Material Symbols arrow) follows a reference the user supplied
  (`garam_leaderboard.html`), the same satin-dark palette/fonts as
  Connect4/Jodi/home. Scoped entirely to `/leaderboard` via
  `src/app/leaderboard/layout.tsx` (same wrapper-div + Material Symbols link
  pattern as `jodi/layout.tsx`) and `lb-*` classes in `globals.css`.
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
  already in, else atomically joins the next other player's single-player
  `waiting` game (global, not area-scoped — see "Location" above), else starts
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
  `presenceHeartbeatMinIntervalMs` cuts that write volume ~5x. (Jodi no
  longer has its own `touchPresence` — once it moved to the same in-memory
  live-room design as Connect4, presence became socket-driven there too; see
  "Live push".) Verified live: back-to-back polls 0.4s apart only updated
  `lastSeenAt` on the first one.

## Jodi (memory match — built, all phases J1–J6 done, later moved to the same live in-memory design as Connect4 — see "Live push")
Built as its own set of phases (J1–J6), separate from GARAM's phases below,
since it's a whole new game added after GARAM and Connect 4 were both already
live. Supabase Realtime (push notifications for live play) was in the user's
original spec but explicitly dropped by user decision; Jodi originally shipped
on DB-backed polling/Change-Stream push like GARAM, then was rebuilt by
explicit user decision to run as an in-memory live room exactly like
Connect4's (`src/lib/engine/jodiRooms.ts`) — see "Live push" below for that
design. The J1 rules-engine section below is unchanged by that rebuild (the
room engine calls the same pure functions); the J2/J3 sections describe the
original DB-first design and are superseded by "Live push". Jodi originally
had a computer opponent (J5, `src/lib/rules/jodiBot.ts`) — removed entirely
by explicit user decision; every Jodi match is human-vs-human now.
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
  whoever started the previous match. Tests: `jodi.test.ts` (always-24-pairs,
  match-scores-and-replays, mismatch-passes-turn-after-delay,
  extra-taps-ignored, final-score-sums-to-24, draws at 12-12, the 24h rule at
  and below its 5-pair threshold, rematch alternation).
- **J2 — matchmaking, API, fairness (original DB-first design, since
  superseded by the in-memory room — see "Live push"):** `src/lib/engine/jodi.ts`
  still owns matchmaking (`findOrJoinJodiGame` — same global get-or-create
  spirit as Connect4, see "Location" above) and rematch, but live gameplay
  itself (flips, fairness masking, the mismatch/24h timers) now runs in
  `src/lib/engine/jodiRooms.ts`'s in-memory room, not here — see "Live push"
  for the current design.
- **J3 — replay-on-return (original design; the confirmation-based protocol
  it was rebuilt into is documented under "Live push"):** the original shape
  was `JodiGameDoc.flipLog` plus a per-player `seenFlipCount`, with the
  client's replay-ack sent once after playing the whole backlog. The
  in-memory rebuild changed this to an incremental, confirmation-based
  contract (the client acks after each individual replay step it actually
  shows, not after sending) — see "Live push" for the current contract.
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
- **J5 — computer opponent (removed by explicit user decision):** Jodi
  originally shipped with a bot opponent (`src/lib/rules/jodiBot.ts`,
  capped-memory card-witnessing model, selectable difficulty, its own turn
  running inside the room with a short randomized pause). It was removed
  entirely — the file is deleted, and every trace of `vsComputer`/
  `botDifficulty`/`isBot` was stripped from `JodiGameDoc`/`JodiRoomState`/
  `JodiRoomView`, `findOrJoinJodiGame`, `jodiRooms.ts`, `/api/jodi/enter`,
  validation, and the `/games` and in-match UI. Every Jodi match is now
  human-vs-human only, matched the same way as Connect4 (see "Location").
- **J6 — leaderboard + docs + verification:** `jodiWins`/`jodiLosses`/
  `jodiDraws`/`jodiPoints` on the account (`GARAM_CONFIG.jodiPoints`: win 10 /
  draw 5 / loss 2 — intentionally a different scale from Connect4's 3/1/0,
  since Jodi matches run longer), wired into `/leaderboard`
  (`GlobalLeaderboardClient`'s "Jodi" tab) and the profile popup. Verified
  live: a full 24-pair match played end-to-end between two real browser
  pages via forged session cookies (ending correctly at a 24-pair total
  score, a declared winner, every card revealed); rematch creating a
  fresh game with the starter alternated; an out-of-turn flip rejected
  (409 `not_your_turn`); two simultaneous identical flips resolving to
  exactly one success (no double-flip from a fast double tap); and the raw
  `GET /api/jodi/[gameId]` response confirmed to carry no non-null board
  entries before any card is flipped (the fairness guarantee, checked at the
  wire level, not just in the UI).

## Paanch (word-guess race — built, all phases P1–P6 done)
A live 1v1 race, Wordle-style but with no turns: both players guess the same
secret 5-letter word independently, up to 6 tries each, and whoever guesses
it first wins immediately for both. Built directly on the same in-memory
live-room design as Connect4/Jodi (see "Live push") from the start — no
DB-first phase ever shipped for this game, unlike Jodi's history.
- **P1 — word lists (`src/lib/words/`, generated once, checked into the
  repo, see `CREDITS.md`):** `paanchGuesses.ts` (~12,600 words, the `word-list`
  npm package filtered to 5 letters — every accepted guess), `paanchSecrets.ts`
  (1,500 words, "can be a match's secret"), `paanchDaily.ts` (450 words, the
  daily pool, disjoint from the secret pool, deterministically shuffled via a
  seeded PRNG so the daily rotation needs no DB counter — the day's word is
  just `daysSinceEpoch(Asia/Kolkata) % DAILY_WORDS.length`). Built by
  `scripts/generate-paanch-words.mjs` from hermitdave/FrequencyWords' top
  50k English words, filtered against `badwords-list` + `leo-profanity` and
  a historical-baby-names list (proper nouns excluded), then hand-curated
  (an `EXTRA_DENYLIST`/`SLANG_DENYLIST` in that script) after a full manual
  read-through. Independently derived from a frequency corpus + dictionary
  intersection, never copied from Wordle/NYT's own list.
- **P2 — rules engine:** `src/lib/rules/paanch.ts` — pure, DB-free.
  `markGuess(secret, guess)` is the two-pass Wordle-style algorithm: pass 1
  marks exact-position matches and consumes that letter from a per-letter
  remaining-count map seeded from `secret`; pass 2 scans left-to-right
  marking `present` only while the guessed letter still has remaining count,
  decrementing it, else `absent` — this is what correctly handles repeated
  letters (tested directly against the three worked examples: APPLE/PAPER,
  ROBOT/FLOOR, TIGER/EERIE). `pickSecretWord(candidates, history, userIds,
  rng)` backs "a new word every game": a word none of the given accounts have
  ever played (in a match, practice, or daily) wins first; if every candidate
  has been played by someone, it picks the one whose most-recent player saw
  it longest ago (`max` of each account's `lastPlayedAt`, which degrades
  correctly to the 1-account practice case). `paanchDailyPoints`/
  `paanchDailyIndexFor`/`paanchDateKey` back the daily mode's scoring and
  word-of-the-day rotation (`istDateParts`/`istDayKey`, reused from
  `quietHours.ts`/`streak.ts` rather than reinventing IST date math).
- **P3 — matchmaking + word history (`src/lib/engine/paanch.ts`):**
  `findOrJoinPaanchGame({userId, area})` — area-scoped get-or-create, like
  GARAM's groups (see "Location"), unlike Connect4/Jodi. Joining a second
  player doesn't immediately pick the secret word inline (that needs a DB
  read of both accounts' word history, which can't run inside the same
  atomic `$push`) — a separate `activatePaanchGame(gameId)` call does the
  word pick, then flips `status: "waiting" → "active"` via one more atomic
  `findOneAndUpdate` filtered on `{status:"waiting", players:{$size:2}}`,
  race-safe against a double-activation. `paanchWordHistory` (unique index on
  `userId`+`word`) is the durable "has this account ever played this word"
  record, updated by both match activation and practice/daily word picks.
  `creditPaanchResult` credits `paanchWins`/`paanchLosses`/`paanchDraws`/
  `paanchPoints` (`GARAM_CONFIG.paanchPoints`: win 10 / draw 5 / loss 2,
  same scale as Jodi) exactly once per match, the same filtered-atomic-update
  guard as Connect4/Jodi's own credit-on-terminal-status pattern.
- **P4 — live room (`src/lib/engine/paanchRooms.ts`), same shared design as
  Connect4/Jodi (see "Live push"), Paanch-specific mechanics on top:**
  - **No turns.** Both players' `guesses` arrays grow independently; there's
    no shared "whose turn" state at all, unlike Connect4/Jodi.
  - **A short countdown, not instant start.** Once both players are in the
    room, `countdownEndsAt` (`GARAM_CONFIG.paanch.countdownMs`, 3s) is set;
    a guess submitted before it elapses is rejected (`countdown_active`) —
    just a stored future timestamp compared against `Date.now()` on each
    guess, no `setTimeout` needed (unlike Jodi's real mismatch timer),
    since nothing has to happen automatically when it elapses.
  - **"First correct guess wins" needs no new concurrency mechanism** — it's
    decided inside `doSubmitGuess`, which already runs through the room's
    existing `chainMutex` (the same single-writer guarantee Connect4/Jodi
    use for moves/flips): whichever guess's queued task runs first finds the
    match still active and calls `finishMatch`; a true simultaneous second
    correct guess is strictly ordered after it and finds `status !== "active"`
    already, rejected as `not_active`. Verified live: two guesses fired as
    close to simultaneously as possible from two sockets still resolve to
    exactly one `winnerSlot`, agreed by both players' views.
  - **One player running out of tries doesn't end the match** — only when
    *both* players are `finished` (6 tries used with no correct guess) does
    the match end, as a draw (`finishMatch(room, null)`). The still-active
    player keeps guessing normally; a correct guess from them still wins
    outright even after the other side is already out of tries.
  - **Opponent's live view never includes their letters** — `buildView`'s
    `PaanchOpponentView` sends only `guessMarks` (marks per guess) and a
    try-count for the other player, never their `word`; `secretWord` itself
    is `null` in both views until the match reaches a terminal status.
    Verified live: every WebSocket message across a full match scanned, zero
    leaks.
  - **Disconnect/forfeit uses Connect4's timing, not Jodi's** — a real
    30s grace `setTimeout` on socket close (`GARAM_CONFIG.paanchPresence`,
    same shape as `c4Presence`), canceled on reconnect; there's no turn
    structure to "wait out" the way Jodi's 24h stuck-turn rule does. A
    disconnect forfeit resolves through the same `finishMatch` path as a
    normal win (status becomes `"won"` with the remaining player as
    `winnerSlot`, not a separate `"abandoned"` status — `PaanchStatus`
    still has `"abandoned"` in its type for an explicit end-game-while-
    waiting cancel, but a disconnect forfeit itself just produces an
    ordinary win).
  - **Rematch needs both players to explicitly accept** — a new pattern,
    unlike Connect4/Jodi's single-tap rematch: each player's `rematchReady`
    flag is set by `requestRematch`; only once both are `true` does
    `startFreshMatch` actually pick a new secret word and reset both
    players' boards. Verified live: one side requesting alone leaves the
    match exactly as finished; the second side's request starts it.
- **P5 — challenge a friend, practice, daily:**
  - A WhatsApp-shareable "Challenge a friend" link (`POST /api/paanch/
    challenge`, `/paanch/challenge/[token]`, `POST .../accept`) — closest
    analogue is GARAM's own pass-link flow. Opening the link is a GET
    (`getPaanchChallengePreview`), which never seats anyone — only the
    page's explicit "Play" button's POST does; a third visitor after both
    seats are filled sees "Match is full", and the challenger can't accept
    their own link. Verified live: a bare GET never flips `full: true`.
  - **Practice** (`/paanch/practice`, `src/lib/engine/paanchPractice.ts`) is
    solo, no live room, no points — session state lives only in process
    memory (`createRegistry` on `globalThis`, same helper as the live rooms,
    for consistency even though practice doesn't need the webpack/tsx
    dual-module protection that justifies it elsewhere). Still goes through
    `pickSecretWord`/`paanchWordHistory`, so a practice word still counts
    toward "never repeat a word this account has played." Verified live: 50
    solo rounds in a row, zero repeated secret words.
  - **Daily** (`/paanch/daily`, `src/lib/engine/paanchDaily.ts`) is the same
    word for every account each day (no opponent, no matchmaking), one play
    per account per day enforced by the unique index on `paanchDailyPlays`
    (`userId`+`dateKey`) — the insert itself is the race guard, a duplicate
    key error on a second attempt becomes `already_played`. Points use a
    separate table (`GARAM_CONFIG.paanchDailyPoints`, 20/17/14/11/8/5 for
    tries 1–6, 0 for a fail), credited once on that same insert. In-progress
    guesses-so-far for today live only in process memory the same way
    practice does; the *rule* itself (one play per day) is enforced durably
    by the DB insert, not by that in-memory state.
- **P6 — visuals, leaderboard, docs:** deliberately not Wordle's green/
  yellow/grey or its name — Paanch's own amber accent (`#f6c344`), and every
  mark is encoded by shape/fill as well as color so it reads without color
  at all: correct is a solid filled tile with a filled dot, present is an
  outlined tile with a half-filled dot, absent is a faded tile with no dot
  (`.paanch-tile-*` classes in `globals.css`, `PaanchBoardUI.tsx`). Fits
  360×640 without scrolling (own 6×5 board + a small masked opponent board
  side by side, then the on-screen keyboard), supports a real keyboard
  (`PaanchClient.tsx`'s own `keydown` listener alongside the on-screen one)
  and `prefers-reduced-motion` (the invalid-guess shake animation is
  suppressed). `paanchWins`/`paanchLosses`/`paanchDraws`/`paanchPoints` wired
  into `/leaderboard`'s new "Paanch" tab and the overall point sum, and into
  account deletion (`removeUserFromPaanchGames`: forfeits/cancels any live
  room, anonymizes the account's `paanchGames` nickname, deletes its
  `paanchWordHistory`/`paanchDailyPlays` rows). Verified live end-to-end: a
  full match with a declared winner; one player exhausting all 6 tries while
  the other keeps going and later wins; both exhausting all 6 tries for a
  draw; a 30s disconnect forfeit; a mutual-rematch-acceptance restart mid-
  session; a non-dictionary guess rejected server-side without costing a
  try; the challenge-link GET/POST split; and the full `tsc`/lint/vitest
  (107 tests)/build suite passing alongside every other game's existing
  tests.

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
Every game page used to rely purely on polling, which meant an opponent's move only appeared on your screen on your
*next poll tick*. A first fix (Change Streams + a bare wake-up signal over `/ws`) removed the "which poll tick"
randomness but not the real cost: Connect4 moves were still going through three sequential MongoDB round trips
(`touchPresence`, `resolvePresence`, `findOneAndUpdate`) on every single move, each paying a full network round trip
to Atlas. That was survivable when Render and Atlas were in the same region, but became the dominant cost once the
Render service and the Mumbai Atlas cluster ended up on opposite sides of the world (~250-300ms each way) — measured
live at 700-2000ms per move. Connect4 was rebuilt first (by explicit user decision, Jodi and GARAM were left for
later) so the DB is no longer on the move's critical path at all; Jodi was then rebuilt the same way, explicitly
reusing Connect4's room/socket/save-queue/version/`?debug=1` machinery through a shared module rather than
duplicating it (see "Jodi's live room" below). GARAM remains DB-backed with Change Stream push — its own hold/pass
flow doesn't have Connect4/Jodi's per-move latency problem (holds are seconds-long, not sub-second), so it wasn't in
scope for either rebuild.

- **Connect4's live match state now lives in server memory** (`src/lib/engine/c4Rooms.ts`), one room per active
  game, loaded from Mongo the first time either player connects. A move arrives over the WebSocket
  (`{type:"move", col, moveId}`), is validated and applied against the in-memory board (reusing the same pure rules
  functions as before — `dropPiece`/`findWinningLine`/`isBoardFull`), and the resulting state is broadcast to both
  players immediately. There is no DB read or write on this path at all.
- **MongoDB is a durability record, written after the broadcast**, through a per-room ordered save queue
  (`room.saveChain`) with retry + backoff (250ms/1s/3s/8s) on failure. Crediting a win/loss/draw happens exactly once,
  guarded by an atomic `findOneAndUpdate` filtered on "not already terminal in the DB" — the same
  filter-on-expected-state pattern as every other transition in this app — so a retry or a mid-save restart can never
  double-credit. Verified live: moves apply and broadcast in well under 50ms even while every DB write is failing
  (a mocked ~4.25s outage), and the retry queue catches up and persists exactly once once writes succeed again.
- **One writer, always.** Both the WebSocket move path and the HTTP-fallback POST (`/api/connect4/[gameId]/move`,
  used only when a player's socket is down) call the exact same `submitMove()`, which chains through `room.mutex` so
  two calls for the same room can never mutate it concurrently, and dedupes by `moveId` (`room.seenMoveIds`) so a
  retried/duplicate send is a no-op rather than a double-move. "End game" and account deletion also route through the
  room (`endRoomGame`/`removeUserFromRooms`), never the old direct-DB path — there is deliberately no second writer
  left anywhere in Connect4.
- **The room registry lives on `globalThis`, not a module-level variable.** Next's bundler gives API route handlers
  their own webpack-loaded copy of `c4Rooms.ts`, separate from the copy `tsx` loads directly for `server.ts` — two
  different `Map` instances would silently split the "single writer" guarantee. `globalThis` is the one thing every
  module system in this one Node process actually shares; verified live by logging the registry's random instance id
  from both `server.ts`'s own startup and the first `getOrLoadRoom()` call made via an HTTP route, and confirming
  they print the same id.
- **Presence is socket-driven, not a poll heartbeat.** A disconnect (`ws.on("close")`) immediately marks the player
  offline and broadcasts that to the opponent (so the "Opponent disconnected — match ends in Ns" countdown starts
  right away, not on the next move), then starts a 30s reconnect timer (`GARAM_CONFIG.c4Presence.disconnectGraceMs`)
  — reconnecting before it fires cancels it with no consequence; letting it expire forfeits the match. Verified live:
  the opponent sees `online: false` within one broadcast of the socket closing, and a forfeit resolves at ~29.5s,
  matching the configured grace period.
- **WebSocket auth**: the connection handshake reads and verifies the `garam_user` cookie directly off the raw
  `Cookie` header (same `verifySignedId` used everywhere else) and requires the `Origin` header's host to match the
  request's own `Host` — state now flows over this socket, so (unlike the old bare wake-up signal) it must not accept
  a cross-origin connection.
- **Client side** (`src/lib/client/useC4Socket.ts`, used only by `Connect4Client.tsx`): the pushed state is applied
  directly — no refetch-after-push step. A move's own optimistic disc is kept until a state whose `version` has
  moved past the version in flight arrives (not just when the send request finishes), so it never flickers back to
  empty while the real confirmation is still in transit. The 3s poll (`GET /api/connect4/[gameId]`, also now served
  straight from the in-memory room, not a DB read) only runs while the socket is down, and the socket's own initial
  message on (re)connect covers "load full state on reconnect" without a separate step.
- **`SIGTERM` flushes every room's pending saves** (`flushAllRooms()` in `server.ts`) before the process exits —
  Render sends `SIGTERM` before killing an instance on deploy/restart, and a move made in the final seconds before
  that must not be silently lost. Verified live: a move was raced against an immediate `SIGTERM` (sent the instant
  the move's WebSocket frame hit the wire) and the DB still showed the move's final state after the process exited;
  after restarting, the room reloaded from that exact state and gameplay continued correctly (next move, correct
  turn, correct version).
- **GARAM is unchanged** — still DB-backed with Change Stream push (`cores`, `players`, `holds`, `passLinks`) and the
  bare wake-up-signal hook (`useLiveSignal.ts`). Neither `c4Games` nor `jodiGames` is in that change-stream watcher
  list anymore (both were removed once their games pushed their own live state directly) — `server.ts`'s watcher now
  only covers `cores`/`players`/`holds`/`passLinks`.
- **Shared plumbing lives in one module, not copied into each game's engine** — `src/lib/engine/liveRoomShared.ts`
  (`createRegistry`/`registryInstanceIdFor` for the `globalThis`-backed room map, `saveWithRetry` for the
  retry/backoff save queue, `chainMutex` for one-at-a-time room-mutation chaining) is imported by both
  `c4Rooms.ts` and `jodiRooms.ts`. Likewise `src/lib/client/liveSocketMath.ts` (the ping/median/p95 sample math)
  is imported by both `useC4Socket.ts` and `useJodiSocket.ts`. This was an explicit requirement when Jodi was
  rebuilt: reuse Connect4's room/socket/save-queue/version/`?debug=1` design through one shared module, not two
  copies of the same logic — and Connect4 itself was mechanically refactored onto the shared module as part of
  that work, verified behavior-identical (full `tsc`/lint/vitest/build pass, plus a fresh live two-socket smoke
  test) before Jodi's own room was built on top of it.
- **This design runs one server instance only** — the room registries and their sockets are process-local. A second
  instance would each think it alone owns a room and double-write; if this app ever needs more than one Render
  instance, the room/broadcast layer needs a shared backing (e.g. a pub/sub) first.
- **Measured** (local, same-process loopback — isolates the mechanism's own overhead from the Render↔Atlas network
  distance that motivated this rebuild): a Connect4 move's broadcast reaches both players in ~6-8ms end to end,
  server-side processing (`serverMs` in each pushed state, shown live via `?debug=1` on `/c4/[gameId]`) is ~1ms.
  Jodi's own `?debug=1` panel (`/jodi/[gameId]`) measures the same way and lands in the same range: ping
  median/p95 ~1ms/~3ms, flip-to-opponent median/p95 ~0.5ms/~1.5ms over a full 24-pair match, server-side
  `serverMs` ~0-1ms — both comfortably inside the "under 10ms server-side, move/flip-to-opponent within ~50ms of
  network time" targets. The real win is structural, not just the local number: a move or flip no longer pays
  *any* Render↔Atlas round trip before the opponent sees it, so the Oregon↔Mumbai distance that was adding
  700-2000ms per move/flip under the old DB-per-action design no longer touches the critical path at all.

## Jodi's live room (same design as Connect4's, built second, reusing the shared module above)
`src/lib/engine/jodiRooms.ts` mirrors `c4Rooms.ts`'s shape (one in-memory room per active match, loaded from Mongo
on first connect, broadcast-then-persist-via-queue, `globalThis`-backed registry, one writer through the room for
every path including the HTTP fallback, end game, rematch, and account deletion) but with Jodi-specific mechanics
layered on top, since Jodi's rules aren't Connect4's:
- **Two-step flip broadcast.** A flip's first card is applied and broadcast immediately, *before* the second card
  is even requested (`doFlip` runs once per flip, not once per pair) — the spec requires the first card to appear
  on both screens without waiting on the second.
- **A real mismatch timer, not a lazy-on-read one.** A genuine mismatch sets `room.pendingMismatchAt` and schedules
  a real `setTimeout` (`GARAM_CONFIG.jodiMismatchDelayMs`, 1.2s) that hides the pair and passes the turn on its own
  — no poll or action has to land for it to resolve, unlike the room-engine-free design's lazy
  `resolveJodiMismatch`. Every flip is rejected with `pending_mismatch` while it's pending.
- **Self-healing across a restart.** If the server restarts mid-mismatch (or mid-24h-timeout), `finishOverdueOnLoad`
  resolves whichever is overdue the moment the room loads back from Mongo, then reschedules both timers fresh — a
  match can never get stuck waiting on a timer that died with the old process. Verified live: a mismatch forced to
  300ms into its 1.2s window, then `SIGTERM` sent and the process restarted; on reload the pair was already hidden
  and the turn already passed, and gameplay continued correctly.
- **No disconnect-forfeit timer at all** (Jodi's own away rule, kept from the original design): closing the tab
  never forfeits a Jodi match, only the 24h stuck-turn rule does (`scheduleTurnDeadlineTimer`/`applyTurnTimeout`,
  also self-healing on load the same way). Verified live: a full disconnect left the match `status: "active"`
  indefinitely; a reconnect resumed with the live open-card state intact.
- **Catching up after being away has no visible step at all** (by explicit user decision — the earlier
  "Replayed N missed flips. Continue / Watch again" banner and step-by-step playback were removed; it added a
  screen the user didn't want, and the board already reflects the live state the moment it loads). A disconnected
  player's `seenFlipCount` falls behind while they're away (a connected player's advances immediately on every
  flip); on reconnect, `JodiClient.tsx` sees a non-empty `pendingReplay` and immediately acks the *whole* backlog
  in one shot (`{type:"replayAck", upTo}`, or the HTTP fallback `POST .../replay-ack`, upTo computed from
  `yourSeenFlipCount + pendingReplay.length`) — no animation, no banner, just an instant unblock of the player's
  own next flip. `ackReplay` still clamps monotonically so a stale/duplicate ack can't move a player's position
  backward. Verified live: a player disconnected, the other played a match while they were away, the returning
  player's page showed no replay text anywhere and could flip again within single-digit ms of reconnecting.
- **Fairness is checked the same way as before**: `buildView`'s `board` array masks every index that isn't
  currently revealed-matched or open this turn as `null`, in every broadcast, HTTP response, and `?debug=1` read —
  verified live across a full human-vs-human match (every WebSocket message scanned, zero leaks).
- **The save queue survives a simulated outage.** Verified live: Mongo's write methods were patched to reject for
  several seconds while flips kept being applied and broadcast with no added delay (sub-millisecond, DB failure
  never touches the in-memory path); once writes were restored, the retry queue drained and the DB caught up to
  the room's exact version with no flip-log entry lost.
- **Client side** (`src/lib/client/useJodiSocket.ts`, used only by `JodiClient.tsx`): same shape as Connect4's
  socket hook (pushed state applied directly, no refetch step, 3s poll fallback only while the socket is down).
  `JodiClient.tsx` itself was rewritten so only the cards whose own flip/matched/glow state actually changed
  re-render on a broadcast — a memoized `Card` component plus a ref-based stable `handleFlip` callback (assigned
  in a bodyless `useEffect`, never during render, to avoid reading refs at render time) so `onFlip`'s identity
  never changes and doesn't defeat the memoization.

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
