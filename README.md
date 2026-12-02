# Money Track

Records every Bancolombia purchase alert that reaches Gmail as an expense. You see the expenses behind a login with two-step verification, and Claude does the analysis: either you export them (Markdown or CSV), or you connect claude.ai to the app with a read-only connector.

The app has no categories and no AI on purpose: it only collects expenses, and Claude analyses them.

```
Bancolombia alert ─► Gmail filter adds the label expenses/pending
                       │  Apps Script, every hour
                       ▼
             POST /api/ingest   (Authorization: Bearer INGEST_SECRET)
                       │  "Compraste $56.713,00 en EXITO COLOMBIA con tu T.Deb *1234, el 01/12/2026 a las 18:52"
                       ▼
   Supabase ─ inbound_emails (raw email, one row per Gmail message) ─► expenses
                       │
   Web app (password + authenticator code): list · add · edit · note · delete · inbox · export
                       │
   Claude ─ "Copy for Claude" / CSV, or the connector at /api/mcp (read-only)
```

| Path | What it is |
| --- | --- |
| `apps-script/Code.gs` | Gmail → app sync. You paste it into script.google.com |
| `supabase/migrations/` | Tables, row-level security, and the `ingest_email` function |
| `lib/parser/` | Bancolombia alert parser, plus fixtures and tests |
| `app/api/ingest`, `app/api/health` | Endpoints the Apps Script calls |
| `app/(app)/` | Expenses and Inbox pages and their server actions |
| `app/api/export` | CSV and Markdown export |
| `app/api/mcp`, `app/oauth/consent`, `app/.well-known/` | Claude connector (phase 2) |
| `proxy.ts` | Sends every page to login and then two-step verification |

---

## Setup (once, about 30 minutes)

You need accounts on GitHub, Vercel (Hobby) and Supabase (Free), the Gmail account that receives the alerts, and an authenticator app (Google Authenticator, 1Password, Authy…).

### 1. Supabase

1. **Create a project** on the Free plan. For region, pick **East US (North Virginia)**. It's next to Vercel's default function region, so pages load quickly. Keep the database password: the CLI asks for it in the next step.
2. **Create the tables** from this folder:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```
   Or paste `supabase/migrations/20261201000000_init.sql` into the dashboard's **SQL Editor** and run it.
3. **Create your user**: Authentication → Users → Add user → Create new user. Enter your email and a password of 12 or more characters, and tick *Auto Confirm User*. Copy the **User UID**.
4. **Lock it down**:
   - Authentication → Sign In / Providers: turn **off** *Allow new users to sign up*.
   - In the Email provider settings, set the minimum password length to 12.
   - Authenticator-app (TOTP) MFA is on by default for hosted projects.
5. **Keys**: Project Settings → API Keys. Copy the **publishable** key (`sb_publishable_…`) and create a **secret** key (`sb_secret_…`). The project URL is `https://<project-ref>.supabase.co`.

### 2. Vercel

1. Push this folder to a **private** GitHub repository, then import it in Vercel. Vercel detects Next.js on its own.
2. Before the first deploy, add these **Environment Variables**. The `NEXT_PUBLIC_*` ones are built into the page at build time.

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…` |
   | `INGEST_SECRET` | output of `openssl rand -base64 48` |
   | `OWNER_USER_ID` | the User UID from step 1.3 |
   | `BANK_SENDER` | the Bancolombia sender address (see step 3.1) |
   | `CANONICAL_HOST` | your app's main address, e.g. `<app>.vercel.app` (needed for passkeys) |
   | `APP_TIMEZONE` | `America/Bogota` |
   | `DEFAULT_CURRENCY` | `COP` |

3. **Deploy**, then open `https://<app>.vercel.app`. Sign in, scan the QR code with your authenticator app, and type the 6-digit code. From then on, every sign-in asks for a code.
4. In Supabase, go to Authentication → URL Configuration and set **Site URL** to `https://<app>.vercel.app`.

Always use the **production** domain. Vercel puts preview deployments behind its own login, so the Apps Script and Claude can't reach them.

### 2b. Passkeys (Face ID / Touch ID sign-in)

A passkey is tied to one web address, so pick your final address first.

1. In Supabase, open Authentication → Passkeys and enable them. Set the relying party ID to `<app>.vercel.app`, the allowed origin to `https://<app>.vercel.app`, and the display name to `Money Track`.
2. In the app, sign in with your password and code, open **Security**, and click **Add a passkey on this device**. A passkey saved in iCloud Keychain on your Mac also appears on your iPhone, and the other way around.
3. From then on, use **Sign in with passkey**. You don't need the password or the code.

