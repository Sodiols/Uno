# We Play UNO

A real-time UNO web app on the classic rules: private rooms, Quick Play matchmaking, guests and registered accounts, bots on three levels, and a shared rules engine that enforces the original 108-card rules everywhere. No variants, no house rules.

- **Next.js 16** (App Router, Turbopack), **React 19**, **TypeScript** (strict), **Tailwind CSS 4**
- **Supabase**: Auth (anonymous + email), Postgres with RLS, Realtime (private broadcast channels + presence)
- **Motion** for animation, **Zustand** for UI preferences only, **Zod** at every trust boundary, **Lucide** icons, **Radix** dialogs
- **Vitest** + React Testing Library + **PGlite** (real Postgres in-process for RLS and transaction tests), **Playwright**

See [ARCHITECTURE.md](ARCHITECTURE.md) for how it works and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for what is verified.

## Quick start (bots only, no backend)

```bash
npm install
npm run dev
```

Open http://localhost:3000 → **Play vs bots**. Local games, the rules page and `/dev/cards` work with no environment variables.

## Card artwork

The supplied sheet lives at `public/assets/cards/original/source.svg` (a 1000×1040 viewBox, 12×9 grid, one `<g aria-label="…">` per physical card, no ids, gradients, masks or external references).

```bash
npm run cards:extract   # writes public/assets/cards/{color}/{value}.svg, wild*.svg, back.svg, manifest.json
npm run cards:check     # validates without writing
npm run images          # WebP faces, favicon/app icons (Red Reverse card) and the felt texture
```

The game renders the **WebP** faces (`public/assets/cards/webp`, 320×471, near-lossless): a bitmap is far cheaper for the browser to draw and animate than vector art, at about 7 KB per face. The SVGs remain the source of truth.

The extractor checks that each of the 108 groups has a known label, the right suit field colour and the 68×100 border; that duplicate copies are byte-identical; that every number glyph is the same outline in all four colours; and that copy counts match the classic deck. Output is sanitized against an allowlist (only `g/rect/ellipse/circle/path` and geometric attributes). Faces are rendered with `<img>`, never injected into the DOM; game screens preload every face in idle time so drawn cards never appear blank.

**The sheet has no card back.** `back.svg` is derived from the sheet's own wild-card primitives and is flagged `derived: true` in the manifest. Replace it if you have the original back.

Check every face at http://localhost:3000/dev/cards (development only; set `ENABLE_CARD_SHEET=1` to show it in production).

## Supabase setup

