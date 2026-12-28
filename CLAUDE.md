# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Online booking site for **Siam Barber** (one barber in Greece), replacing an ebarber.gr page. Customers pick a day, a
time, give name + phone (+ optional note); no accounts or verification. The barber manages everything at `/admin`.
Greek is the default language, English is a toggle. See `README.md` for the product overview and deploy notes.

**Read `AGENTS.md` first:** this is Next.js 16.4 with breaking changes. Check `node_modules/next/dist/docs/` before
using any Next API you haven't verified in this repo.

## Commands

```bash
npm run dev            # dev server on :3000 (local SQLite at data/siam-barber.db, created on first request)
npm run build          # Next production build (what local checks use)
npm start              # serve the build on :3000
npm run deploy         # OpenNext build + deploy to Cloudflare Workers (Linux/WSL only: fails on plain Windows)
npx tsc --noEmit       # type-check
npx eslint src         # lint (npm run lint also works)
npx next typegen       # regenerate route types (RouteContext<...>) if tsc can't find them
```

There is **no test suite**. Verify changes with `tsc` + `eslint` + `next build`, `curl` against the API, and the
browser. For end-to-end checks without touching the real database or the barber's password, run a throwaway
production server on another port against an empty DB, create a throwaway admin password on its `/admin` setup
screen, and delete the DB afterwards:

```bash
DATABASE_URL="file:<scratch-dir>/verify.db" node node_modules/next/dist/bin/next start -p 3100
```

Never read or use the owner's real admin password (stored hashed in the DB; an old `ADMIN_PASSWORD` may still sit
in `.env.local`).

## Next.js 16 specifics that shape this code

- **Cache Components is OFF** (next.config.ts) because OpenNext on Cloudflare Workers hangs or returns 500s with it
  on Next 16. Do not turn it back on without re-checking OpenNext's status. The code was written while it was on and
  stays compatible: pages (`/`, `/admin`, `/cancel`) are static shells rendering a single client component, all
  runtime data comes from client `fetch` to `/api/*`, and GET handlers that depend on the time call
  `await connection()` first (see `api/availability`).
- **Activity route preservation** only applies when Cache Components is on: pages are then hidden instead of
  unmounted. `BookingApp.tsx` already handles it (the device-bookings effect always replaces the list, and a
  `useLayoutEffect` cleanup resets the flow if the user left from the confirmation step), so keep those patterns.
- **Lint rule `react-hooks/set-state-in-effect`** rejects synchronous `setState` in effect bodies. Pattern used
  everywhere: `fetchX().then(applyX).catch(...)`, with state set only inside the callbacks.
- `params` are Promises; route handlers type context with `RouteContext<"/api/...">`.
- `@libsql/client` is already in Next's server-external list; no `serverExternalPackages` entry is needed.

## Architecture

**Server data flow** (all business logic lives in `src/lib`; route handlers in `src/app/api` are thin wrappers that
validate input, call `lib/bookings.ts`, and return `json()`/`fail()` from `lib/http.ts`):

```
config.ts          static shop info (name, barber, area, time zone) + STARTING values for settings
settings.ts        shared (server+browser) Settings types, DEFAULT_SETTINGS, validateSettings, toPublicShop
settings-store.ts  reads/writes the single "shop" settings row; falls back to defaults if unsaved/invalid
time.ts            date/time math in the shop's zone; scheduleSlots(date, settings), overlaps, withinHours
bookings.ts        availability, create/cancel, admin day view, blocks, walk-ins, holidays
db.ts              libsql client, schema, MIGRATIONS
```

- **Dates and times** are plain strings: `"YYYY-MM-DD"` and `"HH:MM"`, always in `Europe/Athens`. `shopNow()` gives
  the shop-local date and minute regardless of server zone. Client date formatting goes through `fmtDate` in
  `i18n.ts` (formats with `timeZone: "UTC"` on noon-UTC dates).
- **Schedule:** slots come from `settings.hours[weekday]` (0 = Sunday, up to 3 ranges per day for breaks), stepped
  by `settings.slotMinutes`. Every service lasts exactly one slot; per-service durations are not supported.
