# Sitecore API Console

A local web app for working with Sitecore XP APIs across multiple environments: sign in once per environment, then estimate, purge and export xDB data from friendly forms with live progress, confirmations and request previews.

Built with Next.js (App Router), TypeScript and Tailwind CSS. Licensed under [MIT](LICENSE).

- [Requirements](#requirements)
- [Install and run](#install-and-run)
- [Configuration](#configuration)
- [Environments and signing in](#environments-and-signing-in)
- [xConnect Data Tools](#xconnect-data-tools)
- [Run in slices](#run-in-slices)
- [Tasks page](#tasks-page)
- [Optional: xDB Contacts (feature flag)](#optional-xdb-contacts-feature-flag)
- [Security notes](#security-notes)
- [Adding APIs](#adding-apis)

## Requirements

- **Node.js 20 LTS or later** and npm.
- A **Sitecore XP** instance with the **xConnect Data Tools Web API** (Sitecore 10.2 or later; data export requires a version that includes the Data Export Tool).
- A Sitecore user that is an **administrator** or a member of **`sitecore\Sitecore XConnect Data Admin`**.
- Network access from your machine to the CM instance and its Identity Server.

## Install and run

1. **Get the code**

   ```bash
   git clone <repository-url> sitecore-api-console
   cd sitecore-api-console
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **(Optional) Configure** – copy the example settings and edit them (see [Configuration](#configuration)):

   ```bash
   cp .env.example .env.local        # PowerShell: Copy-Item .env.example .env.local
   ```

4. **Start the app**

   ```bash
   npm run dev
   ```

   Open **http://127.0.0.1:3000**. The server only listens on `127.0.0.1`.

5. **Add an environment** – click **Add an environment** in the sidebar, enter the CM and Identity Server URLs, save, then **Sign in** (see [Environments and signing in](#environments-and-signing-in)).

To run an optimized build instead of the dev server:

```bash
npm run build
npm run start
```

> **Windows:** start the app from a path with the same letter casing as on disk (e.g. `E:\Projects\...`, not `E:\projects\...`). Mismatched casing makes Next.js load modules twice; the app stops at startup with a message showing the correct path.

> **Private npm mirror:** if you install through a private registry (Artifactory, Nexus, …), run `node scripts/normalize-lockfile.mjs` before committing to point `package-lock.json` back at the public registry.

## Configuration

All settings are optional and go in `.env.local` (git-ignored).

| Variable | Default | Purpose |
|---|---|---|
| `SITECORE_APIS_SECRET_KEY` | generated in `data/secret.key` | Base64-encoded 32-byte key used to encrypt stored passwords, secrets and refresh tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. |
| `SITECORE_APIS_DATA_DIR` | `./data` | Folder for saved environments, the encryption key and sliced-run state. |
| `SITECORE_APIS_ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` | Host names allowed to call the app's local API (protects against DNS rebinding). |
| `NEXT_PUBLIC_PURGE_MIN_DAYS` | `180` | Minimum cutoff (days) the purge forms accept. Set it to match your Processing Engine's purge minimum (see [Concepts](#concepts-used-across-tools)). |
| `NEXT_PUBLIC_FEATURE_XDB_CONTACTS` | `false` | Enables the optional [xDB Contacts](#optional-xdb-contacts-feature-flag) tools. |
| `NEXT_PUBLIC_XDB_CONTACTS_API_PATH` | `/sitecore/api/xdbtools/contacts` | CM route of the xDB Contact Tools module. |

`NEXT_PUBLIC_*` values are applied at build time: restart `npm run dev` (or rebuild) after changing them.

## Environments and signing in

An **environment** is one Sitecore instance (e.g. Local, QA, Production). The active environment is chosen in the sidebar switcher, and every request goes to that environment.

### Environment fields

| Field | Purpose |
|---|---|
| **Name** | Label shown in the sidebar and in confirmation dialogs. Destructive operations ask you to type this name to confirm. |
| **Color** | Visual cue for the environment (e.g. red for production). |
| **Content Management (CM) URL** | Base URL of the CM instance, e.g. `https://xp.cm.local`. All API requests are sent here. |
| **Identity Server URL** | Sitecore Identity Server (the "authority" used by `dotnet sitecore login`), e.g. `https://xp.identityserver.local`. Tokens are requested from it. |
| **Sign-in method** | How the token is obtained – see below. |
| **Client ID** | OAuth client registered on the Identity Server. Defaults to `Device` for browser sign-in. |
| **Scope** | OAuth scopes to request. Leave blank for browser sign-in to request everything the client allows. |
| **Stay signed in / Save credentials** | Encrypts and stores the refresh token (browser sign-in) or the password/secret (other methods) on this machine so you can reconnect without re-entering them. |
| **Username / Password** | Only for *Username & password*. |
| **Client secret** | Only for clients that require one (*Client credentials*, or a password client with a secret). |
| **Allow untrusted TLS certificates** | Accepts self-signed certificates. Use for local development instances only. |

### Sign-in methods

- **Browser sign-in (default)** – the same OAuth device flow as `dotnet sitecore login`, using Sitecore's built-in `Device` client, so **no Identity Server changes are needed**. Click **Sign in**, open the sign-in page, confirm the code, and the app finishes automatically.
- **Username & password** – OAuth password grant. Requires a client configured on the Identity Server that allows it.
- **Client credentials** – non-interactive OAuth client (e.g. the one configured for CI with the Sitecore CLI).
- **Import from Sitecore CLI** – on the **Environments** page, choose a project's `.sitecore/user.json` (created by `dotnet sitecore login`) to import its endpoints and existing login.

## xConnect Data Tools

These tools call Sitecore's built-in **xConnect Data Tools Web API** (`/sitecore/api/datatools`) and need no CM customization. Every form shows a live **request preview** (method, URL and JSON body) and links to the Sitecore documentation.

### Concepts used across tools

| Concept | Meaning |
|---|---|
| **Cutoff days** | Contacts whose last activity (`LastModified`) is at least this many days ago. |
| **Started days cutoff** | Interactions that started at least this many days ago. |
| **Purge minimum** | Sitecore rejects purges with a cutoff below `MinimumContactCutoffDays` / `MinimumInteractionStartedDaysCutoff` (180 days by default) in `sc.XConnect.DataPurge.Validation.xml` on the Cortex Processing Engine. The app enforces the same minimum on purge forms – set `NEXT_PUBLIC_PURGE_MIN_DAYS` to match if you've changed it on the Processing Engine. |
| **Start / End percentile** | A sampling range from 0 to 1 that selects a subset of the matching data (0–1 = everything, 0–0.1 ≈ 10%). Use narrow ranges to process large data sets in smaller, safer chunks. |
| **Batch size** | Records read from the collection database per cursor read. Smaller batches put less load on SQL and let cancellations take effect sooner. |
| **Default split item count** | How the Processing Engine splits the extraction work into chunks for its workers. Leave at 100 unless advised otherwise. |
| **Expires after (hours)** | How long a finished (completed or failed) task is kept before Sitecore removes it. |
| **Conditions** | Extra filters registered in the Cortex Processing Engine. All selected conditions must pass (AND). Filtering happens in memory after data is read, so it doesn't reduce database reads. |

### Estimate contacts

Counts contacts that match the filters – run this before a purge to see its impact. Can take several minutes on large databases; a progress bar and **Stop waiting** button are shown while it runs.

| Field | Purpose |
|---|---|
| **Cutoff days** | Count only contacts inactive for at least this many days. |
| **Start / End percentile** | Count only within this sampling range. |

Result: the number of matching contacts. Estimates don't accept conditions, so a purge with conditions removes the same or fewer.

### Estimate interactions

Counts interactions that match the filters.

| Field | Purpose |
|---|---|
| **Started days cutoff** | Count only interactions that started at least this many days ago. |
| **Start / End percentile** | Count only within this sampling range. |

### Purge contacts ⚠️

Registers a task that **permanently deletes** matching contacts together with their interactions. You must type the environment name to confirm. Supports [Run in slices](#run-in-slices).

| Field | Purpose |
|---|---|
| **Cutoff days** *(required)* | Delete only contacts inactive for at least this many days (not less than the purge minimum). |
| **Conditions** | Dropdown of conditions. **Anonymous contacts** (`AnonymousCondition`, built in) limits the purge to contacts without a known identifier. Type a custom key and click **Add** for conditions you've registered yourself; they're remembered in your browser. |
| **Start / End percentile** | Purge only this sampling range. |
| **Batch size** | Contacts read per batch (default 100). Lower it (e.g. 25) if you see SQL timeouts. |
| **Default split item count** | Work-splitting for the Processing Engine (default 100). |
| **Expires after (hours)** | How long the finished task is kept (default 24). |

The task appears with a live progress bar and can be canceled. Canceling stops after the current batch; anything already deleted stays deleted.

### Purge interactions ⚠️

Registers a task that **permanently deletes** matching interactions while keeping their contacts. You must type the environment name to confirm. Supports [Run in slices](#run-in-slices).

| Field | Purpose |
|---|---|
| **Started days cutoff** *(required)* | Delete only interactions that started at least this many days ago (not less than the purge minimum). |
| **Conditions** | Custom interaction condition keys registered in the Cortex Processing Engine. |
| **Start / End percentile** | Purge only this sampling range. |
| **Delete if has events** | Event names or GUIDs (up to 20). Only interactions containing at least one of them are purged. |
| **Skip if has events** | Event names or GUIDs (up to 20). Interactions containing any of them are kept. |
| **Delete if has channels** | Channel names or GUIDs (up to 20). Only interactions from at least one of them are purged. |
| **Skip if has channels** | Channel names or GUIDs (up to 20). Interactions from any of them are kept. |
| **Batch size**, **Default split item count**, **Expires after (hours)** | As for Purge contacts. |

### Export contacts / Export interactions

Registers a task that exports contacts or interactions (with all facets) to storage configured for Sitecore's Data Export Tool.

| Field | Purpose |
|---|---|
| **Storage profile** *(required)* | Name of a storage profile configured in `sc.XConnect.DataTools.Workers.xml` on the processing roles (network folder, Azure Blob or Azure File storage). Remembered after a successful export. |
| **Cutoff days** / **Started days cutoff** | Optional age filter, as for the purge tools (no minimum applies). |
| **Start / End percentile** | Export only this sampling range. |
| **Batch size**, **Default split item count**, **Expires after (hours)** | As for the purge tools. |

Use **Edit JSON** to send the raw request body if your installation needs extra parameters.

### Task progress

Shows the status of any registered task.

| Field | Purpose |
|---|---|
| **Task ID** | The GUID returned when the task was registered. |

Statuses: Pending, Processing, Completed, Failed, Expired, Canceled. Click **Track this task live** to add it to the [Tasks page](#tasks-page).

### Cancel task

Requests cancellation of a running task (with confirmation).

| Field | Purpose |
|---|---|
| **Task ID** | The task to cancel. |

Cancellation isn't immediate: the in-progress batch finishes first, and processed items are not rolled back.

## Run in slices

Available on **Purge contacts** and **Purge interactions**. Instead of one large task, the app registers a series of small tasks over consecutive percentile ranges, one after another. This avoids long-running cursors that expire ("A cursor with the specified unique identifier does not exist") and spreads SQL load. Runs are managed by the app's server, so you can close the browser; progress is saved and resumes after a restart.

Tick **Run in slices** under the form. The start/end percentile fields are then set by the slices.

| Setting | Default | Purpose |
|---|---|---|
| **Number of slices** | 20 | How many tasks the range is divided into (e.g. 20 → 0–0.05, 0.05–0.1, …). |
| **Range start / Range end** | 0 / 1 | The overall percentile range to cover. Use part of it to spread work over several days. |
| **Pause between slices (s)** | 60 | Wait time before the next slice starts, giving SQL time to recover. |
| **Retries per slice** | 2 | How many times a failed slice is registered again. |
| **Halve batch size on each retry** | On | Retries use a smaller batch (e.g. 50 → 25 → 12) to reduce load. |
| **On repeated failure** | Stop the run | Either stop the run, or skip the slice and continue. |

Controls on the run card: **Pause** (current slice finishes, no new slice starts), **Resume**, **Retry failed slice**, **Cancel** (also cancels the current Sitecore task) and **Remove** for finished runs. Only one sliced run can be active per environment.

## Tasks page

Lists sliced runs and individually tracked tasks with live progress bars, status, items processed and timestamps. Tasks registered from purge and export forms are tracked automatically. Use the filter to show active or finished items, and **Clear finished** to tidy up.

## Optional: xDB Contacts (feature flag)

The **xDB Contacts** tools inspect and delete **a single contact by ID**. Sitecore has no built-in Web API for this, so these tools **require a custom CM module** that exposes the xConnect Client API over HTTP:

> **Requirement:** install the xDB Contact Tools CM module on your Content Management instance. *Module and installation guide: link coming soon.*

The tools are **off by default**. If you don't install the module, leave the flag off: the category is not registered at all, so it's hidden from the sidebar and dashboard and the server rejects its operations. Everything else works normally.

To enable it, add to `.env.local` and restart the app:

```bash
NEXT_PUBLIC_FEATURE_XDB_CONTACTS=true
# Only if your module uses a different route than the default /sitecore/api/xdbtools/contacts:
NEXT_PUBLIC_XDB_CONTACTS_API_PATH=/your/route/contacts
```

The module must:

- Expose `GET {path}/{contactId}?limit=&before=` returning the contact in the JSON format described by the TypeScript types in `src/lib/api-registry/categories/xdb-contact-tools.ts`, and `DELETE {path}/{contactId}` calling xConnect `DeleteContact`.
- Accept Sitecore Identity bearer tokens on that route.
- Allow only administrators or members of `sitecore\Sitecore XConnect Data Admin`.

### View contact

Shows one contact with its profile, identifiers, interactions and events.

| Field | Purpose |
|---|---|
| **Contact ID** *(required)* | The xDB contact GUID. You can also open the page with `?contactId=<guid>`. |
| **Max interactions** | Maximum number of interactions to load, newest first (default 200, maximum 1000). Contacts with thousands of visits (often bots) are slow to load in full. |
| **Interactions before** | Optional ISO date/time (e.g. `2025-01-31T00:00:00Z`). Loads only interactions that started earlier – used for paging. |

The viewer shows:

- **Header** – name (or *Anonymous visitor*), preferred email and phone, contact ID, Known/Anonymous and merge badges, created/modified dates, and totals.
- **Merge information** – whether the contact was merged into another contact (with a link to it), and how many contacts were merged into this one.
- **Identifiers** – source, identifier and Known/Anonymous type.
- **Profile** – name, job title, emails, phone numbers, gender, birthdate and language, plus the raw facet JSON.
- **Interactions** – start time, duration, channel, site, location, user agent, event count and engagement value. Click a row to see its events (page views, goals, outcomes …). Filter by user agent, site, channel or URL, and use **Load older interactions** when more exist.
- **Delete contact** button (see below).

### Delete contact ⚠️

Permanently deletes a contact with all its interactions, facets and identifiers via xConnect `DeleteContact`. You must type the environment name to confirm.

| Field | Purpose |
|---|---|
| **Contact ID** *(required)* | The contact to delete. |

Be aware that deleting the **root of a merge tree also deletes every contact merged into it**, a contact with an active web session is partly recreated when the session ends, device profiles are not removed, and the xDB reporting database keeps the data until it's rebuilt.

## Security notes

- The browser never calls Sitecore directly. The app's server obtains OAuth tokens and forwards requests, so tokens and secrets stay off the client.
- Saved passwords, client secrets and refresh tokens are encrypted with AES-256-GCM in `data/` and never sent to the browser.
- The server binds to `127.0.0.1`; middleware rejects unexpected `Host` headers and cross-origin writes.
- Destructive operations require typing the environment name. Use distinct environment names and colors for production.

## Adding APIs

All tools are declared in `src/lib/api-registry`. To add a category:

1. Create `src/lib/api-registry/categories/<name>.ts` exporting an `ApiCategory` with sections, operations and field definitions.
2. Add it to the `categories` array in `src/lib/api-registry/index.ts` (optionally behind a flag in `src/lib/config.ts`).
3. If it uses a new icon, map it in `src/components/icon.tsx`.

The sidebar, category pages, forms, validation, request previews, confirmations and server execution are generated from these definitions. Operations that return a task ID are tracked live when the category defines a `taskMonitor`, and operations with a `slicing` setting get **Run in slices** automatically.

## License

[MIT](LICENSE)
