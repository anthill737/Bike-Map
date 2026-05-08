# Running Bike Map locally

## Quick start (dev mode — no Supabase needed)

The repo ships with `VITE_DEV_SKIP_AUTH=true` in `.env`, which bypasses
Supabase authentication entirely and goes straight to the map view.

1. Install dependencies: `npm install`
2. Double-click **`run.bat`** (Windows) — the browser opens automatically.

You will see the map labelled **"dev@localhost [DEV]"** in the header.
The Sign-out button is disabled in this mode (there is no real session).

In dev mode the signed-in user is treated as an Admin, so the **Manage
Invites** button is visible and the invite management screen can be inspected.
Supabase calls from that screen will fail gracefully (no real connection), which
is expected — full invite management requires a real Supabase project.

> **Dev mode limitation:** Features that write to Supabase (Save Route, Group
> Amenities, Out-of-Order Reports, Invite Management) require a real Supabase
> connection and will fail in dev mode. Switch to full setup for end-to-end
> testing.

To test real sign-in, remove `VITE_DEV_SKIP_AUTH=true` from `.env` and
follow the full setup steps below.

### Map features in dev mode

- **OSM Amenity icons** (bathrooms and water stations) are loaded from OpenStreetMap and appear on the map. The **"Loading amenities…"** badge at the bottom of the map shows when a fetch is in progress.
- **Locate** button (in the app header, next to the **+ Amenity** button) — tap it to center the map on your device's GPS location. The browser will ask for location permission; if you deny it, a brief message is shown and the map stays at the current position. On first load the app automatically requests your location once.

---

## Full setup (real Supabase sign-in)

### Prerequisites

