# Architecture

## Layers

```
src/lib/game/          Pure TypeScript rules engine (no React, DB or browser APIs)
  types.ts             Card (discriminated union), GameState, GameAction, GameEvent
  deck.ts shuffle.ts   108-card deck, Fisher–Yates with crypto or seeded RNG
  rules.ts             Matching, Wild Draw Four legality, card points
  engine.ts            createMatch, applyAction (the only state transition), legalActions, invariants
  scoring.ts turn-order.ts projections.ts validation.ts serialization.ts
  bots/                easy / normal / hard deciders + shared strategy
src/server/            Server-only: Db adapter, authoritative game service, HTTP helpers
src/app/api/           Route handlers (authenticate → validate → service → JSON)
src/components/game/   Board, hand, seats, piles, dialogs (shared by local and online)
src/features/          useLocalGame, useOnlineGame, auth, settings sync
supabase/migrations/   Schema, RLS, grants, transactional functions, Realtime policies
```

## Game engine

`applyAction(state, actor, action, rng)` validates and applies one action and returns `{ ok, state, events }` or a typed error. It never mutates its input; every accepted action increments `version`. The state machine phases are `CHOOSING_INITIAL_COLOR`, `AWAITING_ACTION`, `AWAITING_DRAWN_CARD_DECISION`, `AWAITING_WILD_COLOR`, `AWAITING_DRAW_FOUR_RESPONSE`, `ROUND_FINISHED`, `MATCH_FINISHED` and `ABANDONED`. Lobby states (waiting, starting) live in the `rooms` table, not the engine.

Invariants checked after every action in tests: exactly 108 unique physical cards across draw pile, discard pile and hands; a non-empty discard pile; a valid, active current player; required pending data present for each phase; scores never negative.

Rules implemented (Mattel 53641 instruction sheet, without its optional rules):

- High-card dealer selection (symbols count 0; ties redraw among tied players); the dealer rotates left each round.
- Opening card: number → left of dealer starts; Skip → left of dealer skipped; Reverse → dealer starts, play goes right; Draw Two → left of dealer draws 2 and is skipped; Wild → left of dealer names the colour, then plays; Wild Draw Four → returned, reshuffled, redrawn.
- Matching by colour, number or symbol; Wild always; one card per turn; no stacking.
- Drawing: draw one (voluntary or forced). A playable drawn card can be played (only that card) or kept; otherwise the turn passes.
- Two players: Reverse acts as Skip; Skip, Draw Two and accepted Wild Draw Four return play to the same player.
- Wild Draw Four: legal only if the hand held no card of the active colour. Bluffs are allowed. The hand before the play is captured as evidence; only the next player may accept or challenge. Success: offender draws 4, challenger takes a normal turn. Failure: challenger draws 6 and is skipped. The evidence is revealed only to the challenger.
- UNO: a player going from 2 to 1 card may declare with the play, by pressing UNO before playing, or right after. Any other player may catch an undeclared UNO for a 2-card penalty until the next player begins a turn. Nothing is automatic.
- Round end: points from opponents' hands (numbers face value, actions 20, wilds 50). A final Draw Two is drawn first; a final Wild Draw Four's response is resolved first. First to 500 wins.

### Digital adaptations (documented choices)

- **Catch window.** "Before the next player begins their turn" means: until any player takes a turn action (play, draw, choose an opening colour, accept or challenge, or a timeout). Declarations and catches do not close it. Colour choice by the player who just played does not close it.
- **Exhausted piles.** When the draw pile is empty, the discards under the top card are shuffled in. If nothing can be recycled (every other card is in a hand), a draw stops short, without duplicating cards or looping; a forced draw of zero cards ends the turn.
- **Timeouts** (online, 20 s). Turn: draw, then keep. Colour: the colour held most (ties in red, yellow, green, blue order). Draw Four response: accept. Drawn-card decision: keep. Between rounds: the next round starts after 12 s.
- **Forfeit.** The leaver's pending decision is resolved by the timeout rule, their hand is shuffled into the draw pile, and a Wild Draw Four they played is cancelled (the target plays normally). A forfeited seat is out of the match for good: it cannot act or rejoin, it leaves the room, and it counts as a loss. With one player left, that player wins the match.
- **Final-card challenge.** A lone final Wild Draw Four is always legal (no other card was held), so a challenge on it fails; the generic path that keeps the round going after a successful final-card challenge exists and is unit-tested.

## Authoritative online flow

```
click/drag → POST /api/games/:id/actions { actionId, expectedVersion, action }
  → getClaims() (verified JWT)          → Zod (client actions only; no user ids accepted)
  → load_game (state + idempotency check) → membership + version check
  → engine.applyAction                  → commit_game_action (one Postgres transaction)
       CAS on games.version, game_secrets, player_hands, game_events, game_rounds,
       match_results + player_stats (once per game/user), game_actions ledger,
       realtime.send('game:<id>', { version })
  → clients get { version } → refetch their own projection through RLS
```

