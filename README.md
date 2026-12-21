# SlopSkits HQ

Supabase-backed feed and founder office. Use Node 24 and the pinned pnpm through Corepack.

- `corepack pnpm install --frozen-lockfile`
- `corepack pnpm dev` serves http://127.0.0.1:4791 on loopback only.
- `corepack pnpm check:project` checks types, lint, inbox tests and the frontend build.
- With Chrome installed, `node tests/office.mjs` exercises the office and inbox using an isolated in-memory database.

The Three.js office in apps/hq renders on interaction. Select a desk or name to inspect an employee. Message PM stores a founder request in Supabase Postgres. Server-sent events stream the newest 100 requests to open tabs. Click a workstation for its active run, queue, and last 50 outcomes. A running task animates the keyboard until it ends or misses 30 seconds of heartbeats.

The shared contracts live in packages/core. The local servers and Vercel functions use the same private slopskits schema. Use the root .env for server settings. Only isolated tests use SQLite after the one-time import.

## Vercel and Supabase

Import the repository root with the Vite preset. The root vercel.json sets the build command and output directory. Set DATABASE_URL, R2_PUBLIC_URL and FOUNDER_PASSWORD in Vercel production. Keep model access and R2 write keys on the worker machine. Keep previews separate from production data. Run `corepack pnpm build:vercel` and `node tests/vercel.mjs` to check the hosted UI locally.

## Comic production

The public feed shows four-panel strips. Open a strip at `/#comic-baon` or share its link from the card. Reading time excludes background and dialog time. Swiping away before two seconds counts as an early skip. Shares and clipboard copies are counted separately. Use the local Comic library for private feedback, notes, metadata and visibility.

Run `corepack pnpm dev:feed` for the local feed on port 4792. HQ runs on port 4791. The hosted feed only needs Supabase and public image access. Keep one signed-in HQ worker running on an awake Mac with R2 write access and Codex image generation. Never put storage write credentials in the browser.

In Message PM → Company direction, save a direction and choose the batch size. Schedule daily starts at 7 PM Asia/Manila. A missed start runs once on reconnect. Reel generates one strip at a time, using recent titles, panels and audience signals for context. Each run requires one signed-in model session with image generation. Model limits can stall a batch. The worker retrieves only the matching session's square PNG, checks the four captions, encodes WebP, uploads it to R2 and checks the public bytes before publishing. The grid and captions are rendered separately. No human review gate is required.

Pause and resume retain the batch and its next strip ID. A failed upload reuses its staged artwork. After four consecutive failed attempts on a strip the batch pauses. Check the failure in Studio and resume after resolving the cause. A new direction applies to the next batch. Start production without the daily checkbox for a one-off batch, or ask Pip for an individual strip.

## Production releases

The developer runs `corepack pnpm release` from a clean, committed main checkout. Install the local guard in new clones with `git config --local core.hooksPath .githooks`. Copy `.env.example` to `.env` if missing. Set server-only `DATABASE_URL` to the Supabase shared transaction pooler URI (6543) with a percent-encoded password. The release command uses that same host and login in session mode (5432) with TLS, passing the password via PGPASSWORD to the CLI. No CLI login or separate project ref is needed. Use a role with migration privileges only in the release environment. The optional legacy `.env.release` overrides `.env`. The local servers require DATABASE_URL. Keep credentials outside Git. Add timestamped SQL under supabase/migrations. Review SQL for compatibility with the currently deployed version.

Checks and a Git dry run precede the Supabase preview and migration. If the checked commit contains no migration files, the release records that fact and needs no database connection. Only then does the command push the checked commit to origin/main. Connect Vercel to main for production using the repository root. Verify the deployment and feed after each release. Disable other production push paths at the remote before launch. The local hook does not protect GitHub merges.

If migration succeeds but publication fails, the database remains upgraded. Keep changes additive and remove old fields in a later release. Inspect migration history before retrying a failure.

## Studio work

Message PM starts a discussion. The local server uses an ephemeral read-only Codex turn for each new message or answer. It sends the brief and prior Q&A to the signed-in model. Guided interviews skip PM model calls. Approved worker tasks can still use the model. Start HQ with `HQ_PM=local corepack pnpm dev` to disable model calls entirely. Pip can decide immediately when the intent is clear.

While HQ is running, Byte and Reel independently claim approved work every four seconds, by priority and then oldest first per desk. No model is called to poll. Each desk runs one assignment at a time. Studio counts worker model calls by Manila date for visibility and imposes no daily run cap. Provider usage limits still apply. HQ_WORKERS=off pauses automatic pickup on startup. Standalone jobs remain in history without automatic retries. Unlock founder history and open Byte’s Failed tab to retry a failed draft, validation, type check or initial checkout check. Confirming Retry queues a new job with the original brief and priority, including automatic release if checks pass. Only the latest attempt with the same title is eligible. Review GitHub manually for failures during integration or deployment.

Byte starts coding only on a clean main checkout matching origin/main. Byte can inspect tracked project files and edit or add text files anywhere in the repository, including its own worker, release scripts, hooks, configuration, migrations and tests. The isolated source snapshot excludes local secrets, dependency directories and Git metadata. The current release runner and hooks govern changes to their own source. Each new code task gets an isolated candidate clone and one commit covering a single feature or fix and its tests. Byte writes a descriptive subject and a Studio-Task trailer. The verified SHA links the task history to GitHub. Its definition of done requires type checking, lint, unit tests, both builds, a browser secret scan, Studio and feed browser tests, the migration gate, a normal push to main, remote SHA verification and a local fast-forward. Keep Chrome installed for the browser checks. The worker stops on errors or divergence. It never force-pushes, stages unrelated work or replays historical patches. If a push succeeded but local synchronization failed, check the remote commit before retrying. Reel publishes comics after verifying the image upload. For a standalone production release, assign Byte `Deploy main`. It releases clean committed main through the normal gates. If already synced, a new empty release commit triggers a fresh Vercel build. Use `Prepare deployment checklist` for advice only. Both code and release jobs check the pushed SHA’s Vercel status for up to five minutes using authenticated GitHub CLI (`gh`). An unconfirmed deployment leaves the pushed commit intact. Outputs live in .data/outputs and are linked from the workstation history. Keep the server on loopback.

Use `corepack pnpm agent list` to inspect the queue. Project checks run without a model. Reel requests generate a single comic.

```sh
corepack pnpm agent queue Byte "Run project checks"
corepack pnpm agent queue Reel "Draw a Taglish comic about my boss asking for space"
```

Custom assigned titles can invoke Codex. A trusted local command can also report its own activity using `corepack pnpm agent run Byte "Task name" <executable> [args...]`. Do not include secrets in task titles or briefs.

### Pip's queue and the founder clock

Pip sees eligible pending IDs, owners, priorities and titles during founder interviews and production planning. Pip can update one assignment or consolidate several for the same owner. The oldest ID and highest priority survive. Previous scope and decisions are retained in Supabase Postgres. Active jobs, batch checkpoints, local checks and explicit render commands are excluded. Separate video requests stay separate unless Pip explicitly links them.

A digital clock hangs on Pip’s back wall for everyone. The server checks the signed-in Codex account's five-hour window once a minute while Studio is open. The dial advances from 9 AM at 0% used through 1 PM at 50% to 5 PM at 100%. Only the time is sent to viewers. A missing reading displays --:--. This display does not gate worker pickup.

Studio tokens count reported input (including cached input once) plus output from completed Codex turns since metering was enabled, grouped by Manila date. The account allowance also reflects activity outside Studio. The two measurements are independent.
