# Implementation status

Last updated: 2026-11-29.

✅ done and verified · 🟡 implemented, not verified end to end · ⛔ not done

## Verified by automated checks

| Area | Status | Evidence |
| --- | --- | --- |
| SVG inspection and extraction (54 faces) | ✅ | `npm run cards:check`; labels, colours, borders, glyph identity, copy counts |
| Card back | ✅ (derived) | Not in the supplied sheet; `back.svg` derived from wild-card primitives, flagged in the manifest |
| 108-card deck, shuffle, dealing 2–10 | ✅ | `tests/unit/engine.test.ts` |
| All Classic rules incl. opening cards, two-player, challenges, UNO windows, recycling, scoring, 500 | ✅ | 70 engine tests + 40 full randomized matches with invariants after every action |
| Bots (easy/normal/hard), fairness, no loops | ✅ | `tests/unit/bots.test.ts` (complete matches, every phase, hidden-info scan) |
| Schema, RLS, grants, functions apply on real Postgres | ✅ | PGlite integration and security tests (`tests/integration`, `tests/security`) |
| Rooms, capacity, host auth, host migration, start-once | ✅ | integration tests |
| CAS concurrency, idempotency, stale versions, racing ticks | ✅ | integration tests |
| Timeouts, online bots, disconnects and forfeits | ✅ | integration tests |
| Full online match to 500, stats exactly once, rematch lobby | ✅ | integration test (server service + SQL; no HTTP) |
| Matchmaking pairing, duplicates, cancel, expiry | ✅ | integration tests |
| Hand privacy, secret tables, function execute rights, Realtime topic authorization | ✅ | `tests/security/rls.test.ts` |
| No secrets in client bundles | ✅ | `tests/security/bundle.test.ts` (after build) |
| Hand and colour picker accessibility | ✅ | `tests/unit/components.test.tsx` |
| Single-player in a browser (drag to play, draw, reload recovery), desktop and mobile | ✅ | Playwright `tests/e2e/app.spec.ts` |
| Card interaction: drag a card onto the pile, double-tap to play, tap to select, Enter/Space on a focused card; drag or tap the deck to draw | ✅ | Playwright (drag, keyboard) + manual check (double-tap) |
| Turn clarity: active seat highlighted with "Playing" tag and timer ring, centre "whose turn" pill, your-turn hint and lit hand area | ✅ | Manual check in browser |
| Felt table with wooden rail; spring-based card motion; spoken "UNO!" (browser speech synthesis) | 🟡 | Visual check; speech voice depends on the browser and OS |
| Home, invalid codes, rules page, no sideways scroll | ✅ | Playwright |
| Lint, typecheck, production build | ✅ | `npm run lint`, `npm run typecheck`, `npm run build` |

## Launch checklist

| Item | Status | Notes |
| --- | --- | --- |
| Custom 404 (real 404 status, links back) | ✅ | Playwright `seo.spec.ts` |
| Unique title and meta description on every page | ✅ | Playwright checks all 13 public pages |
| Share preview image (Open Graph + Twitter card) | ✅ | `/opengraph-image`, drawn from the card art |
| Alt text on every image | ✅ | No `<img>` without alt on any public page (decorative ones empty) |
| Internal links (footer link map, FAQ/rules cross-links) | ✅ | Footer on every content page and the 404 |
| sitemap.xml, robots.txt, manifest, favicon, Apple/PWA icons | ✅ | Playwright |
| HTTPS | 🟡 | HSTS header in production; HTTPS itself comes from the host (Vercel) |
| Contact form via Web3Forms (email to your inbox), honeypot, optional Cloudflare Turnstile | 🟡 | Validation and honeypot tested; needs `NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY`; Turnstile needs Web3Forms Pro |
| Thank-you page after the form | ✅ | `/contact/thanks` (noindex) |
| Google Analytics with route-change page views, consent-gated | 🟡 | Needs `NEXT_PUBLIC_GA_MEASUREMENT_ID`; verified GA does not load before consent |
| Privacy policy and cookie consent | ✅ | `/privacy`, banner, Settings toggle |
| FAQ (with FAQPage structured data) | ✅ | `/faq` |
| Real testimonials | ⛔ by design | None exist yet; the collection path (opt-in on the contact form) and display slot are ready. Nothing is invented. |

## Implemented, not verified end to end

| Area | Status | Why |
| --- | --- | --- |
| Multiplayer across two real browsers on live Supabase | 🟡 | `tests/e2e/multiplayer.spec.ts` exists; runs only with `E2E_SUPABASE=1` because it creates guest users in the project |
| Supabase Realtime delivery and presence on the hosted service | 🟡 | Policies tested in PGlite; hosted Realtime not exercised |
| Email confirmation, password reset, guest upgrade emails | 🟡 | Uses Supabase Auth APIs; needs real email delivery |
| Account deletion through the admin API | 🟡 | Route written; not run against a project |
| Cron tick in production | 🟡 | Endpoint written and tested via the service; scheduler is external (README) |
| Vercel deployment | 🟡 | Not deployed |

## Known limitations

- The turn timer shown in the browser uses the client clock against the server deadline; the server alone enforces it.
- Spectators join through a room code; there is no public list of rooms to watch.
- Quick Play matches only players who chose the same table size (2–6).
- No background music, by design. Sound effects are synthesized.