The app treats a passkey sign-in as a full two-step sign-in: the device plus Face ID, Touch ID or the passcode. It refuses passkeys that weren't unlocked that way. Adding or removing passkeys still needs password + code, so someone who only has your password can't add one.

### 3. Gmail → app (Apps Script)

1. Open a real Bancolombia alert in Gmail, click the sender name, and copy the **exact address**. Make sure `BANK_SENDER` in Vercel covers it. The value can be a full address, or `@domain` to allow a domain and its subdomains; separate several entries with commas. If you change it, redeploy.
2. Go to [script.google.com](https://script.google.com) → **New project**, name it *Money Track sync*, and replace the contents of `Code.gs` with `apps-script/Code.gs`.
3. Open ⚙ Project Settings → **Script Properties** and add:
   - `INGEST_URL` = `https://<app>.vercel.app/api/ingest`
   - `INGEST_SECRET` = the same value as in Vercel
4. In the editor, select **`install`** and click **Run**. Google asks for permission to read and change Gmail and to connect to an external service. Since this is your own unverified script, Google warns that it "hasn't verified this app": click *Advanced → Go to Money Track sync*.
   This creates the labels `expenses/pending`, `expenses/done` and `expenses/error`, plus two triggers: a sync every hour and a daily health ping.
5. In Gmail, go to Settings → Filters → **Create new filter**:
   - **From**: the sender address → *Create filter*
   - Tick *Apply the label* `expenses/pending` and *Never send it to Spam*.
   - Tick **Also apply filter to matching conversations** to bring in past alerts.

   Match on the sender only, not on words like "Compraste". That way every bank alert reaches the app, and the ones it can't read show up on the Inbox page instead of getting lost.
6. Run **`syncExpenses`**. If you labelled old alerts after an earlier sync, run **`backfill`** instead. Open *Executions* to see the log. The expenses appear in the app, and the threads move to `expenses/done` and out of the inbox (set `ARCHIVE_WHEN_DONE = false` in the script to keep them in the inbox).

The app keys each Gmail message by its ID, so sending the same message twice never creates a second expense.

### 4. Daily use

- **Expenses** shows one month at a time with its total.
  - *+ Add expense* is for cash and anything else that never sends an email.
  - *Edit* changes the date, amount, merchant or note. *Delete* removes the expense; the original email stays stored, so it is never imported again.
- **Inbox** lists bank emails that contain an amount but a sentence the parser doesn't know yet (transfers, bill payments…). Use *Create expense* (the amount is prefilled) or *Ignore*.
- **Export for Claude**: pick the dates, click **Copy for Claude**, and paste into a claude.ai chat. You could ask, for example: "Where does most of my money go? Any merchants growing month over month?" *Download CSV* gives the same data for spreadsheets or file upload.

---

## Phase 2: let claude.ai read your expenses directly (optional)

claude.ai custom connectors sign in with OAuth. This app uses Supabase Auth as the OAuth server and serves a read-only MCP endpoint at `/api/mcp`. The tools are:

- `get_overview`
- `list_expenses(from, to, merchant_contains?, limit?)`
- `spending_summary(from, to, group_by: day|week|month|merchant)`

All three are read-only, and nothing in the connector can change or delete data.

1. **Supabase → Project Settings → JWT Keys**: switch to **asymmetric** signing keys (ECC P-256) and make the new key the one in use.
2. **Supabase → Authentication → OAuth Server**:
   - Enable it.
   - Set *Authorization path* to `/oauth/consent`.
   - Turn on **Dynamic client registration** (claude.ai uses it to register itself).
   - Check that the Site URL (step 2.4) is your Vercel URL: Supabase sends you to `Site URL + /oauth/consent` to approve.
3. Check the discovery documents:
   ```bash
   curl -i https://<app>.vercel.app/api/mcp       # 401 with WWW-Authenticate: Bearer … resource_metadata="…"
   curl https://<app>.vercel.app/.well-known/oauth-protected-resource/api/mcp
   curl https://<project-ref>.supabase.co/.well-known/oauth-authorization-server/auth/v1
   ```
   The last command should return JSON that includes a `registration_endpoint`. The local Supabase stack serves this document at `/auth/v1/.well-known/oauth-authorization-server` instead; the hosted path above is the one Supabase documents.
4. **claude.ai → Settings → Connectors → Add custom connector**:
   - Name it *Money Track*, with URL `https://<app>.vercel.app/api/mcp`.
   - Click *Connect*. You land on the app: sign in, enter your authenticator code, and click **Allow read access**.
5. In a chat, enable the connector and ask, for example: "Using Money Track, how much did I spend last month, and at which merchants?"

To revoke access, remove the connector in claude.ai and delete its client in Supabase's OAuth Server section.

Supabase's OAuth server is in **beta**. If it ever breaks, the export in Phase 1 keeps working, since it doesn't depend on the connector.

---

## How it is secured

- **One user, sign-ups off, two steps required.**
  - Fully signed in means password + authenticator code (`aal2`), or a passkey unlocked with Face ID, Touch ID or the passcode.
  - `proxy.ts` sends every page to `/login`, then to `/mfa` until the session is fully signed in.
  - The database adds a restrictive row-level-security policy with the same rule, so a password-only session reads zero rows even if it calls Supabase directly.
- **Row-level security** on both tables.
  - The browser only has the publishable key.
  - A signed-in user can change an email's status, but never its body.
  - Only the server can call `ingest_email`, using the secret key.
- **Ingest endpoint** (`/api/ingest`):
  - It accepts POST only.
  - The bearer secret is compared in constant time.
  - Bodies over 256 KB are rejected.
  - Fields are checked against a schema.
  - The sender must be allow-listed (`BANK_SENDER`).
  - It is idempotent per Gmail message.
- **Claude connector**:
  - It accepts only OAuth tokens that Supabase issued to a registered client (a normal web-session token is refused) and that belong to `OWNER_USER_ID`.
  - Approving a client requires password plus authenticator code.
  - The tools are read-only.
- **Headers**: a strict Content-Security-Policy, `frame-ancestors 'none'` / `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `noindex`.
- **Secrets** live only in Vercel environment variables and Apps Script Script Properties. `.env*` files are git-ignored, except `.env.example`.
- **Free-tier pause**: Supabase Free pauses after a week without activity. The Apps Script's daily `keepAlive` calls `/api/health` to prevent that.

---

## Local development

Requires Docker.

```bash
npm install
npx supabase start          # local Postgres + Auth; prints the local keys
npx supabase db reset       # applies supabase/migrations
cp .env.example .env.local  # fill in with the values `supabase start` printed
```

Create the local user. Put the `id` it returns in `OWNER_USER_ID`:

```bash
curl -s http://127.0.0.1:54321/auth/v1/admin/users \
  -H "apikey: $SUPABASE_SECRET_KEY" -H "Authorization: Bearer $SUPABASE_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"<12+ characters>","email_confirm":true}'
```

Then run:

```bash
npm run dev                 # http://localhost:3000
npm test                    # parser, amounts, dates, export, ingest helpers
npm run lint && npm run typecheck && npm run build
```

To send a fake alert:

```bash
curl -s localhost:3000/api/ingest -H "Authorization: Bearer $INGEST_SECRET" -H 'Content-Type: application/json' \
  -d "{\"messageId\":\"test-1\",\"from\":\"Bancolombia <alertasynotificaciones@bancolombia.com.co>\",\"subject\":\"Alertas y Notificaciones\",\"date\":\"2026-12-01T23:52:00Z\",\"body\":$(jq -Rs . < lib/parser/__tests__/fixtures/exito.txt)}"
```

`AGENTS.md` is written by `next dev`; leave it in place.

## Adding a new alert type

When an alert lands in the Inbox because the parser doesn't know its sentence:

1. Copy its text into `lib/parser/__tests__/fixtures/<name>.txt`. Replace the card or account digits with fake ones.
2. Add a pattern to `lib/parser/index.ts` and a test to `lib/parser/__tests__/parser.test.ts`.
3. Run `npm test`, then deploy. Emails already in the Inbox stay there; turn them into expenses with *Create expense*.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Apps Script fails with "rejected INGEST_SECRET" | The Script Properties secret doesn't match Vercel's. Threads stay in `expenses/pending` until it matches. |
| Threads under `expenses/error` | The app refused them for good, usually because the sender isn't in `BANK_SENDER`. Fix the setting, move the threads back to `expenses/pending`, and run `backfill`. |
| An alert shows up in Inbox instead of Expenses | Its sentence is new. See *Adding a new alert type*. |
| Login loops back to `/mfa` | The authenticator code expired or your clock is off. Each code lasts 30 seconds. |
| Supabase project paused | The `keepAlive` trigger is missing. Run `install` again. To restore the project, use the Supabase dashboard. |
| claude.ai can't connect | Run the three `curl` checks in Phase 2. Make sure the OAuth Server is enabled with dynamic registration, and that Site URL is the Vercel URL. |
