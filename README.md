# Siam Barber · Online booking

[![CI](https://github.com/40is40inos/siam-barber/actions/workflows/ci.yml/badge.svg)](https://github.com/40is40inos/siam-barber/actions/workflows/ci.yml)

A booking site built for **Siam Barber**, a one-chair barber shop in Greece, to replace its ebarber.gr booking page. Customers pick a day and a time, type their name and phone, and they're booked: no accounts, no codes. The barber runs his schedule, prices and opening hours from his phone.

**Live: https://siam-barber.40is40inos.workers.dev**. The shop hasn't started using it yet, so feel free to book a test appointment, then cancel it with the link on the confirmation screen.

![Booking page](docs/screenshots/booking-home.webp)

## Screenshots

| Pick a time, enter your details | Booked, with a calendar invite |
|---|---|
| ![Booking details](docs/screenshots/booking-details.webp) | ![Booking confirmed](docs/screenshots/booking-confirmed.webp) |

| Customer, on a phone (Greek) | The barber's schedule | The barber's schedule, on a phone |
|---|---|---|
| <img src="docs/screenshots/phone-booking-greek.webp" width="260" alt="Booking on a phone, in Greek"> | <img src="docs/screenshots/admin-schedule.webp" width="360" alt="Admin schedule"> | <img src="docs/screenshots/phone-admin.webp" width="260" alt="Admin schedule on a phone"> |

The screenshots come from a local copy with made-up bookings.

## Features

**Customers**
- Book in three steps: day, time, name and phone, with an optional note. The big headline doubles as the progress indicator.
- Greek by default, with a one-tap English switch.
- Add the appointment to Google, Apple or Outlook calendars.
- Cancel with a private link. The device also remembers the booking and shows it on the next visit.

**The barber (`/admin`)**
- A month view browsed week by week, with booking counts.
- Each slot is booked (name, tap-to-call phone, service, cancel), free (**+ Booking** for phone or walk-in customers, or **Block**), or blocked.
- Close a whole day, or a range of days with a note ("Christmas") that customers see.
- Settings he edits himself: services and prices, opening hours with up to three ranges a day for breaks, appointment length, how far ahead customers can book, and bookings per phone.
- The screen refreshes every 30 seconds and when the tab regains focus.

## Engineering notes

- **No double bookings.** The overlap check and the insert run in one database write transaction. A partial unique index on `(date, time) WHERE status = 'active'` backs it up. Overlaps use each booking's stored length, so changing the appointment length later never double-books. On the live deployment, five simultaneous requests for the same slot gave exactly one booking; the other four were told the slot was taken.
- **Abuse limits without accounts.**
  - The server re-checks every booking: on the schedule, inside the booking window, not in the past, day not closed.
  - Phone numbers are normalised to one format (`691 234 5678`, `+30…` and `0030…` are the same number) and capped at a set number of upcoming bookings (2 by default).
  - A hidden honeypot field stops simple form bots.
- **The cancel link uses the URL fragment** (`/cancel#<token>`), so the token is never sent to the server and never appears in server logs.
- **Admin login with no secrets in config.**
  - On a fresh database, the first visit to `/admin` asks the barber to create his password.
  - It is stored as a salted PBKDF2-SHA256 hash using the Web Crypto API. The iteration count fits Cloudflare Workers' CPU budget per request and is stored with each hash, so it can be raised later.
  - The session cookie is HMAC-signed with a key that includes the password hash, so changing the password signs out every other device.
  - Five wrong attempts lock an IP out for 10 minutes. The lock is stored in the database, so it holds across Workers instances.
- **Built for Cloudflare Workers.**
  - Next.js runs on Workers through OpenNext. A new database client is created per request, because Workers forbid sharing connections between requests.
  - Next 16's Cache Components feature is turned off because OpenNext doesn't support it yet.
- **The schema upgrades itself.** New columns are added through a list of `ALTER TABLE` migrations that run at startup.
- **Small but polished.**
  - Every text exists in Greek and English, and errors are stored as codes, so switching language translates messages already on screen.
  - Animations respect the system's reduced-motion setting.
  - Both fonts include Greek characters.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Motion, shadcn/ui calendar, libSQL/SQLite (Turso). Deployed on Cloudflare Workers via OpenNext.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 and http://localhost:3000/admin. The local database is created automatically in `data/siam-barber.db`. No settings file is needed; `.env.example` lists the optional ones.

Checks, also run by CI on every push:

```bash
npx eslint src
npx next typegen && npx tsc --noEmit
npm run build
```

## Deploy

**Cloudflare Workers + Turso (free tiers), the current setup**
1. Connect the GitHub repo to a Worker named `siam-barber` (Workers Builds). Build command: `npx opennextjs-cloudflare build`. Deploy command: `npx opennextjs-cloudflare deploy`.
2. Create a free Turso database and a token at [turso.tech](https://turso.tech).
3. In the Worker's **Settings → Variables and Secrets**, add `DATABASE_URL` (`libsql://…`) and `DATABASE_AUTH_TOKEN`, both as type **Secret**.
4. Deploy, then open `/admin` straight away and create the admin password. Until then, whoever opens `/admin` first can set it.

**A VPS or any Node host with a disk**

```bash
npm ci && npm run build
DATABASE_URL=file:/var/lib/siam-barber/siam.db npm start
```

The tables are created on the first request.

## Telegram reminders (optional, free)

Customers tap **Get a reminder on Telegram** on the confirmation screen. The bot confirms the booking, then sends a
reminder the day before, at the hour set in **Admin → Settings → Notifications** (18:00 by default, shop time). The
barber can also hide the Telegram or calendar buttons there (customers already linked still get reminders). Without
the variables below the button is hidden and nothing is sent.

1. In Telegram, talk to **@BotFather** → `/newbot`. Note the bot's username and its token.
2. In the Worker's **Settings → Variables and Secrets**, add:
   - `TELEGRAM_BOT_TOKEN` (Secret): the token from BotFather.
   - `TELEGRAM_BOT_USERNAME`: the username without `@`, e.g. `SiamBarberBot`.
   - `TELEGRAM_WEBHOOK_SECRET` (Secret): any long random string (letters, digits, `_`, `-`).
   - `SITE_URL`: the site address, e.g. `https://siam-barber.<you>.workers.dev`.
3. Register the webhook once (PowerShell, same values):
   ```powershell
   Invoke-RestMethod "https://api.telegram.org/bot<TOKEN>/setWebhook" -Method Post -Body @{ url = "<SITE_URL>/api/telegram/webhook"; secret_token = "<WEBHOOK_SECRET>"; allowed_updates = '["message"]' }
   ```
4. The hourly cron (`wrangler.jsonc` → `triggers`) is deployed with the Worker; nothing else to set up.

Each reminder goes out once (`reminder_sent_at`). If a customer blocks the bot, their chat is forgotten.

## SMS reminders (optional, paid)

One short SMS the day before, through [web2sms.gr](https://www.web2sms.gr). No SMS is sent for confirmation. It goes
only to Greek mobiles, and not to customers linked to Telegram. The text always fits in one SMS.

1. In web2sms.gr, open **Προγραμματιστές (API)** and create a key. If the menu is missing, ask them to enable the API.
   Have a sender name approved (e.g. `SiamBarber`) and buy credits.
2. In the Worker's **Runtime variables and secrets**, add:
   - `WEB2SMS_API_KEY` (Secret): the key.
   - `WEB2SMS_SENDER`: the approved sender name, exactly as in the account.
   - `TELEGRAM_WEBHOOK_SECRET` must be set too, even without Telegram: it protects the hourly job.
3. In **Admin → Settings → Notifications**, switch **SMS reminder** on and choose the time.

Failed messages are retried every hour until 21:00. Errors (e.g. no credits) appear in the Worker's logs as
`sms reminder`.

## Project structure

```text
src/
├── app/
│   ├── page.tsx              # customer booking page
│   ├── cancel/               # cancellation page (/cancel#<token>)
│   ├── admin/                # the barber's screen
│   └── api/                  # thin route handlers: validate, call lib/, return JSON
├── components/
│   ├── booking/              # booking flow: day grid, times, details, confirmation
│   └── admin/                # schedule, week pager, quick booking, settings
└── lib/
    ├── bookings.ts           # availability, create/cancel, day view, blocks, holidays
    ├── time.ts               # date and slot math in the shop's time zone
    ├── auth.ts               # admin password, sessions, lockout
    ├── db.ts                 # libSQL client, schema, migrations
    ├── settings*.ts          # shop settings, defaults, validation
    ├── telegram.ts           # optional Telegram confirmations and reminders
    ├── csv.ts                # the file downloaded from /admin/insights
    ├── insights.ts           # numbers for /admin/insights
    ├── sms.ts                # optional SMS reminders (web2sms.gr)
    └── i18n.ts               # Greek and English texts
```

`src/lib/config.ts` holds the shop's fixed details (name, barber, area, time zone) and the starting values for the settings, used until the barber first saves his own.
