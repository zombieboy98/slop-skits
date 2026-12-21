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

The feed at / saves reactions, comments and watch events through /api/feed. The media endpoint resolves published object keys against R2_PUBLIC_URL on each request. Redeploy after changing Vercel settings. The public office at /studio/ polls a sanitized activity snapshot. Message PM unlocks the private inbox, company direction and batch controls. It indicates a lost connection after 90 seconds without a heartbeat. Messages persist in Supabase until the laptop worker picks them up. Audio imports, screening, and worker diagnostics stay local. Use Lock to revoke the one-hour hosted session.

For the original database transfer, stop the old services when idle. Run `node server/import-studio.ts` before installing the schema to rehearse and roll back. Apply the migration, then run `node server/import-studio.ts --apply` once before starting HQ. This reads .data/hq.sqlite without modifying it, rejects populated targets and commits the import as a single transaction. Keep a private backup. Fresh installations without legacy records only need the schema migration.

## Visiting the Studio

Use Studio in the feed and Home in HQ to switch between the two local servers. Visitors see live desk states and a limited activity history. Audience impact shows aggregate counts and the most recent five planning decisions. Pip samples the latest twelve published clips plus the four most laughed-at visible clips with comments and at least five exposed viewers. Overlapping clips count once. From the latest 30 comments per clip, Pip receives up to six excerpts for those favorites and two for other clips. Selection favors timestamps, quoted lines, reactions and explanations in Filipino or English, including criticism. Excerpt counts refer to comments, not independent viewers. Only predefined signal and experiment labels appear publicly. The session API, public Studio stream and private founder routes run on HQ. Run both services for navigation.

Message PM opens a password prompt. Set a unique FOUNDER_PASSWORD in the server environment or the ignored root .env file. Missing configuration disables login. Use Lock when finished. One-hour server sessions end on restart. Use HTTPS for any hosted deployment and keep the local development servers on loopback. Frontend builds disable automatic environment loading and run a private configuration scan.

Pip offers suggested answers or a custom response, then returns a summary with owners and priorities. Pip queues accepted work automatically, can defer suggestions and may ask questions. The offline guided fallback still has a manual queue button. The independent production controls are inside Company direction & production.

## Company direction and automatic publishing

Open Message PM → Company direction. Save a direction to create a timestamped revision. Restore copies an older version forward and retains later history. Pip uses the latest revision in discussions and at the start of each new production batch. A batch keeps its own version through interruptions. Saving or restoring alone never starts a job.

Choose 1–20 scripts. One-time batches begin immediately. Daily production starts at 9 PM Asia/Manila. A missed batch starts once when HQ returns. Pip studies video performance before Reel writes. Pip can assign improvements to Byte. Every completed script goes directly to publication. Viewers judge the results. Pause and resume survive restarts. Pause before replacing an unfinished batch. Already published videos stay on the feed.

Pip plans with recent audience metrics and short feedback excerpts. Reel writes scripts in one call. Reel renders every script, checks the expected 18 frames per second and the audio stream, uploads to public R2 and verifies byte-range playback before adding a feed entry. A batch uses two model calls. Pip reads the shared video playbook (Reel’s versioned employee rules) during planning and updates it when repeated audience signals justify a change. Weak signals inform experiments in the brief. Both batch and individual Reel jobs use the version pinned at job start. Failures retry with backoff and reuse the stored object key. No call is needed to check for work. Only use viewer feedback suitable for sharing with the configured model.

Keep the laptop awake and run one HQ server with workers enabled via `corepack pnpm dev`. The public site needs no local feed server or inbound access to the laptop. If HQ stops, hosted playback and feedback continue while agent work waits for HQ to return. Restarting it reloads direction history, task records, run counts, publication records and the last production checkpoint from Supabase. Keep local working files private. R2 holds published media. Configure database backups and an OS startup service separately.

### Comedy research

For optional external research, set `YOUTUBE_API_KEY` in the worker's root `.env` to a key restricted to YouTube Data API v3. Each batch planning attempt uses one search for short “Pinoy comedy skit” videos from the last 30 days available in the Philippines, ordered by views, and up to four relevance-ranked comment requests. This consumes API quota. Only the fixed search and public video IDs go to YouTube. The configured planning model receives source titles, links and up to five short excerpts per video. Use this option only if sharing that material is appropriate. Missing keys, inaccessible threads and timeouts leave local planning available.

Pip's private brief asks which moment commenters mention, what may explain it, and how to test an original version with a measurable outcome. Search rank and selected comments cannot establish causality. External comments do not count as feed reactions or justify changes to the standing playbook.

### Local voices and audio research

On the Apple Silicon HQ worker, run `bash server/workers/setup-voice.sh` once to install Python, MLX, VoxCPM2 and Whisper in the ignored `.data/voice` directory. Initial setup downloads several GB. Keep the worker awake. Speech synthesis and transcription run offline on the worker. Script planning still uses the configured model, verified recordings go to the private Supabase audio library and finished videos publish to R2. Check local Studio readiness before assigning Reel.

