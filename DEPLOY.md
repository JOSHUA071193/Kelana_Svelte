# Deploying to IIS (Windows Server 2022)

This app builds to a self-contained Node.js server (via `@sveltejs/adapter-node`). IIS
doesn't run JavaScript itself — it hosts and manages the Node.js process directly via the
**HttpPlatformHandler** module: IIS starts `node.exe`, hands it a port to listen on, routes
all incoming requests there, and restarts it automatically if it crashes. No separate
background service to install or babysit.

```
Browser → IIS (port 80/443) → HttpPlatformHandler → node.exe (127.0.0.1:<dynamic port>)
```

The app talks to SQL Server, so besides the files there are two things the server needs:
connection settings (step 2, as `<environmentVariable>` lines in `web.config`) and its own
`App_*` tables (step 3).

## 0. Prerequisites

**On the server:**

1. **Node.js LTS** (22.x) — https://nodejs.org — plain default install is fine, just make
   sure "Add to PATH" is checked. (Needed to *run* the app — the build itself happens on
   your dev machine, not here.)
2. **IIS** — if not already installed: Server Manager → Add Roles and Features → Web
   Server (IIS). The defaults are fine.
3. **HttpPlatformHandler** —
   https://www.iis.net/downloads/microsoft/httpplatformhandler (direct MSI from
   Microsoft). That's the only extra IIS module needed — no URL Rewrite or ARR required
   for this approach.

**On your dev machine:** nothing extra — you already have everything needed to build.

## 1. Build here, copy the output to the server

Build locally, in this project folder:

```bash
npm run build
```

That produces a `build/` folder — the entire app (server code *and* client assets, images
included) lives in there. `src/`, `.svelte-kit/` etc. are **not** needed on the server at
all, only these four things are:

- `build/`
- `server.mjs`
- `package.json`
- `package-lock.json`