- Node.js 20+ and npm installed (see [Installing Node.js on Windows](#installing-nodejs-on-windows) below)
- A [Supabase](https://supabase.com) account (free tier, no credit card required)
- A [GraphHopper](https://www.graphhopper.com/) API key (free tier, no credit card required)

---

### Installing Node.js on Windows

If you do not yet have Node.js installed:

1. Go to [https://nodejs.org](https://nodejs.org) and click **LTS** to download the Windows installer (`.msi`).
2. Run the installer. Accept all defaults. It installs both `node` and `npm`.
3. Open a new **PowerShell** window (or Command Prompt) and verify:
   ```
   node --version
   npm --version
   ```
   Both should print a version number (Node 20.x or newer, npm 10.x or newer).

> **Tip:** If `node` is not found after installation, close all open terminals and open a new one — the PATH update takes effect on new shells.

---

### Step 1 — Install dependencies

Open PowerShell in the project folder and run:

```
npm install
```

---

### Step 2 — Create a Supabase project

1. Go to [https://supabase.com](https://supabase.com) and sign in (or create a free account).
2. Click **New project**.
3. Give the project a name (e.g. `bike-map`), choose a region close to you, and set a strong database password. Save that password — you'll need it for database migrations in a later setup step.
4. Wait about 2 minutes for the project to finish provisioning.

---

### Step 3 — Enable Email authentication

> **This step is required.** Supabase projects have email auth disabled by default.

1. In your Supabase project dashboard, go to **Authentication → Providers**.
2. Find **Email** and toggle it **on**.
3. Under **Email**, make sure **Enable email confirmations** and/or **Magic Link** are enabled (the defaults are fine).
4. Click **Save**.

If you skip this step, clicking "Send sign-in link" will fail with a network error.

---

### Step 4 — Copy your Supabase credentials

1. In your Supabase project dashboard, open **Project Settings** (gear icon in the left sidebar).
2. Click **API** in the settings menu.
3. Under **Project URL**, copy the URL (looks like `https://abcdefghijklm.supabase.co`). This is your `VITE_SUPABASE_URL`.
4. Under **Project API keys**, copy the **anon / public** key. This is your `VITE_SUPABASE_ANON_KEY`.

> **Important — copy the API URL, not the dashboard URL.** Your API URL looks like `https://abcdefghijklm.supabase.co`. Do **not** copy the browser's address bar URL while you are in the Supabase dashboard (`https://supabase.com/dashboard/project/...`) — that dashboard URL will not work as `VITE_SUPABASE_URL`.

---

### Step 5 — Set up the database

The project folder contains a file called **`database-setup.sql`**. You will open it
in Notepad, copy all of its contents, and paste them into the Supabase SQL Editor.

#### Open the Supabase SQL Editor

1. In your Supabase project dashboard, click **SQL Editor** in the left sidebar (the icon looks like `</>`)
2. Click **New query** near the top-left of the page — a blank text area appears

#### Copy and run the SQL

1. Open **File Explorer** and navigate to the Bike Map project folder
2. Right-click the file **`database-setup.sql`** → **Open with** → **Notepad**
3. In Notepad: press **Ctrl+A** to select all, then **Ctrl+C** to copy
4. Click inside the blank Supabase SQL Editor text area
5. Press **Ctrl+A** then **Delete** to clear any existing text
6. Press **Ctrl+V** to paste
7. Click the green **Run** button (or press **Ctrl+Enter**)

> ⚠️ **If you get a syntax error:** You may have opened RUN.md instead of `database-setup.sql`.
> RUN.md is a formatted document; `database-setup.sql` is the plain SQL file. Open
> `database-setup.sql` in Notepad, copy from there, and try again.

#### Confirm all 4 tables were created — REQUIRED

The last statement in `database-setup.sql` is a verification SELECT. After clicking **Run**,
look at the **Results panel** at the bottom of the SQL Editor. You should see exactly
**4 rows** confirming all tables were created:

| table_name      | status   |
|-----------------|----------|
| group_amenities | EXISTS ✓ |
| invites         | EXISTS ✓ |
| reports         | EXISTS ✓ |
| routes          | EXISTS ✓ |

**If you see fewer than 4 rows**, the SQL stopped partway through (possibly due to a
timeout or a statement that failed silently). Click **New query**, paste the full
contents of `database-setup.sql` again, and click **Run**. The file is safe to run
multiple times — every statement is idempotent and will not duplicate data.

**If you see 0 rows or the Results panel is empty**, you may be looking at the wrong
Supabase project. Check that the project shown in the top-left of the Supabase dashboard
is the same one whose API URL is configured in your Vercel environment variables
(see Step 12).

> **Note — "Table public.spatial_ref_sys is public, but RLS has not been enabled":**
> This warning from Supabase Advisor is expected and safe to ignore. `spatial_ref_sys`
> is an internal PostGIS reference table that Supabase exposes automatically. You did
> not create it and cannot add RLS to it. It does not contain any of your app's data.

#### After running the SQL

1. **Sign out** of Bike Map at `https://bike-map.vercel.app` (Sign out button in the header)
2. **Sign in again** — enter your email, click "Send sign-in link", and click the link in the email
3. The Saved Routes panel (top-right of the map, click ▼ to expand) should now show
   **"No saved routes yet."** instead of an error

> **If you previously ran the database setup before May 2026:** The Saved Routes
> access policy was updated so each user sees only their own routes. Re-run
> `database-setup.sql` in the SQL Editor to apply the fix — it is safe to run
> multiple times and will not delete any data.

#### Granting Admin access to additional emails

Both `anthonyhill737@gmail.com` and `anthony.hill@vwa-llc.com` are already seeded as Admins
by `database-setup.sql`. After signing in you should see the **Manage Invites** button in the header.

To add a different email as Admin, open a **New query** in the SQL Editor and run:

```sql
INSERT INTO public.invites (email, role)
VALUES ('your@email.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';
```

---

### Step 6 — Get a GraphHopper API key

1. Go to [https://www.graphhopper.com/](https://www.graphhopper.com/) and sign up for a free account.
2. After signing in, navigate to your [Dashboard](https://graphhopper.com/dashboard/).
3. Copy your API key from the dashboard. This is your `VITE_GRAPHHOPPER_API_KEY`.

---

### Step 7 — Create your local environment file

Open `.env` in your editor and replace the placeholder values with your real credentials.
Also remove (or comment out) the `VITE_DEV_SKIP_AUTH=true` line so real auth is used:

```
VITE_SUPABASE_URL=https://abcdefghijklm.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
VITE_GRAPHHOPPER_API_KEY=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
# VITE_DEV_SKIP_AUTH=true   ← keep commented out for real auth
```

> **Never commit `.env` to git.** It is listed in `.gitignore` to prevent accidental exposure of credentials.

---

### Step 8 — Start the development server

Double-click **`run.bat`** or run:

```
npm run dev -- --open
```

The app will open in your browser automatically. On first load it shows the sign-in page.

> **Important:** Vite reads `.env` once at server startup. If you edit `.env` while the server is already running, stop the server (`Ctrl+C`) and restart it.

---

## Deploying to production

The app is already deployed at **`https://bike-map.vercel.app`**.

To update the deployment after local code changes, from the project root:

```
node deploy-vercel.mjs
```

This script builds and deploys the current code using the Vercel CLI with the stored token.

---

### Deploying from scratch (if starting over or handing off)

Once local sign-in works end-to-end, you can deploy to a public URL using Vercel (recommended) or Netlify.

**Prerequisites before deploying:**
- Real values for `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_GRAPHHOPPER_API_KEY` in hand

---

### Option A — Vercel (recommended)

Vercel detects Vite projects automatically and has a generous free tier. The repo already includes a `vercel.json` that configures SPA routing.

#### Step 9 — Install the Vercel CLI

Run this once (requires Node.js):

```
npm install -g vercel
```

#### Step 10 — Log in to Vercel

```
vercel login
```

Follow the prompts — it opens a browser window to authenticate.

#### Step 11 — Deploy

From the project root directory:

```
vercel
```

When prompted:
- **Set up and deploy?** → Yes
- **Which scope?** → Choose your personal account
- **Link to existing project?** → No (first deploy)
- **What's your project's name?** → `bike-map` (or any name you like)
- **In which directory is your code located?** → `.` (current directory, press Enter)

Vercel auto-detects the Vite framework and applies `vercel.json` automatically.
After the deploy completes, Vercel prints a **preview URL** (e.g. `https://bike-map-abc123.vercel.app`).

#### Step 12 — Add environment variables

The deployed app needs your real credentials. Go to your Vercel dashboard:

1. Open [https://vercel.com/dashboard](https://vercel.com/dashboard) and select the `bike-map` project.
2. Click **Settings** → **Environment Variables**.
3. Add each variable (set **Environment** to all three: Production, Preview, Development):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://your-project-ref.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | `eyJhbGci...` (the full anon key) |
   | `VITE_GRAPHHOPPER_API_KEY` | `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` |

   > **Do NOT add `VITE_DEV_SKIP_AUTH`** to Vercel's environment variables. If you set `VITE_DEV_SKIP_AUTH=true` in the dashboard, your deployed app will bypass authentication entirely and anyone who visits the URL will be let straight in without signing in.

4. After saving all three, push a production deployment:

   ```
   vercel --prod
   ```

   Note the **production URL** Vercel prints (e.g. `https://bike-map.vercel.app`). This is your app's permanent public URL.

---

### Option B — Netlify (alternative)

The repo includes a `netlify.toml` that configures the build and SPA routing.

#### Step 9B — Install the Netlify CLI

```
npm install -g netlify-cli
```

#### Step 10B — Log in and deploy

```
netlify login
netlify deploy --build --prod
```

When prompted for the publish directory, enter `dist`.

#### Step 11B — Add environment variables

1. Go to your Netlify site dashboard → **Site configuration** → **Environment variables**.
2. Add the same three variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GRAPHHOPPER_API_KEY`.

   > **Do NOT add `VITE_DEV_SKIP_AUTH`** to Netlify's environment variables. Setting it to `true` in the dashboard would bypass authentication on your deployed site.

3. Trigger a redeploy:

   ```
   netlify deploy --build --prod
   ```

---

### Step 13 — Configure Supabase for the deployed URL ⚠️ REQUIRED

> **This is the most commonly missed step.** Without it, magic-link emails will
> redirect to the wrong URL (often `localhost`) instead of your deployed app.

Magic-link emails include a redirect URL. Supabase blocks redirects to origins it doesn't know about and falls back to its configured **Site URL** (which defaults to `localhost`). You must register your deployed URL.

1. Go to your Supabase project dashboard → **Authentication** → **URL Configuration**.
2. Under **Site URL**, replace the current value with your deployed URL — **copy it exactly from your browser's address bar**:
   ```
   https://bike-map.vercel.app
   ```
3. Under **Redirect URLs**, click **Add URL** and paste the same URL (no trailing slash):
   ```
   https://bike-map.vercel.app
   ```
4. Also add `http://localhost:5173` to the Redirect URLs list so local dev still works:
   ```
   http://localhost:5173
   ```
5. Click **Save**.
6. After saving, **send a fresh sign-in link from the production URL** (`https://bike-map.vercel.app`) — not from localhost. Old magic-link emails that were sent before this step was done will still redirect to the old URL; you need a new link.

> **Symptom if skipped:** The magic-link email takes you to `localhost` or to a URL that doesn't load the app. Fix: complete this step, then visit `https://bike-map.vercel.app` in your browser and click "Send sign-in link" again to get a fresh link.

---

### Deployment verification checklist

After deploying, confirm every item before sharing the URL:

1. [ ] Open `https://bike-map.vercel.app` in a browser — the sign-in form is visible
2. [ ] The sign-in page title shows "Bike Map"
3. [ ] Chrome DevTools → Console (F12) shows no red errors on the sign-in page
4. [ ] Enter your email and click **Send sign-in link** → you receive the magic-link email within ~1 minute
5. [ ] Click the magic-link in the email → the app opens **at `https://bike-map.vercel.app`** and you are signed in (if this redirects to `localhost`, complete Step 13 and request a new sign-in link)
6. [ ] The map renders with tile imagery — no blank/grey screen
7. [ ] OSM Amenity icons (amber circles = bathrooms, blue circles = water stations) appear on the map — if no icons appear after 5–10 seconds, pan the map; a "Loading amenities…" badge appears at the bottom while they load
8. [ ] Tapping an Amenity icon shows the popup (type, "Add to Route", "Report broken")
9. [ ] The **Locate** button (in the header) centers the map on your GPS location after you grant permission
10. [ ] Route planning: click a Start point, click an End point → a blue route line appears with distance and time in the left panel
11. [ ] Click **▼ Saved Routes** (top-right panel) → expand it → you can save and reload routes; only routes you created are shown
12. [ ] On a phone (or Chrome DevTools device emulation, F12 → device toolbar), the layout is usable

---

## Running tests

Unit tests (Vitest) do **not** require a real Supabase project or API keys — they stub the environment internally:

```
npm test
```

End-to-end tests (Playwright) require a running dev server:

```
npm run test:e2e
```

---

## Environment variable reference

| Variable | Required | Where to find it |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes (unless `VITE_DEV_SKIP_AUTH=true`) | Supabase dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes (unless `VITE_DEV_SKIP_AUTH=true`) | Supabase dashboard → Project Settings → API → anon / public key |
| `VITE_GRAPHHOPPER_API_KEY` | Yes (route planning) | [graphhopper.com/dashboard](https://graphhopper.com/dashboard/) |
| `VITE_DEV_SKIP_AUTH` | No | Set to `true` in `.env` to bypass Supabase auth for local map testing only — **never set this in Vercel/Netlify dashboard** |

When deploying, add all three `VITE_*` variables to your Vercel or Netlify project's environment variable settings (not just `.env`, which is only read locally and is git-ignored).

---

## Troubleshooting

**Routes / reports / amenities show errors in the browser — "Not found" or server returned 404**
The database tables have not been created in your Supabase project. Follow Step 5 to run
`database-setup.sql` in the Supabase SQL Editor. After running, check the Results panel for
all 4 rows (invites, routes, group_amenities, reports). If any rows are missing, paste the
file into a **New query** and run it again. Once all 4 tables appear, sign out of the app
and sign back in to refresh your session.

> **If you're certain you ran the SQL:** you may be looking at a different Supabase project
> than the one configured in Vercel. In the Vercel dashboard → Settings → Environment
> Variables, confirm `VITE_SUPABASE_URL` matches the project where you ran the SQL
> (e.g. `https://tgjxpjhqxhgcxzwyzzyr.supabase.co`). If they don't match, run the SQL
> on the correct project or update the Vercel env var, then redeploy.

**I can see Saved Routes from other signed-in accounts**
The routes access policy was updated so each Group Member sees only their own Saved Routes.
To apply this fix to an existing Supabase project, open a **New query** in the SQL Editor and run:

```sql
DROP POLICY IF EXISTS "Group Member reads routes" ON public.routes;
CREATE POLICY "Group Member reads routes"
  ON public.routes FOR SELECT TO authenticated
  USING (creator_email = auth.email());
```

Alternatively, re-run the full `database-setup.sql` file — it is safe to run multiple times
and automatically applies the corrected policy. After running, redeploy the app:

```
node deploy-vercel.mjs
```

**Magic-link email never arrives in your inbox**

Check these in order:

1. **Spam / Junk folder** — Supabase sends from `noreply@mail.supabase.io`. Most email
   clients will treat this as spam on first receipt. Check Spam/Junk immediately after
   clicking "Send sign-in link".

2. **Corporate email filtering** — Exchange, Microsoft 365 Defender, and Google Workspace
   with strict filtering frequently quarantine or silently drop Supabase emails. If you
   are signing in with a work address (e.g. `you@company.com`), try signing in with a
   personal Gmail address first. If the Gmail link arrives quickly but the work address
   doesn't, corporate spam filtering is the cause. Solutions:
   - Add `mail.supabase.io` and `supabase.io` to your email's safe-senders / allowlist.
   - Ask your IT administrator to whitelist `mail.supabase.io`.
   - For a long-term fix, configure a **custom SMTP provider** (see below).

3. **Rate limiting** — Supabase free tier limits magic-link emails to **3 per email
   address per hour**. If you have clicked "Send sign-in link" multiple times in quick
   succession, subsequent emails are silently dropped. Wait one hour, then try again
   from a fresh visit to `https://bike-map.vercel.app`.

4. **Wrong redirect URL** — If Step 13 has not been completed, Supabase may reject the
   sign-in request before sending the email. Complete Step 13 (set Site URL and Redirect
   URLs in Supabase Authentication → URL Configuration), then request a fresh link.

5. **Custom SMTP (recommended for production)** — Supabase's built-in email has low
   deliverability compared to dedicated email providers. For reliable delivery to
   corporate inboxes, configure a custom SMTP provider in your Supabase dashboard:
   **Authentication → Settings → SMTP Settings**. [Resend](https://resend.com),
   [SendGrid](https://sendgrid.com), and [Postmark](https://postmarkapp.com) all have
   generous free tiers and high deliverability.

**Supabase Advisor warns "Table public.spatial_ref_sys is public, but RLS has not been enabled"**
This is expected and safe to ignore. `spatial_ref_sys` is an internal PostGIS reference
table that Supabase automatically includes in the `public` schema when you enable PostGIS.
You did not create it, you cannot add RLS to it, and it contains no application data.
Supabase's security advisor flags it for all PostGIS-enabled projects — it is a known
advisory that does not affect your app.

**Magic-link email redirects to `localhost` instead of the production URL**
This is the most common production issue. It happens for one of two reasons:

- **Reason A — You sent the sign-in link from localhost.** The app uses `window.location.origin` as the redirect URL. If you were at `http://localhost:5173` when you clicked "Send sign-in link", the magic link will point to `localhost`. Solution: visit `https://bike-map.vercel.app` in your browser and send the sign-in link from there.

- **Reason B — Supabase's Site URL is set to localhost.** If your Supabase project's Site URL is still the default (`http://localhost:3000` or similar), Supabase overrides the requested redirect URL with its Site URL. Solution: complete Step 13 above — set the Site URL to `https://bike-map.vercel.app` and add it to Redirect URLs, then save and request a new sign-in link from the production URL.

Either way: after fixing, **always request a fresh sign-in link** from the production URL. Old links from before the fix still point to the old redirect target.

**"VITE_SUPABASE_URL is not set" error in the browser**
You haven't set real credentials in `.env`, or the dev server started before you edited `.env`. Stop the server, fill in your credentials, and run again. Or add `VITE_DEV_SKIP_AUTH=true` to `.env` to bypass auth entirely.

**"Cannot reach the sign-in service" / "Failed to fetch" on clicking Send sign-in link**
This means the app cannot connect to Supabase. Check in order:
1. **Email auth is enabled** in your Supabase project: Authentication → Providers → Email → toggle On.
2. **Your `VITE_SUPABASE_URL` is the API URL** (e.g. `https://abcde.supabase.co`), not the dashboard URL (`https://supabase.com/dashboard/project/...`).
3. **Your `VITE_SUPABASE_ANON_KEY` is correct** — copy it from Project Settings → API → anon / public key (not the service role key).
4. Restart the dev server after editing `.env`.

**Amenity icons (bathrooms / water stations) are not visible on the map**
Amenity icons come from OpenStreetMap via the Overpass API (no Supabase auth needed). If they don't appear:

1. **Wait 5–10 seconds and watch for the "Loading amenities…" badge** at the bottom center of the map. If you see the badge but it never goes away, the fetch is hanging — try panning the map to trigger a new fetch.
2. **Check for a fetch error banner.** If Overpass returns an error, a red banner appears at the bottom: "⚠ Could not load public amenities." Click **Retry** to try again.
3. **Make sure you are zoomed in enough.** At very high zoom-out levels (zoom < 10) there may not be enough amenities in the bounding box to be visible. Zoom into a populated area and they should appear.
4. **Try the Locate button (in the header)** to center on your actual location — the default center is Chicago, and if your real location is far away, the initial fetch covers an area with no amenities.
5. **Check your network** — Overpass (overpass-api.de) is a third-party public service. If it is temporarily down or rate-limiting, the app automatically tries two fallback mirrors. A full failure is surfaced as the red error banner.
6. **Disable browser extensions temporarily** — ad blockers and privacy extensions sometimes block requests to overpass-api.de. Try in an incognito window.

**Sign-in fails with a Supabase error**
The sign-in page shows the actual Supabase error message. Check:
- Your `.env` credentials match the Supabase project where Email auth is enabled.
- Supabase's email rate limit (3 emails/hour on the free tier). Wait an hour and try again, or configure a custom SMTP provider in **Authentication → Settings → SMTP Settings**.

**"Routes table not found" or "Could not find table 'public.routes'" when saving a route**
The database setup SQL from Step 5 has not been run yet (or did not complete successfully). Go to
the Supabase SQL Editor, paste the full SQL block from Step 5 above, and click **Run**. After it
succeeds, sign out and back in to refresh your session.

**"Permission denied" when saving a route**
The RLS policy on the `routes` table requires a valid authenticated session. Make sure you are signed in and your session hasn't expired (sign out and back in). If the error persists, confirm the Step 5 SQL was applied successfully.

**"Schema cache out of date — sign out and sign back in"**
PostgREST caches the database schema and occasionally needs a refresh after new tables are created.
Sign out of the app, then sign back in. If you just ran the Step 5 SQL, the `NOTIFY pgrst` at the
end of the block triggers an immediate reload — but a fresh sign-in also forces a token refresh
that resolves this.

**The Manage Invites screen shows "Failed to load invites"**
The Step 5 SQL creates the `get_my_invite_role()` function and admin RLS policies. If you see this
error, the SQL was not run. Paste and run the Step 5 SQL block, then sign out and back in.

**I don't see the Manage Invites button after signing in**
The Manage Invites button is only visible to users with `role = 'admin'` in the `invites` table.
The Step 5 SQL seeds both `anthonyhill737@gmail.com` and `anthony.hill@vwa-llc.com` as Admins.
If you used a different email, open a New query in the SQL Editor and run:

```sql
INSERT INTO public.invites (email, role)
VALUES ('your@email.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';
```

Then sign out and sign back in so the app re-reads your role.

**"Redirect URL not allowed" after clicking the magic-link email (production only)**
The deployed URL has not been added to Supabase's redirect allowlist. Follow Step 13 in the
deployment section above: Supabase dashboard → Authentication → URL Configuration → add your
`https://bike-map.vercel.app` to both **Site URL** and **Redirect URLs**, then click **Save**. After saving, request a fresh sign-in link from the production URL.

**Map loads on desktop but is blank on mobile**
Ensure your deployed URL uses `https://`. MapLibre GL and the Geolocation API both require a secure
origin on mobile browsers. If you see a blank map, check the browser's console for a mixed-content
or permission error.

**"Locate" button shows an error or nothing happens**
The browser requires explicit location permission. If you previously denied location access for the
site, you need to re-enable it: in Chrome, click the lock icon in the address bar → Site settings →
Location → Allow. On iOS Safari, Settings → Safari → Location → Allow While Using App. After
granting permission, tap **Locate** again.

**Route planning returns "No route found" for a nearby start/end**
The free GraphHopper tier supports up to 500 requests/day. If you've exceeded the limit, requests
return a 429 error which the app surfaces as "No route found". Check your usage on the
[GraphHopper dashboard](https://graphhopper.com/dashboard/) and wait until the counter resets
(midnight UTC) before trying again.