Reel writes the joke first for both individual and scheduled jobs. It chooses two synthetic voices, a fixed scene or a named location, looks, delivery, pauses and an optional sound effect. Echo records lines, trims silence, levels the takes and checks timing, pitch variation and transcription. A rejected line gets one retake. Failed dialogue never falls back to old audio. These automated checks cannot judge acting quality. The reveal follows the final original line. Short, cleared reactions can follow it. Set `ECHO_MEME_IDS` to eligible comma-separated Audio library IDs after verifying reuse permission. Default is empty. Imported audio and legacy checkpoints remain intact.

Assign Echo “Research reactions to…” for an evidence memo or “Record…” for up to four new voice-library takes. Echo can use local comments, existing catalog information and optional YouTube research. External research links are leads only. No remote speech endpoint is used. Other specialists remain advisory. Pip can update versioned playbooks. Jobs pin instructions at start.

The Filipino preset uses the [QnVoice synthetic reference](https://huggingface.co/CholoAsis/qnvoice-filipino-voxcpm2-gguf). Asis, O. P. (2026). [Offline Filipino Speech on iOS with Quantized VoxCPM2](https://doi.org/10.5281/zenodo.24022272) [Preprint]. Zenodo. The other presets are locally designed with [VoxCPM2](https://huggingface.co/mlx-community/VoxCPM2-4bit).

## Public feed

Run `corepack pnpm dev:feed` for http://127.0.0.1:4792. Both local servers share Supabase Postgres. The public API permits visible clips and viewer events. HQ alone serves screening reports and review actions. Browser tests generate temporary media. Published videos are served from R2. Run `node tests/feed.mjs` with Chrome installed for isolated feed and founder tests.

In HQ, open Screening room to review completed Reel MP4s. New Reel assignments and scheduled batches publish automatically after playback verification. Older private drafts remain available for manual review. Edit title, category, niche, private tags, founder vote and notes. Only publish clips with playable media. Older local drafts need a registered R2 key for hosted playback. While visible, the feed refreshes every 30 seconds and the hosted Studio every eight seconds. Both refresh on return. The current skit stays in place while upcoming skits are re-ranked. Select a ranking tab to start from the top. Discuss with Pip prepares an editable message without sending it.

Hot ranks by laughs per unique viewer or reactor after five distinct browser IDs. Flat and unclear reactions inform Pip separately. Historical Hot and Not votes remain in the database. Trending ranks unique browser guests with at least one 2-second viewing in the past 24 hours. Fresh uses publication time, also the tie breaker. Guests can change or undo a vote. Founder reviews are excluded. Browser IDs are pseudonymous, resettable and unverified. Use only for local testing pending production access controls, anti-abuse safeguards, privacy disclosure and retention settings.

The player reports one best-effort summary on swipe, tab switch, page exit or backgrounding. Watch time includes repeat playback. Completion means at least one full loop. Early skips are swipes before two seconds, average skip excludes finished plays, and payoff reach uses the scheduled reveal time. HQ groups filtered results and shows up to 30 recent private messages per clip. Metrics refresh every 10 seconds while the panel is open.

## Production releases

The developer runs `corepack pnpm release` from a clean, committed main checkout. Install the local guard in new clones with `git config --local core.hooksPath .githooks`. Copy `.env.example` to `.env` if missing. Set server-only `DATABASE_URL` to the Supabase shared transaction pooler URI (6543) with a percent-encoded password. The release command uses that same host and login in session mode (5432) with TLS, passing the password via PGPASSWORD to the CLI. No CLI login or separate project ref is needed. Use a role with migration privileges only in the release environment. The optional legacy `.env.release` overrides `.env`. The local servers require DATABASE_URL. Keep credentials outside Git. Add timestamped SQL under supabase/migrations. Review SQL for compatibility with the currently deployed version.

Checks and a Git dry run precede the Supabase preview and migration. If the checked commit contains no migration files, the release records that fact and needs no database connection. Only then does the command push the checked commit to origin/main. Connect Vercel to main for production using the repository root. Verify the deployment and feed after each release. Disable other production push paths at the remote before launch. The local hook does not protect GitHub merges.

If migration succeeds but publication fails, the database remains upgraded. Keep changes additive and remove old fields in a later release. Inspect migration history before retrying a failure.

## Studio work

Message PM starts a discussion. The local server uses an ephemeral read-only Codex turn for each new message or answer. It sends the brief and prior Q&A to the signed-in model. Guided interviews skip PM model calls. Approved worker tasks can still use the model. Start HQ with `HQ_PM=local corepack pnpm dev` to disable model calls entirely. Pip can decide immediately when the intent is clear.

While HQ is running, Byte and Reel independently claim approved work every 1.5 seconds, by priority and then oldest first per desk. No model is called to poll. Each desk runs one assignment at a time. Studio counts worker model calls by Manila date for visibility and imposes no daily run cap. Provider usage limits still apply. HQ_WORKERS=off pauses automatic pickup on startup. Standalone jobs remain in history without automatic retries. Unlock founder history and open Byte’s Failed tab to retry a failed draft, validation, type check or initial checkout check. Confirming Retry queues a new job with the original brief and priority, including automatic release if checks pass. Only the latest attempt with the same title is eligible. Review GitHub manually for failures during integration or deployment.

Byte starts coding only on a clean main checkout matching origin/main. Byte can inspect tracked project files and edit or add text files anywhere in the repository, including its own worker, release scripts, hooks, configuration, migrations and tests. The isolated source snapshot excludes local secrets, dependency directories and Git metadata. The current release runner and hooks govern changes to their own source. Each new code task gets an isolated candidate clone and one commit covering a single feature or fix and its tests. Byte writes a descriptive subject and a Studio-Task trailer. The verified SHA links the task history to GitHub. Its definition of done requires type checking, lint, unit tests, both builds, a browser secret scan, Studio and feed browser tests, the migration gate, a normal push to main, remote SHA verification and a local fast-forward. Keep Chrome installed for the browser checks. The worker stops on errors or divergence. It never force-pushes, stages unrelated work or replays historical patches. If a push succeeded but local synchronization failed, check the remote commit before retrying. Reel submits new individual skits to Pip. Approved scripts use the same verified R2 publication and metadata pipeline as daily batches. Pausing production also pauses individual releases. Earlier private drafts stay private. Analysis and research briefs can produce review memos. For a standalone production release, assign Byte `Deploy main`. It releases clean committed main through the normal gates. If already synced, a new empty release commit triggers a fresh Vercel build. Use `Prepare deployment checklist` for advice only. Both code and release jobs check the pushed SHA’s Vercel status for up to five minutes using authenticated GitHub CLI (`gh`). An unconfirmed deployment leaves the pushed commit intact. Outputs live in .data/outputs and are linked from the workstation history. Keep the server on loopback.

Use `corepack pnpm agent list` to inspect the queue. Project checks run without a model. Reel requests use the script writer and local cast.

```sh
corepack pnpm agent queue Byte "Run project checks"
corepack pnpm agent queue Reel "Make a short Taglish skit about my boss asking for space"
```

Custom assigned titles can invoke Codex. A trusted local command can also report its own activity using `corepack pnpm agent run Byte "Task name" <executable> [args...]`. Do not include secrets in task titles or briefs.

### Video links

Share the app path `/api/media/<id>.mp4`. Local videos play directly. After uploading a video, the publisher stores the raw bucket key, e.g. `videos/reel-42.mp4`. The media route redirects to the current `R2_PUBLIC_URL` on each request without caching the redirect. Point the new domain at the same objects. Local .env changes take effect on the next request unless an exported variable overrides them. A hosting provider may require a restart or redeploy. Direct bucket links already copied outside the app cannot be rewritten. Hiding a clip removes app access but does not revoke a public bucket URL.

### Pip's queue and the founder clock

Pip sees eligible pending IDs, owners, priorities and titles during founder interviews and production planning. Pip can update one assignment or consolidate several for the same owner. The oldest ID and highest priority survive. Previous scope and decisions are retained in Supabase Postgres. Active jobs, batch checkpoints, local checks and explicit render commands are excluded. Separate video requests stay separate unless Pip explicitly links them.

A digital clock hangs on Pip’s back wall for everyone. The server checks the signed-in Codex account's five-hour window once a minute while Studio is open. The dial advances from 9 AM at 0% used through 1 PM at 50% to 5 PM at 100%. Only the time is sent to viewers. A missing reading displays --:--. This display does not gate worker pickup.

Studio tokens count reported input (including cached input once) plus output from completed Codex turns since metering was enabled, grouped by Manila date. The account allowance also reflects activity outside Studio. The two measurements are independent.

### Four-panel comic pilot

When at least two videos are available, the feed puts “Baon reveal” second in each ranking. Open `/#comic-baon` to go directly to it. The pilot is a static feed card, separate from daily production, playback, video completion and ranking. Its neighbors are the first two ranked videos when the feed opens. A shared device or cleared browser storage can affect unique viewer counts.

The private Supabase view `slopskits.comic_pilot_results` reports one row per clip for the first 48 hours from migration. Compare the comic with its video neighbors using the query below. Wait until `review_at` before drawing conclusions. An early skip means swiping away before two seconds. Dwell counts visible time with at least 65% of the card onscreen, excluding background and dialog time. Shares are successful native share requests, not confirmed deliveries. Clipboard copies are separate. The comic stays available after measurement ends.

```sql
SELECT format, review_at, sum(views) AS exposures,
       sum(early_skips) / nullif(sum(views),0) AS early_skip_rate,
       sum(average_dwell_ms * views) / nullif(sum(views),0) AS dwell_ms,
       sum(laughs) / nullif(sum(viewers),0) AS laughs_per_clip_viewer,
       sum(shares) / nullif(sum(views),0) AS shares_per_exposure,
       sum(link_copies) AS copies
FROM slopskits.comic_pilot_results
GROUP BY format, review_at;
```