- **Database tables:**
  - `appointments`: holds both bookings and blocks (`kind`), with `status` active/cancelled, `minutes` (length when
    booked), `source` online/admin, optional `note`, and a random `token` (the customer's cancel key).
    Rows are never deleted, but the hourly job clears name, phone, note and Telegram chat after `KEEP_YEARS`
    (`lib/privacy.ts`). The public notice at `/privacy` lists everything stored: update it when adding a column. For insights: `price` when booked, `lang`, `device`,
    `os` (from the User-Agent, `lib/device.ts`), `calendar` (links tapped, e.g. `google,apple`). `telegram_lang` set = opted in to
    Telegram, even if `telegram_chat_id` was cleared later.
  - `closed_days`: holidays and closed days, with an optional `note` shown to customers.
  - `settings`: a single `"shop"` JSON row.
  - **Schema changes:** append an `ALTER TABLE` to `MIGRATIONS` in `db.ts`. Each runs at startup and "duplicate
    column" errors are ignored, so existing databases upgrade themselves.
- **No double booking:** the overlap check and the insert run inside `inWriteTx` (a libsql write transaction).
  Overlap uses each row's stored `minutes` (`LEGACY_MINUTES = 45` for old rows), so changing the slot length never
  double-books. A partial unique index on `(date, time) WHERE status='active'` is the backstop. (Cloudflare D1
  lacks interactive transactions, which is why it isn't a drop-in replacement.)
- **"Outside hours"** in admin means the booking doesn't fit inside opening hours (`withinHours`). It is not about
  sitting on the slot grid.
- **Services are never hard-deleted.** Removing one in Settings archives it (`archived: true`, merged server-side in
  `api/admin/settings`), so old bookings still resolve their name. Customers only see `activeServices`.
- **Customer identity:** none. The cancel link is `/cancel#<token>`; it uses the URL fragment so the token never
  reaches server logs. The browser keeps its booking tokens in localStorage (`siam:bookings`) to show a "your
  appointment" banner. Abuse limits: per-phone cap (`maxActivePerPhone`, phones normalised to E.164 in
  `validate.ts`) and a hidden `website` honeypot field.
- **Admin auth** (`lib/auth.ts`) needs no env vars:
  - The barber creates his password on the first `/admin` visit (`POST /api/admin/password`, allowed only while
    none exists) and changes it in Settings (`PUT`, requires the current one).
  - The password is stored as a salted PBKDF2-SHA256 hash (Web Crypto, 20k iterations, kept low for Workers'
    ~10 ms CPU budget; the count is stored per hash) in the `settings` row `auth_password`.
  - The session cookie is an HMAC-signed expiry. The key is a random `auth_signing_key` (generated once, in
    `settings`) combined with the current password hash, so a password change signs out every other device.
  - `ADMIN_PASSWORD` in env is only a fallback until a password is created.
  - Lockout: 5 failures per IP lock it for 10 minutes, stored in the `login_attempts` table so it holds across
    Workers isolates.
  - Every `/api/admin/*` handler starts with `await requireAdmin(request)`; there is no proxy/middleware.
- **Telegram reminders** (`lib/telegram.ts`, optional; off without `TELEGRAM_BOT_TOKEN`):
  - Bots can't message phone numbers, so the customer opts in: DoneStep links to
    `t.me/<bot>?start=<lang>_<token>`. `/api/availability` exposes only `shop.telegramBot` (the username).
  - `POST /api/telegram/webhook` (checks `X-Telegram-Bot-Api-Secret-Token`, always answers 200 after the check)
    stores `telegram_chat_id`/`telegram_lang` on the appointment and sends the confirmation.
  - `custom-worker.ts` is the Worker entry: OpenNext's `fetch` plus an hourly `scheduled` handler that calls
    `POST /api/reminders` in-process (`x-cron-secret` = `TELEGRAM_WEBHOOK_SECRET`). `sendDueReminders`
    sends tomorrow's reminders from `settings.reminderHour` (shop time, whole hours only because the cron is hourly)
    and stamps `reminder_sent_at` after each send.
  - `settings.telegram` off only hides the button: customers who already opted in still get their messages.
    `settings.calendar` off only hides the calendar links in DoneStep.
  - Messages are plain text (no parse mode). `TELEGRAM_API_URL` exists only to point tests at a mock server.
- **Insights** (`/admin/insights`, `lib/insights.ts`): a "visit" is an active booking whose start has passed and that the
  barber didn't mark as a no-show (`no_show_at`, set from the schedule; the row stays `active`). All grouping is done in SQL in one batch, to stay within Workers' CPU limit. Old bookings without a
  stored `price` count at today's price. "Download data" gets `/api/admin/export?from&to`; the browser builds the CSV
  (`lib/csv.ts`), also to save Workers' CPU. Add new appointment columns there too.
- **SMS reminders** (`lib/sms.ts`, web2sms.gr; off without `WEB2SMS_API_KEY`/`WEB2SMS_SENDER` or with `settings.sms`
  off, the default because each costs money):
  - `/api/reminders` runs them after Telegram, from `settings.smsHour`. Skipped: customers linked to Telegram,
    non-Greek-mobile numbers, and bookings made after that hour today. Sent ones are stamped `sms_sent_at`.
  - The text must stay under 160 characters. web2sms strips `#` and `_`, so it can't carry the cancel link.
  - `reference` makes web2sms ignore duplicates for 24 hours, so retries are safe. `WEB2SMS_API_URL` is for tests only.

**Client:**

- `components/booking/BookingApp.tsx` orchestrates `when → details → done`. The big headline doubles as the
  progress indicator: its lines are replaced by the chosen date and time. `/api/availability` returns `days` plus
  `shop` (public services, hours, slot length); price/hours UI renders invisibly until it arrives, so the built-in
  defaults never flash.
- `components/admin/AdminApp.tsx` holds login, a Dashboard with Schedule/Settings tabs (both stay mounted so unsaved
  settings survive tab switches), `MonthWeeks` (month picker + horizontal week pager), `SlotRow` and `QuickBook`.
  `AdminSettings.tsx` edits a draft against a saved `base`; a sticky save bar appears when they differ.
  Holidays save immediately, outside that draft.

## Conventions

- **Bilingual everything:** customer texts in `lib/i18n.ts`, admin texts in `lib/admin-i18n.ts`; every key needs
  both `el` and `en`. Store error/toast *codes* in state and translate at render, so a language switch updates them.
  Language state is in `LangProvider` (`useSyncExternalStore` over localStorage `siam:lang`).
- **Styling:** Tailwind 4 with design tokens on `:root` in `globals.css` (dark theme only; accent `#ff5b35`).
  Custom CSS must stay inside `@layer base` / `@layer components`: unlayered CSS beats Tailwind utilities. Fonts
  (Syne display, Manrope body) must keep the `greek` subset.
- **Motion** (`motion/react`, wrapped in `MotionConfig reducedMotion="user"`):
  - The customer flow is deliberately expressive: staggered entrances, rolling text, shared-layout pills, success
    burst.
  - The admin screen is used many times a day: keep motion quick (≈150–300 ms) and quiet.
  - Ease `[0.23, 1, 0.32, 1]`; animate transform/opacity only; gate hover effects behind `(hover: hover)`.
  - CSS loops (ambient glows, barber pole, marquee, caret) stop under `prefers-reduced-motion`.

## Environment and deployment

- No env vars are required locally. Optional ones (see `.env.example`): `DATABASE_URL` (default
  `file:data/siam-barber.db`), `DATABASE_AUTH_TOKEN` (for Turso), and the fallback `ADMIN_PASSWORD`.
- The code is in a private repo on GitHub, `40is40inos/siam-barber`. Commits use the repo-local git identity, which
  is set to the owner's GitHub no-reply email.
- **Deployed on Cloudflare Workers** via OpenNext (`wrangler.jsonc`, `open-next.config.ts`), built by Workers Builds
  from GitHub `main`. The Worker is named `siam-barber`, and that name must match `name` and the
  `WORKER_SELF_REFERENCE` service in `wrangler.jsonc`.
  - Dashboard build command: `npx opennextjs-cloudflare build`; deploy command: `npx opennextjs-cloudflare deploy`.
  - The database is Turso. `DATABASE_URL` and `DATABASE_AUTH_TOKEN` are secrets set in the Cloudflare dashboard
    (`keep_vars: true` preserves them across deploys). After a deploy to a fresh database, create the admin password
    at `/admin` immediately (first visitor wins).
  - `@libsql/client` resolves to its web build under the `workerd` condition. `db.ts` refuses `file:` URLs on
    Workers and creates a fresh client per request there (Workers forbid sharing I/O objects across requests).
  - Vercel's free plan is non-commercial, so it was ruled out.
  - Telegram needs 4 more dashboard variables (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`,
    `TELEGRAM_WEBHOOK_SECRET`, `SITE_URL`) and a one-time `setWebhook` call; see README.
- A Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:3001`) was used for a temporary preview from
  this PC. It is not the deployment.
- Still unconfirmed with the shop: real opening hours (the defaults were inferred from ebarber), plus `shop.area`
  and `shop.mapsUrl` in `config.ts` (both empty).

## Working on Windows here

- The machine is Windows. Git Bash heredocs and `node -e` strings can silently strip backslashes (regexes have been
  corrupted this way). Make regex and escaped-string edits with the Edit tool, not shell scripts.
- Git is set to `core.autocrlf=true`, so files may have CRLF line endings. Normalise before doing exact string
  replacement in scripts.
- `npx opennextjs-cloudflare build` fails here with `EPERM … symlink` (no Developer Mode, no WSL distro). Verify
  Cloudflare builds through the Workers Builds log instead.
- PowerShell blocks `npm.ps1` (execution policy); use `npm.cmd` in the user's terminal.
- Stopping a background `next start` task can leave its child `node` process running on the port. Kill it by
  matching `next start -p <port>` in the process command line.
- When the browser pane is in the background, `requestAnimationFrame` pauses, so `AnimatePresence mode="wait"` step
  transitions never finish if the UI is driven only via injected JS. Use real clicks and screenshots to advance.