Copy just those four straight into the folder that will *be* the IIS site (same relative
layout: `build\` as a subfolder, the other three files next to it). Any way you'd normally
move files works: zip and copy over RDP, a shared/network drive, `scp`, etc.

Then, in a PowerShell prompt **on the server**, `cd` into that folder and run:

```powershell
npm ci --omit=dev
```

This installs only what's needed to *run* the app (no build tooling) into `node_modules`
next to `build\`. Confirmed working with a from-scratch install of just those three copied
files — no other project files needed on the server.

To sanity-check the build works at all before wiring up IIS:

```powershell
$env:PORT = "3000"
$env:ORIGIN = "http://localhost:3000"
node build
```

Open `http://localhost:3000/login` in a browser on the server — you should see the login
page. `Ctrl+C` to stop it; IIS will run it for real next.

## 2. Create the IIS site

> **Important: this must be a *Site*, not an Application/sub-folder under an existing
> site.** SvelteKit assumes it owns the root path (`/`). Hosting it at a sub-path like
> `paskomnas.cloud/demo` would break every internal link, image, and the login cookie
> unless the app is rebuilt with a configured base path. A subdomain avoids all of that.

1. **DNS**: point the subdomain at this server, same as the existing ones
   (`fin.`, `im.`, `mas.`, …) — an A record to the server's IP, or a CNAME.
2. IIS Manager → right-click **Sites** → **Add Website** (not "Add Application").
3. Site name: `demo-erp` (or whatever). **Physical path**: the folder from step 1 —
   the one that now has `build\`, `node_modules\`, and the two `.json` files.
4. **Binding**: Type `http`, port `80`, **Host name**: `demo-erp.paskomnas.cloud`
   (the subdomain you set up in step 1). Add a `443` binding with a certificate later
   if you want HTTPS.
5. On the new site's **Application Pool**, set **.NET CLR Version** to **No Managed
   Code** (Application Pools → select the pool → Basic Settings) — this isn't a .NET app.

Create `web.config` in that same folder (next to `build\`):

```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    <handlers>
      <add name="httpplatformhandler" path="*" verb="*" modules="httpPlatformHandler" resourceType="Unspecified" />
    </handlers>
    <httpPlatform processPath="C:\Program Files\nodejs\node.exe"
                  arguments="server.mjs"
                  startupTimeLimit="30"
                  startupRetryCount="3"
                  stdoutLogEnabled="true"
                  stdoutLogFile=".\logs\stdout">
      <environmentVariables>
        <environmentVariable name="HOST" value="127.0.0.1" />
        <environmentVariable name="ORIGIN" value="http://demo-erp.paskomnas.cloud" />
        <environmentVariable name="NODE_ENV" value="production" />
        <!-- Database — see step 3. Without these the site starts but every page
             that reads data fails. -->
        <environmentVariable name="DB_SERVER" value="…" />
        <environmentVariable name="DB_PORT" value="1433" />
        <environmentVariable name="DB_DATABASE" value="…" />
        <environmentVariable name="DB_USER" value="…" />
        <environmentVariable name="DB_PASSWORD" value="…" />
        <environmentVariable name="DB_ENCRYPT" value="false" />
        <environmentVariable name="DB_TRUST_CERT" value="true" />
        <environmentVariable name="DB_POOL_MAX" value="10" />
        <environmentVariable name="BODY_SIZE_LIMIT" value="12M" />
        <environmentVariable name="DOC_FILES_DIR" value="D:\KELANA\DocFiles" />
        <environmentVariable name="MOBILE_FILES_DIR" value="X:\Kelana_Doc" />
      </environmentVariables>
    </httpPlatform>
  </system.webServer>
</configuration>
```

Notes on that file:

- `arguments` points at `server.mjs`, not straight at `build\index.js`, and there is no
  `PORT` line. HttpPlatformHandler picks a free port per process; the usual recipe passes it
  as `PORT=%HTTP_PLATFORM_PORT%`, but on PNU-SERVER that substitution never reaches Node —
  it falls back to port 3000 while IIS waits on the port it chose, and every request ends in
  502.3. The handler *does* set `HTTP_PLATFORM_PORT` directly in the process, so
  `server.mjs` copies that into `PORT` before loading the app. Its first log line prints
  both values — the quickest check that this part works.
- `ORIGIN` must match the URL people will actually type/click, **exactly** — same
  protocol and hostname as the IIS binding, no trailing slash. SvelteKit uses this to
  validate form submissions (login, create/edit/delete actions); get it wrong and every
  form in the app fails with a 403. Switch it to `https://…` the day you add a
  certificate.
- `BODY_SIZE_LIMIT`: adapter-node refuses a request body over 512 KB unless told otherwise,
  and the attachment upload of Sales › Aktivitas Harian allows files up to 10 MB — so set
  it a little above that (`12M`). Without it a larger photo fails with "File mungkin terlalu besar".
- `DOC_FILES_DIR`: where uploaded files are kept (Aktivitas Harian berkas, under
  `AktivitasHarian\<LineID>.<ext>`). Default `DocFiles` next to the app; point it at a folder
  outside the deploy folder so a redeploy does not wipe it, give the IIS app pool identity write
  access, and include it in the backup.
- `MOBILE_FILES_DIR`: the `Kelana_Doc` folder the mobile app writes to (Sales › Customer ›
  Berkas - Call). tAbsen3 stores absolute paths of the mobile server (`X:\Kelana_Doc\...`,
  sometimes `E:\Kelana_Doc\...`); the app keeps the part after `Kelana_Doc\` and reads it from
  this folder. A mapped drive letter is not visible to the IIS app pool, so use a local path or a
  UNC share (`\\SERVER\Kelana_Doc`) the app pool identity can read. Read only — nothing is written there.
- Files and photos sent in chat are written to `X:\Kelana_Doc\Chat\<login user id>\<MMM-yyyy>\<file name>`
  (e.g. `X:\Kelana_Doc\Chat\dio\Des-2026\laporan.pdf`) with no setting needed, so the app pool identity
  needs **write** access to `X:\Kelana_Doc\Chat` — the rest of Kelana_Doc is only read. `CHAT_FILES_DIR`
  (or `MOBILE_FILES_DIR` + `\Chat`) overrides the folder; without X:\Kelana_Doc, `<DOC_FILES_DIR>\Chat`.
- Create a `logs\` folder next to `web.config` (empty is fine) — that's where
  `stdoutLogFile` writes to, useful for troubleshooting startup failures. IIS creates the
  actual log files, just make sure the folder exists.

Save the file — no restart needed, IIS picks it up and starts the Node process on the
first request that comes in.

**Known gap — visitor IP is probably wrong right now.** The login history feature
(Profile page) and the "signed out elsewhere" notice both record/show the IP a login came
from, via SvelteKit's `getClientAddress()`. HttpPlatformHandler proxies every request to
`node.exe` over loopback with no `X-Forwarded-For` header added on the way, so unless this
is fixed, every login will log as `127.0.0.1` regardless of who actually visited. **Verify
this before relying on it**: check the `IPAddress` column in `dbo.App_LoginHistory` after a
real visit — if it reads `127.0.0.1` for someone who isn't on the server itself, add
`ADDRESS_HEADER` / `XFF_DEPTH` env vars to `web.config` and put a reverse-proxy layer that
actually sets `X-Forwarded-For` in front (IIS's Application Request Routing / URL Rewrite,
not HttpPlatformHandler alone, which doesn't add it). Until that's confirmed working, treat
the IP shown anywhere in the app as unreliable — the device/browser text next to it still
comes straight from the visitor's own request, so that part is accurate regardless.

## 3. Database

### Where the credentials live

The connection is read from environment variables **at runtime, on the server** — see the
comment at the top of `src/lib/server/db.ts` for why. The build is produced on a dev
machine, so anything baked in at build time would carry that machine's credentials to
production. In practice that means:

- On the server: `DB_SERVER`, `DB_PORT`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`,
  `DB_ENCRYPT`, `DB_TRUST_CERT`, `DB_POOL_MAX` as `<environmentVariable>` entries in
  `web.config`, alongside `PORT`/`HOST`/`ORIGIN` from step 2. See `.env.example` for what
  each one means.
- In this repo: the same names in `.env`, which is gitignored and points at the **demo**
  database. It is not used by, and must never be copied to, the server.

There is deliberately no copy of the live credentials in the repo, so the commands below
have to be given them explicitly.

### Creating and updating the tables

The app owns nine `App_*` tables (users, sessions, menu catalog, login history, chat).
`scripts/schema-app-tables.sql` is the single source for them, applied with:

```powershell
$env:DB_SERVER="…"; $env:DB_PORT="1433"; $env:DB_DATABASE="…"; $env:DB_USER="…"; $env:DB_PASSWORD="…"; npm run db:schema
```

Run it from any machine that can reach that database — your dev machine is fine, it does
not have to be the server. Setting the variables inline like that keeps them to the one
command instead of writing live credentials into a file.

The script is **additive and idempotent**: every statement in it is a guarded
`CREATE TABLE` / `ALTER TABLE … ADD` / `CREATE INDEX` that checks first, so re-running it
changes nothing that already exists and it holds no `DROP`, `DELETE`, `TRUNCATE`, `UPDATE`
or `INSERT` at all. It only ever touches `App_*` tables — the legacy tables the old ASP.NET
app writes to (`mCustomer`, `sd_SO1`, …) are never referenced.

> **Run it before deploying code that needs it.** A build expecting a column that isn't
> there yet fails at runtime, whereas a column added ahead of the build that uses it just
> sits unused. Schema first, then the files.

### First time only

A brand-new database also needs the menu catalog and one administrator, otherwise nobody
can log in to create the rest. Set the `DB_*` variables once in the shell, then run both:

```powershell
$env:DB_SERVER="…"; $env:DB_PORT="1433"; $env:DB_DATABASE="…"; $env:DB_USER="…"; $env:DB_PASSWORD="…"
npm run db:seed-menu
$env:ADMIN_USER="admin"; $env:ADMIN_PASSWORD="…"; npm run db:seed-admin
```

`db:seed-admin` grants every active Sub Modul, so run it *after* `db:seed-menu` — on an
empty catalog there is nothing to grant and the sidebar comes up empty.

> Every `db:*` script falls back to `.env` for anything you don't set, and `.env` points at
> the demo database. Run them in a shell where the `DB_*` variables above are set, or you
> will quietly seed demo instead of live.

`npm run db:check` prints a connection/table summary and is the quickest way to confirm any
of this landed.

## 4. Verify end-to-end

Open `http://demo-erp.paskomnas.cloud/login` in a browser. Log in with one of the demo
accounts from the dropdown on that page and click through a few pages (Dashboard, Master
Data → Produk, etc.) to confirm navigation, the data grids, and form dialogs all work
normally through IIS.

To confirm the auto-restart actually works: find `node.exe` in Task Manager (or
`Get-Process node`) and kill it. The next request to the site should transparently start
it back up — HttpPlatformHandler treats that request as the trigger to relaunch, same as
if it had crashed on its own.

## Automatic deploy (GitHub Actions)

Once the site exists (steps 0–3, done once by hand), updates deploy themselves: every push to
`main` — in practice every merged PR — runs `.github/workflows/deploy-iis.yml` on a GitHub
Actions **self-hosted runner** installed on the web server. The runner connects *out* to
GitHub and waits for work, so no port has to be opened on the server. On a private repository
self-hosted runs use none of the Actions minutes.

Each run, in the runner's own checkout on the server:

1. `npm ci` (`scripts/ci-install.ps1` — skipped when `package-lock.json` hasn't changed,
   since the checkout keeps `node_modules` between runs), `npm run check`, `npm run build`.
   A type error or a failed build stops here, before the site is touched.
2. `scripts/deploy-iis.ps1`:
   - applies `scripts/schema-app-tables.sql` to the database **the site itself uses** — the
     `DB_*` values are read from the site's `web.config`, so no credentials are stored in
     GitHub (schema first, then files, as below);
   - when `package-lock.json` changed, runs `npm ci --omit=dev` in a staging folder while the
     old version keeps serving; otherwise the site's `node_modules` is left as it is;
   - stops the app pool, mirrors `build\` (and `node_modules\` when it was reinstalled) and
     copies `server.mjs` + the package files into the site folder, starts the pool again —
     only this copy is downtime. `web.config`, `logs\` and anything else in the folder are
     left alone;
   - requests `/login` until it answers 200, so a site that fails to start turns the run red
     instead of passing silently.

Both installs remember which `package-lock.json` they were made from in
`node_modules\.pnu-lock-hash` (in the runner's checkout and in the site folder). Delete that
file to force a fresh install on the next run — e.g. if a package was changed by hand.

`npm run db:seed-menu` is deliberately **not** part of it: it also resets the order, names
and status of existing menus to the catalog's, which would undo changes made in Admin. Run it
by hand (step 3) when a release adds a page — without its menu row the page is refused to
everyone.

### Installing the runner (once)

Needs an account with **admin** rights on the repository (the `powergencloud` owner account;
write access is not enough to see the Runners page) and an **administrator** PowerShell on
the server.

1. GitHub → the repository → **Settings → Actions → Runners → New self-hosted runner** →
   **Windows**, **x64**. Keep the page open; it shows the download commands and a
   registration token valid for one hour.
2. On the server, run the page's **Download** commands in a folder of its own,
   `C:\actions-runner-kelana` — not inside the site folder, not under a user profile, and
   **not** the folder of any other site's runner on the same server. Each runner keeps its own
   folder and its own Windows service; running `config.cmd` in another runner's folder would
   reconfigure that one instead.
3. Instead of the page's plain `config.cmd` line, configure it as a Windows service with the
   `kelana-iis` label the workflow asks for (a label of its own, so another site's runner never
   picks up this deploy):

   ```powershell
   .\config.cmd --url https://github.com/JOSHUA071193/Kelana_Svelte --token <TOKEN> `
     --name kelana-svelte --labels kelana-iis --runasservice --windowslogonaccount "NT AUTHORITY\SYSTEM"
   ```

   The service runs as SYSTEM because stopping and starting an app pool needs
   administrator rights. Node.js must be installed for all users (the default installer
   does), so it is on SYSTEM's `PATH` too.
4. Back on the Runners page the runner shows **Idle**. Run the first deploy by hand to watch
   it: **Actions → Deploy ke IIS → Run workflow** (branch `main`).

Before the first run, set the repository variables `IIS_SITE_PATH` (the Kelana site folder)
and `IIS_APP_POOL` (its app pool — the pool name, not the site name, is what the script stops
and starts) under Settings → Secrets and variables → Actions → Variables. The workflow has no
defaults: this repo started from Svelte-PNU, and a missing variable stops the run before it
touches anything rather than deploying onto the PNU site.

**Who can deploy:** anything that reaches `main` runs on the server as SYSTEM, so treat
push/merge rights on `main` as deploy rights. Pull requests themselves never trigger it.

**Rolling back:** revert the bad PR on GitHub (the PR page → **Revert**) and merge the
revert; that push deploys the previous code. Note the schema step never removes anything, so
a column a reverted release added simply stays.

**When a run fails:** the Actions tab shows which step. Failures in Install / Type check /
Build leave the site exactly as it was. If Deploy fails after stopping the pool, the script
still starts it again; the check at the end then tells you whether the old or new version is
up — look at `logs\stdout*.log` in the site folder. The final check does not call the public
`ORIGIN` URL — PNU-SERVER can't reach its own public address — but `127.0.0.1` on ORIGIN's
port with ORIGIN's host name in the `Host` header (what the IIS binding matches), over TLS 1.2
and without checking the certificate, since it names the public host.

## Updating the app later (by hand)

With the runner installed this happens on its own; these are the same steps for when it
can't run.

If the release touched `scripts/schema-app-tables.sql`, apply the schema to the live
database **first** (step 3 — additive, safe to re-run even when nothing changed):

```powershell
$env:DB_SERVER="…"; $env:DB_PORT="1433"; $env:DB_DATABASE="…"; $env:DB_USER="…"; $env:DB_PASSWORD="…"; npm run db:schema
```

Then, on your dev machine:

```bash
npm run build
```

Copy the new `build/` folder over the old one on the server (and `server.mjs`,
`package.json` + `package-lock.json` too, in case they changed), then on the server, in the site
folder:

```powershell
npm ci --omit=dev
```

No explicit restart command needed — touch `web.config` (even just save it again
unchanged) to make IIS recycle the Node process and pick up the new build immediately,
otherwise it'll pick it up next time the process naturally recycles.

## Troubleshooting

- **502 / "cannot be displayed"** from IIS, or the site just hangs: check
  `logs\stdout*.log` in the site folder for the actual Node startup error.
- **Pages load but anything touching data errors out, or the log says "Invalid column
  name" / "Invalid object name"**: the live database is a release behind the build. Apply
  the schema (step 3) — the build expects a column or table that isn't there yet.
- **Forms fail (login, add/edit/delete) with a 403**: `ORIGIN` in `web.config` doesn't
  match the URL in the browser's address bar. Fix it there and re-save the file.
- **Login "succeeds" but immediately bounces back to `/login?redirectTo=…`**: the session
  cookie isn't being stored. Check the failing request's headers in DevTools → Network —
  if there's no `Cookie` header at all, the browser rejected it. The usual cause is a
  cookie marked `Secure` being sent over plain HTTP; `setSessionCookie()` in
  `src/lib/server/auth.ts` ties that flag to the request protocol, so make sure `ORIGIN`
  uses the same scheme (`http://` vs `https://`) the site is actually served over.
- **Pages load but CSS/images are missing, or links 404**: the app is being served from
  a sub-path instead of its own site root (see the warning in step 2) — it must be its
  own IIS *Site* with a hostname binding, not an Application under another site.
- **Static assets (icons, background image) 404**: make sure the whole `build\` folder
  from the latest local build was copied over (not a partial/old copy) — it's completely
  self-contained, including client assets.
- **"HTTP Error 500.19" or the handler doesn't seem to run at all**: confirm
  HttpPlatformHandler is actually installed (IIS Manager → Modules, look for
  `httpPlatformHandler`) and that the app pool's Managed Code is set to "No Managed Code".
- **502.3 Bad Gateway, error code `0x800705b4`, and the log says `Listening on …:3000`**:
  Node is running, just not on the port IIS assigned (`0x800705b4` is a timeout — IIS gave up
  waiting). `web.config` is still starting `build\index.js` directly; point `arguments` at
  `server.mjs` (step 2). The log should then show a port other than 3000.
- **Node process starts but requests time out**: double check `arguments="server.mjs"` is a
  valid relative path from the site's physical path, with `build\` right next to it.
- **`Cannot find package 'mssql'` (or any other package) in the log**: `npm ci --omit=dev`
  was not run in the site folder. `build\` does not bundle dependencies; they are loaded from
  `node_modules\`.