- **Concurrency:** `commit_game_action` updates `games` only `where version = expected`. A losing writer gets `conflict` and the client refreshes. Replaying an `actionId` returns the stored response. Scheduled steps derive their action id from `tick:<game>:<version>`, so racing ticks commit once.
- **Statistics exactly once:** `match_results` has primary key `(game_id, user_id)`; stats update only when that insert succeeds.
- **No rule duplication:** SQL never evaluates UNO rules. It stores what the engine produced and enforces versioning, membership and lobby invariants.

## Data and security model

| Data | Who can read |
| --- | --- |
| `games.public_state` (projection: counts, top card, scores, phase) | Players; spectators of rooms that allow it |
| `player_hands.private_view` (own hand, own drawn card, own challenge reveal) | That user only |
| `game_secrets.state` (full hands, draw order, evidence, bot memory) | Server only (RLS on, no policies, no grants) |
| `game_actions`, `rate_limits` | Server only |
| `rooms`, `room_players` | Members only. Codes are not enumerable; joining goes through a rate-limited endpoint |
| `profiles` | Signed-in users (no emails: auth data stays in `auth.users`) |
| Leaderboard | `get_leaderboard()` returns only rank, id, name, avatar, wins, played, win rate, points |

Clients have no INSERT/UPDATE/DELETE grants on game tables. Every SECURITY DEFINER function sets `search_path = ''`; execute is revoked from `public`, `anon` and `authenticated`, then granted only for the policy helpers and leaderboard. Realtime channels are private and authorized by policies on `realtime.messages`; payloads carry only a version number or lobby event kind. Rate limits (room creation, code attempts per user and per IP, matchmaking, actions, offline results, account deletion) use a Postgres fixed-window counter, so they hold across instances. Auth endpoints rely on Supabase's built-in limits (plus optional CAPTCHA). The secret key is read only in `src/lib/supabase/admin.ts` (`server-only`); a test scans the built client bundles for it.

## Realtime and recovery

`useOnlineGame` tracks the authoritative version. A broadcast with a higher version triggers a refetch; an equal or lower one is ignored. Events between the old and new version come from `game_events` (public projection only) and drive sound, announcements and bursts; state never waits on animation. The client also refetches on subscribe, reconnect, tab focus, browser `online`, and every 10 s as a fallback, so missed or out-of-order messages cannot desync it. A refresh reloads everything from the database: the seat and hand are never in browser memory alone.

## Timers, bots and disconnects

The server stores `turn_deadline` (20 s) and `bot_due_at` (bot thinking delay). `processDue` advances a due game: first it forfeits any active human whose heartbeat is older than 45 s (a short grace for a refresh or a dropped connection), then bot UNO catches and declarations, then the bot actor, then (at the deadline) the timeout rule, or the next round (12 s after a round ends). A human whose heartbeat has gone quiet is not at the table, so their turn is held rather than played for them until the forfeit grace ends. Lobby clients also prune members who closed their tab, which frees the seat and moves the host crown to someone still present. A disconnected player loses their seat for the match (no bot ever takes it over), and `commit_game_action` removes them from the room so they cannot rejoin or hold a seat in the rematch lobby. When no human is left, the best remaining seat wins the match so the forfeits still count as losses. Online bots run only on the server; their decider sees `projectPublic(state)` and its own `projectPrivate`, plus memory built from public events.

**Statistics:** wins and losses count for completed matches; a forfeit (confirmed or caused by a disconnect) counts as a loss and a forfeit; a match with no seat left at all is abandoned and counts for nobody. Offline results are stored separately (`mode = 'offline'`, deduplicated per local match id) and never ranked.

## Bots

- **Easy:** random legal plays and colours, declares UNO 70% of the time, catches 30%, challenges 15%.
- **Normal:** keeps colour runs, saves wilds, plays Wild Draw Four only when legal, punishes a next player at ≤3 cards, picks its strongest colour.
- **Hard:** heuristic scoring with public-information modelling: colours each opponent was seen to lack (they drew instead of matching), recent discards, seat order and direction, near-win disruption, and challenge decisions from a hypergeometric estimate of a bluff using only unseen cards. It bluffs only to stop a near-win, and may draw rather than burn its only wild.

## Local single-player

`useLocalGame` runs the same engine in the browser with `crypto.getRandomValues`. Bots get the same projections and think for 0.55–1.5 s. Every accepted state is saved to `localStorage` (`uno.local.v1`) and validated on load (`parseState` re-checks the invariants), so a refresh resumes the exact game.