1. Create a project at https://supabase.com (or run locally with Docker: `npx supabase start`).
2. **Environment.** Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`), `SUPABASE_SECRET_KEY` (`sb_secret_…`, server only), `NEXT_PUBLIC_APP_URL` and a random `CRON_SECRET`. Legacy projects can put the `anon` / `service_role` keys in the same variables.
3. **Schema.** Apply `supabase/migrations/*.sql`:
   - CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`
   - or paste the migration into the SQL editor once.
   It creates every table, index, constraint, RLS policy, grant, function and the Realtime authorization policies. Nothing is created by hand in the dashboard.
4. **Auth** (Dashboard → Authentication):
   - Sign In / Providers: enable **Anonymous sign-ins** and **Email** with **Confirm email**.
   - URL Configuration: Site URL = your app URL; add `<app-url>/auth/callback` to Redirect URLs (local: `http://localhost:3000/auth/callback`).
   - Recommended: turn on **CAPTCHA** (Attack Protection) for anonymous sign-ups in production; Supabase's built-in auth rate limits stay on.
5. **Realtime**: nothing to toggle. The app uses private broadcast channels (`game:<id>`, `room:<id>`) sent from Postgres with `realtime.send`; the migration's policies on `realtime.messages` restrict them to members. In Realtime settings, keep "Allow public access" **off** so private channels are required.

`supabase/config.jsonc` mirrors these settings for local development (anonymous sign-ins and confirmations on, redirect URLs set).

## Launch setup: SEO, analytics, contact form

- **Site URL**: set `NEXT_PUBLIC_APP_URL` to the live domain. A bare domain like `weplayuno.vercel.app` is accepted (`https://` is added). It drives canonical URLs, the sitemap, share images and invite links.
- **SEO** is generated from code: unique titles, descriptions and canonical URLs per page (`src/lib/seo.ts`), `noindex` on private pages, `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, favicons from the Red Reverse card (`npm run images`), the share image `/opengraph-image`, and JSON-LD (VideoGame on the home page, FAQPage on `/faq`).
- **Google Analytics 4**: set `NEXT_PUBLIC_GA_MEASUREMENT_ID`. GA loads only after a visitor accepts the cookie banner, sends a `page_view` on every App Router navigation (match ids are replaced by `/game/[id]`), and is removed again if consent is withdrawn in Settings.
- **Contact form (Web3Forms)**: create an access key at https://web3forms.com with the inbox that should receive messages and set `NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY` (public by design). Messages arrive by email; Reply answers the sender. Spam protection: Web3Forms' filter and its `botcheck` honeypot. For Cloudflare Turnstile (Web3Forms Pro): create a widget at https://dash.cloudflare.com, paste the *secret* into Web3Forms (Settings → Captcha → Turnstile) and set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` here.
- **Testimonials**: add only real quotes from players who ticked "you may quote me" (the emailed message shows `may_quote: yes`) to `src/content/testimonials.ts`. The home page section stays hidden while the list is empty.
- **HTTPS**: Vercel serves HTTPS and redirects HTTP; the app adds `Strict-Transport-Security` in production.

## Scheduled processing (bots, turn timers, cleanup)

Deadlines and bot moves are stored in `games.turn_deadline` / `games.bot_due_at`. Any connected client nudges `POST /api/games/:id/heartbeat` when they are due, so games progress while someone is watching. For games where every browser has gone away, call the cron endpoint every minute:

```
GET /api/cron/tick
Authorization: Bearer <CRON_SECRET>
```

Pick one:

- **Supabase pg_cron + pg_net** (works on every Vercel plan). Enable both extensions, then run once in the SQL editor:
  ```sql
  select cron.schedule('uno-tick', '* * * * *', $$
    select net.http_get(
      url := 'https://<your-app>/api/cron/tick',
      headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
    );
  $$);
  ```
- **Vercel Cron** (per-minute schedules need a paid plan): add `{"crons":[{"path":"/api/cron/tick","schedule":"* * * * *"}]}` to `vercel.json`. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.
- Any external scheduler that can send the header.

Processing is idempotent (action ids are derived from the game version), so overlapping ticks are harmless.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` | ESLint (Next + React Compiler rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: engine, bots, components, PGlite integration + RLS security, bundle secret scan |
| `npm run test:e2e` | Playwright against the production build (desktop + mobile). Build first. |
| `npm run cards:extract` / `cards:check` | Card asset extraction / validation |
| `npm run images` | Rebuild WebP card faces, favicon/Apple/PWA icons (Red Reverse card) and the felt texture |

**Testing notes.** Integration and security tests run the real migrations inside PGlite with small stubs for `auth.uid()` and `realtime.*`, so they need no Docker or network. Playwright uses the installed Edge (Windows) or Chrome; set `E2E_CHANNEL=chromium` after `npx playwright install chromium` to use the bundled browser. The two-browser multiplayer spec runs only with `E2E_SUPABASE=1` against a configured project, because it creates real guest users there.

## Deploying to Vercel

1. Push the repo and import it in Vercel (framework preset: Next.js).
2. Add the environment variables from `.env.example` (Production and Preview). `SUPABASE_SECRET_KEY` and `CRON_SECRET` must not have the `NEXT_PUBLIC_` prefix.
3. Set `NEXT_PUBLIC_APP_URL` to the deployment URL and add `<url>/auth/callback` to Supabase redirect URLs.
4. Configure the cron (above).

## Troubleshooting

- **"Online play is not set up here"**: the public Supabase variables are empty at build time. Set them and rebuild.
- **Guest button fails**: enable Anonymous sign-ins in Supabase Auth.
- **Confirmation links land on /login with an error**: the redirect URL is missing from Supabase URL Configuration, or the link expired.
- **Game stuck on a bot's turn with no one connected**: the cron is not configured. Opening the game page also nudges it.
- **Realtime "CHANNEL_ERROR"**: the migration's `realtime.messages` policies are missing, or the user is not a member. The client falls back to polling every 10 s.

## Rights

The card artwork was supplied for this project. UNO is a trademark of Mattel. Public or commercial distribution may require permission to use the UNO name and card designs.
