# Unicorn Bridge

Your CBS way into NYC startups. (Formerly Project Bridge.) A map of New York's venture-backed startups and the CBS people who can open their doors, built for the Startup Seeker persona in the Team 12 BRD (Prompt to Product, fall 2026).

This version runs on **real data**: NYC venture-backed companies (students see those that raised $50M+; the CMC sets the bar), the CBS-affiliated people LinkedIn lists at them, speakers from CBS events, and about 1,150 live business roles pulled from each company's own job board.

## Stack

| Part | What | Where |
| --- | --- | --- |
| App | React 19 + Vite, served as static assets | `src/` |
| API | Cloudflare Worker | `worker/` |
| Database | Cloudflare D1 (SQLite) | `migrations/` |
| Resumes | Cloudflare R2 (private): the set-up resume and interest-list copies | `RESUMES` binding |
| Sign-in | Cloudflare Access, one-time code to a Columbia email | Zero Trust dashboard |
| Roles refresh | Worker cron checks daily; runs on the interval the CMC sets (default monthly), plus a "Refresh now" button | `worker/roles.ts` |
| AI | Claude, only to read titles and event descriptions (optional key) | `worker/ai.ts` |
| Shared rules | Function taxonomy, title rules, pay and visa extraction, CSV import checks | `shared/` |

## Run it locally

You need Node 22. No Cloudflare account is needed to run locally.

1. Install packages.

   ```bash
   npm install
   ```

2. Put the seed CSVs in `data/seed/` (unzip `bridge_seed_data_v3.zip` there). `data/` is git-ignored: the repo is public and the data holds real people's names.

3. Create the local settings file.

   ```bash
   cp .dev.vars.example .dev.vars
   ```

   Add your email to `TEAM_EMAILS` to see the Product team view. Add `ANTHROPIC_API_KEY` if you want AI title reading and the CBS events import.

4. Create the local database and load the seed.

   ```bash
   npm run db:migrate:local
   ```

   ```bash
   npm run db:seed:local
   ```

5. Start the app.

   ```bash
   npm run dev
   ```

   Open http://localhost:5173, sign in with any `columbia.edu` email (the code is shown on screen locally), and finish set-up.

6. Pull live roles: open the menu → Product team view → Data and refresh → **Refresh roles now** (about 10 seconds for 91 job boards).

To start over: `npm run db:reset:local`.

## Data

- `data/seed/`: the v3 seed exactly as delivered. Never edited.
- `data/curation/`: reviewed changes on top of it (structured titles, start months and cities for checked profiles; show/hide decisions; company and role fixes; speaker ties; speaker candidates from the CBS events feed).
- `npm run db:seed:local` merges both into `data/build/` (CSV files in the upload format, `CHANGES.md`, `seed.sql`).
- In the app, the **Data upload** (Product team view) takes the same CSVs, checks them against the data rules, shows what would change, then publishes. This is also how the CMC would replace the seed with the official alumni lists.

### Rules enforced in code (from `DATA_GUIDE_FOR_AGENT.md`)

- Who appears is decided by the data (`show_on_card`, current CBS students as classmates, approved speakers), in the import and in the API. The browser never receives hidden people, `verification_note`, or `connection_degree_to_arthur` (neither is stored).
- Labels: "CBS MBA '26" only where program and class year were checked; otherwise "CBS". The person drawer says "Listed on LinkedIn as CBS-affiliated".
- Opt-out: `/remove` is public. A matched person is hidden at once for everyone; the team confirms within 48 hours. A re-upload never un-hides them.
- Sources: every card and every funding figure shows its source link and last-verified date.
- No company scoring: every sort is one stated fact (most CBS people, most recent round, most roles, most raised).
- Pay and visa only as stated: the job board's pay field or a range written in the posting; visa only from explicit wording, with the sentence kept as evidence.
- Bridge never contacts anyone. Students copy the draft and send it themselves.

## Deploy to Cloudflare

One-time setup (account owner):

1. `npx wrangler login`
2. Create the database and bucket:

   ```bash
   npx wrangler d1 create bridge
   ```

   ```bash
   npx wrangler r2 bucket create bridge-resumes
   ```

   Put the `database_id` from the first command into `wrangler.jsonc`.
3. Apply the schema and load the data:

   ```bash
   npx wrangler d1 migrations apply bridge --remote
   ```

   ```bash
   npx wrangler d1 execute bridge --remote --file data/build/seed.sql
   ```

4. Deploy:

   ```bash
   npm run deploy
   ```

5. Sign-in: in the dashboard, Workers & Pages → unicorn-bridge → Settings → Domains & Routes → **Enable Cloudflare Access** on the workers.dev URL. Edit the policy: Include → Emails ending in `@columbia.edu` and `@gsb.columbia.edu`; login method One-time PIN. Add a second Access application for the path `/remove` and `/api/removal` with a **Bypass** policy, so people who are listed can ask to be removed without a Columbia email.
6. Set the account-specific settings as secrets (the repo is public, so they never go in `wrangler.jsonc`): `ACCESS_TEAM_DOMAIN` (your `<team>.cloudflareaccess.com`), `ACCESS_AUD` (the Access application's audience tag, which tells the Worker a sign-in was issued for this app), `TEAM_EMAILS` (comma-separated product team and CMC emails, who see the data upload and team tools; `*` makes every signed-in user an admin, so keep the Access policy narrow if you use it), and optionally `ANTHROPIC_API_KEY`. Use `npx wrangler secret put NAME` for each. Until they are set, every data request is refused.

The roles refresh needs the Workers Paid plan ($5/month): the free plan allows 10 ms of CPU and 50 outside requests per run, and the refresh calls 91 job boards.

## Code map

```
shared/functions.ts  the eight business functions, title rules, pay and visa extraction
shared/seed.ts       CSV parsing, import checks and SQL (used locally and by the upload page)
worker/index.ts      API routes, privacy filtering, team tools
worker/auth.ts       Cloudflare Access token check; local code sign-in
worker/roles.ts      weekly job-board refresh
worker/events.ts     CBS events feed → speaker candidates for review
worker/ai.ts         Claude calls (titles, event speakers)
src/lib/store.tsx    app state over the API
src/lib/compute.ts   tie strength, labels, momentum, the pattern line
src/lib/match.ts     directory rows, single-fact sorts, For You
src/pages/           one file per screen
```
