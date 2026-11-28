# Agent runbook: build the integrations with parallel sub-agents

This is the operating manual for the **orchestrator**: the one Claude Code session Joseph
starts in the repo. It reads this file and runs the whole project: it launches builder
sub-agents, commits their work, opens PRs, runs the verifier, and runs the merger.

Read with: `CLAUDE.md` (rules, always wins) and `docs/integration-plan.md` (what and why).
If this runbook and CLAUDE.md ever disagree, CLAUDE.md wins and you stop and ask Joseph.

---

## Part 1. Roles and the human gate

| Role | Who | Can commit/push? | Can merge? |
|---|---|---|---|
| Orchestrator | The main Claude Code session | Yes, to `feat/*`/`fix/*`/`chore/*` branches only | No |
| Builder (W0-W9) | Sub-agent launched by the orchestrator, one per workstream, each in its own worktree | **No.** Leaves changes uncommitted in its worktree and reports (CLAUDE.md rule 7) | No |
| Verifier | Sub-agent, one per PR | Small fixes only, as uncommitted changes the orchestrator commits | No |
| Merger | Sub-agent | No code. Runs `gh pr merge` only | Yes, only when every gate passes |
| Human | Joseph (or Jerry) | — | Approves by adding the GitHub label `human-approved` |

**The human gate.** GitHub doesn't let you approve a PR opened from your own account, and
the agents push as Joseph. So the approval signal is the label `human-approved`, added by
Joseph or Jerry in the GitHub UI. The merger checks who added it (`gh api` issue events) and
only accepts `sudoBaymax` or Jerry's account. No label, no merge. Agents never add this label.

Before starting, the orchestrator creates the labels once:
`gh label create human-approved --color 0E8A16` and `gh label create verifier-pass --color 1D76DB`
and `gh label create verifier-fail --color B60205`.

---

## Part 2. Preflight (orchestrator, once)

Run each check and stop if any fails. Report results to Joseph in one list.

1. `git status` is clean on `master`, and `git pull` is up to date.
2. The two prep PRs are merged: `fix/netlify-prisma-generate` and `chore/multi-agent-integration-plan`.
3. `.env` points at the **dev** database:
   `grep -c hdafxtfytahgnczifwmt .env` must print `0`. (Never print `.env`.)
4. `gh auth status` works and `gh repo view sudoBaymax/Maggie-GTM` succeeds.
5. `npm ci && npm run lint && npm run typecheck && npm run build` on master.
   Lint is expected to fail until W0 lands; note it and continue.
6. Free disk space for ~10 worktrees with their own `node_modules` (~10 GB). If short, run at most 4 builders at a time.

---

## Part 3. How the orchestrator runs one workstream

Same loop for every workstream. Steps marked **(you)** are the orchestrator itself.

1. **(you)** Create the worktree and branch from the latest master:
   ```bash
   git fetch origin master
   git worktree add ../mg-wN -b feat/wN-<name> origin/master
   cp .env ../mg-wN/.env          # dev values only, checked in preflight; never print it
   (cd ../mg-wN && npm ci)
   ```
2. **(you)** Launch the `builder` sub-agent with the prompt in Part 6 for that workstream,
   telling it the absolute worktree path. Builders for different workstreams can run at the
   same time (Part 5 says which).
3. **Builder** writes code and tests in its worktree, runs the checks, and returns a report
   with: changed paths, check results, anything it needed outside its owned paths.
4. **(you)** Review every line of `git -C ../mg-wN diff`:
   - Every changed path is inside that workstream's "Owns" list. Anything else: discard that
     file (`git -C ../mg-wN checkout -- <path>`) and record the request for a follow-up.
   - Run in the worktree: `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`.
   - DB tests: run `npm run test:db` for **one worktree at a time** (they share the dev DB).
5. **(you)** Commit on the branch with a `type(scope): ...` message, push, open the PR with
   the CLAUDE.md section 13 template. Paste the builder's section 18 report into it.
6. **(you)** When CI finishes, launch the `verifier` sub-agent on that PR (Part 7).
7. **(you)** If the verifier left fixes in its worktree, review and commit them
   (`fix(verify): ...`), push, and run the verifier again. Max 2 rounds, then ask Joseph.
8. **Joseph** reviews and adds `human-approved`.
9. **(you)** Launch the `merger` sub-agent (Part 8). It merges in order and updates other branches.
10. **(you)** After merge: `git worktree remove ../mg-wN` and delete the local branch.

Report to Joseph after each PR is opened and after each merge: PR link, verifier result,
what's waiting on him.

---

## Part 4. Global rules for every builder (include verbatim in every builder prompt)

- Work only inside your worktree path. Edit only your "Owns" paths. Read anything.
- Never commit, push, open PRs, or run `gh`. Leave changes uncommitted and report.
- Never edit `prisma/schema.prisma`, migrations, `package.json`, `package-lock.json`,
  `CLAUDE.md`, `docs/`, `.github/`, or another workstream's paths. If you need a change there,
  write exactly what and why under "Needs outside my scope" in your report and work around it
  with the existing interfaces.
- No new npm dependencies. Use `fetch`, `zod`, `date-fns`, Node built-ins.
- No real network calls in code you run or in tests. Mock `fetch` in tests
  (`vi.stubGlobal("fetch", ...)`) using JSON fixtures in your `tests/fixtures/<provider>/`.
- Before coding against a provider API, read its official docs with WebFetch and write the
  exact endpoints, auth, pagination and rate limits you'll use at the top of your main module
  as a comment block with the doc URL. If the docs are unclear, say so in the report.
- All provider HTTP goes through `src/lib/connectors/http.ts`. All credentials come from
  `src/lib/connectors/credentials.ts`. Never read provider keys from `process.env`.
- All writes to the timeline go through `recordActivities()` in `src/lib/activity/record.ts`.
- Never put secrets in URLs, logs, errors, fixtures or your report. Fixtures use fake values
  like `test_key_123`, `lead@example.com`.
- Summaries stored in `Activity.summary` are at most 280 chars and never contain full email
  or message bodies.
- Every route you add: `requireAuth`/`requireAdmin` (or webhook verification) first, Zod
  validation second, thin handler, logic in `src/lib/`.
- Run before reporting: `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`.
- Report in CLAUDE.md section 18 format plus "Needs outside my scope".

---

## Part 5. Order and parallelism

```
Phase A (alone):        W0 foundation           -> merge
Phase B (parallel):     W6 identity, W1 Instantly sync, W2 Instantly webhooks,
                        W3 HubSpot sync, W5 Aimfox      -> merge W6 first, then the rest
Phase C (parallel):     W4 HubSpot write-back, W7 timeline, W8 metrics, W9 connector UX
                                                        -> merge in any order
```

- Start Phase B only after W0 is merged and every worktree is recreated from the new master.
- W4 starts after W3 is merged (it calls the HubSpot client).
- W7, W8, W9 can start in Phase B if disk allows; they only read `Activity`.
- Default concurrency: 4 builders at once. Joseph can raise it.

---

## Part 6. Workstream specs (the builder prompt is: Part 4 + the section below + the worktree path)

### W0. Foundation (runs alone; it is the only workstream allowed to touch shared files)

Branch `feat/w0-foundation`. W0 is a builder too, but its "Owns" list is wide. Split into
**three PRs** to stay under ~400 lines each: W0a (schema + seams), W0b (tests/CI/lint), W0c (fixes).

**Owns:** `prisma/schema.prisma`, `prisma/migrations/**`, `package.json`, `vitest*.mts`,
`tests/helpers.ts`, `tests/unit/**`, `CLAUDE.md` (rule 2 wording only),
`src/lib/connectors/**`, `src/lib/activity/**`, `src/lib/identity/**`, `src/lib/sync/**`,
`src/lib/webhooks/**`, `src/app/api/cron/sync/**`, `src/app/api/connectors/[type]/sync/**`,
`src/app/api/connectors/route.ts`, `src/app/api/connectors/callback/hubspot/route.ts`,
`netlify/functions/**`, the 4 files with lint errors, `tests/fixtures/**` (README files only).

**W0a: schema and shared seams**
1. Schema exactly as `docs/integration-plan.md` section 3, plus:
   - add `INSTANTLY` and `AIMFOX` to `LeadSource`;
   - add relations `activities Activity[]` and `externalIdentities ExternalIdentity[]` on `Lead`.
   Create the migration with `npm run migrate:dev -- --name add_activity_timeline` (dev DB only;
   the guard blocks production). Include a backfill in a separate script
   `scripts/backfill-activities.ts` (idempotent, `--dry-run` default) that creates `Activity`
   rows from existing `CampaignEmail` (sent/replied/bounced) and `LinkedInTouch` rows using
   `externalEventId = "maggie:<table>:<id>:<type>"`. Do not run it against production.
2. `src/lib/connectors/types.ts`:
   ```ts
   import type { Channel, ActivityType } from "@/generated/prisma/client";
   export type Provider = "instantly" | "hubspot" | "aimfox";
   export interface IdentityHint {
     email?: string; linkedinUrl?: string; hubspotId?: string;
     providerId?: string; firstName?: string; lastName?: string; company?: string;
   }
   export interface NormalizedActivity {
     provider: Provider; externalEventId: string; channel: Channel; type: ActivityType;
     occurredAt: Date; summary: string; metadata?: Record<string, unknown>; identity: IdentityHint;
   }
   export interface SyncContext { cursor: string | null; now: Date; signal: AbortSignal }
   export interface SyncResult { activities: NormalizedActivity[]; nextCursor: string | null; hasMore: boolean }
   export interface PullSync { provider: Provider; resource: string; run(ctx: SyncContext): Promise<SyncResult> }
   export class ConnectorNotConfiguredError extends Error {}
   export class ProviderAuthError extends Error {}
   ```
3. `src/lib/connectors/http.ts`: `providerRequest<T>({ provider, url, method, headers, body, schema, timeoutMs = 10_000, maxRetries = 3 })`.
   Timeout via `AbortSignal.timeout`. Retries on network error, 429 (honor `Retry-After`,
   cap 30s) and 5xx with exponential backoff + jitter. No retry on 4xx; 401/403 throw
   `ProviderAuthError`. Parses with the Zod schema; on parse failure throws with the Zod
   issues but never the raw body. Logs `{provider, method, path, status, ms, attempt}` only:
   no query string, no headers, no body.
4. `src/lib/connectors/credentials.ts`: `getCredentials(provider)` reads the `Connector` row
   (decryption is automatic via the Prisma extension), throws `ConnectorNotConfiguredError`
   when missing or not `CONNECTED`. `registerRefresher(provider, fn)` + automatic refresh when
   `config.expiresAt` is within 5 minutes; the refreshed token is written back in one update.
   Concurrency: refresh guarded by a conditional update on `updatedAt` so two runs don't both refresh.
5. `src/lib/identity/resolve.ts`: `resolveLead(hint, provider): Promise<{ leadId: string | null; ambiguous: boolean; created: boolean }>`.
   W0 ships the **minimal** version: match `ExternalIdentity(provider, providerId)`, then
   lowercased trimmed email; create a `Lead` only when an email is present; never create from
   LinkedIn URL alone. W6 replaces the internals; the signature is frozen.
   Also `src/lib/identity/linkedin.ts`: a working `normalizeLinkedInUrl(url): string | null`
   (lowercase host, strip query/fragment/trailing slash, map `/in/<slug>` variants to
   `https://www.linkedin.com/in/<slug>`, return null for non-profile URLs) with unit tests.
   W5 imports it; W6 may extend it.
6. `src/lib/activity/record.ts`: `recordActivities(items): Promise<{ inserted: number; duplicates: number; unmatched: number; ambiguous: number }>`.
   For each item: validate (Zod), cap summary at 280 chars, resolve lead, upsert
   `ExternalIdentity` when a `providerId` is present, `createMany({ skipDuplicates: true })`
   keyed by `(provider, externalEventId)`. Unmatched/ambiguous items are logged by
   `externalEventId` only, never by email.
   Side effects in the same transaction: `EMAIL_REPLIED`/`LI_REPLIED` -> lead status `REPLIED`
   if it was `NEW`/`CONTACTED`; `EMAIL_BOUNCED` -> `BOUNCED`; `EMAIL_UNSUBSCRIBED` -> `DO_NOT_CONTACT`.
   Never move a lead *out of* `DO_NOT_CONTACT` or `BOUNCED`.
7. `src/lib/webhooks/verify.ts`: `requireSharedSecret(req, envVar, header)` and
   `verifyHmacSha256(rawBody, signatureHex, secret)`, both constant-time, both fail closed (503 when env var unset).
8. `src/lib/sync/runner.ts`: `runSyncs({ provider?, budgetMs = 20_000 })`. For each
   registered `PullSync`: load `SyncCursor`, call `run`, `recordActivities`, save cursor,
   `lastRunAt`, clear/set `lastError`. Stops starting new syncs when the budget is used;
   `hasMore` work continues next tick. One provider failing never stops the others.
9. `src/lib/connectors/registry.ts`: `export const pullSyncs: PullSync[]` importing from stub
   modules that W0 creates and each builder later fills:
   - `src/lib/connectors/instantly/{client,sync,mappers}.ts` (W1)
   - `src/lib/connectors/hubspot/{client,sync,refresh,mappers}.ts` (W3)
   - `src/lib/connectors/hubspot/writeback/{index,mappers}.ts` (W4)
   - `src/lib/connectors/aimfox/{client,sync,mappers}.ts` (W5)
   Each stub exports the final function names with `throw new Error("not implemented")` and
   a stub `PullSync` whose `run` returns `{ activities: [], nextCursor: null, hasMore: false }`.
   Builders replace the bodies, never the names or file list.
10. Stub webhook routes that return 501, so builders only replace the body:
    `src/app/api/webhooks/instantly/route.ts` (W2), `src/app/api/webhooks/aimfox/route.ts` (W5).
11. `src/app/api/cron/sync/route.ts`: `POST`, `requireSharedSecret(req, "CRON_SECRET", "x-cron-secret")`, calls `runSyncs()`, returns the summary.
12. `src/app/api/connectors/[type]/sync/route.ts`: `POST`, `requireAdmin`, Zod on `type`, calls `runSyncs({ provider })`.
13. `netlify/functions/sync-scheduler.mts`: scheduled every 15 minutes
    (`export const config = { schedule: "*/15 * * * *" }`), calls the cron route with the
    `x-cron-secret` header using `process.env.URL`. No logic of its own.

**W0b: tests, CI, lint**
1. Split tests: pure tests move to `tests/unit/**` and never call `assertDevDatabase`.
   `npm run test:unit` runs only `tests/unit/**`; `npm run test:db` runs the rest (existing
   behavior). `npm test` runs both. CI already calls `test:unit`.
2. Unit tests for: `http.ts` (timeout, 429 with Retry-After, 5xx retry, 4xx no retry, no secrets
   in logs), `verify.ts` (missing env -> 503, wrong secret -> 401, right -> pass, HMAC),
   `runner.ts` (one provider throws, others still run; budget stops new syncs).
   DB tests for: `recordActivities` idempotency (same batch twice -> second run all duplicates),
   status side effects, never leaving `DO_NOT_CONTACT`.
3. Fix the 5 lint errors without changing behavior.

**W0c: fixes**
1. `validateInstantly`: Instantly API v2 with `Authorization: Bearer` (no key in the URL).
2. HubSpot callback: fail closed with 503 when `HUBSPOT_CLIENT_ID`/`SECRET` are unset; store
   `config.expiresAt = now + expires_in` so the refresher knows when to run.
3. CLAUDE.md rule 2: replace "The `DATABASE_URL` in `.env` is production" with the current
   setup (local `.env` is dev; production values live only in Netlify). Only that sentence.

**Done when:** all three PRs merged, `migrate status` on dev shows the new migration applied,
CI green on master, `POST /api/cron/sync` with the right header returns a summary with 0
activities and no errors.

---

### W1. Instantly pull sync

**Owns:** `src/lib/connectors/instantly/{client,sync,mappers}.ts`, `tests/unit/instantly/**`, `tests/fixtures/instantly/**`.
**Docs:** https://developer.instantly.ai/ (API v2, Bearer auth).
**Build:**
- `client.ts`: typed functions for list campaigns, list emails (sent and received, paginated
  by cursor/starting_after), list leads by campaign. Zod schemas for each response with only
  the fields we use.
- `sync.ts`: two `PullSync`s, resources `"campaigns"` (metadata only, no activities) and
  `"emails"`. The emails sync pages forward from the cursor (newest timestamp seen), max 2
  pages per run, and maps each email to an activity.
- `mappers.ts`: email sent -> `EMAIL_SENT`; received reply -> `EMAIL_REPLIED`; bounce ->
  `EMAIL_BOUNCED`; unsubscribe -> `EMAIL_UNSUBSCRIBED`. `externalEventId = "instantly:email:<id>"`.
  Summary: `"<type> · <campaign name> · <subject>"` truncated to 280.
  Identity: lead email, Instantly lead ID as `providerId`.
**Tests:** mappers for each type; sync paging stops at 2 pages and returns `hasMore`; cursor
advances; 429 retried (via http.ts); missing connector -> `ConnectorNotConfiguredError`.
**Done when:** with a fixture of 3 pages of emails, two runs produce the right activities with
no duplicates, and nothing calls the network.

### W2. Instantly webhooks

**Owns:** `src/app/api/webhooks/instantly/route.ts`, `src/lib/connectors/instantly/webhook.ts`, `tests/unit/webhooks/instantly/**`.
**Docs:** Instantly API v2 webhooks section. Find how deliveries are authenticated (custom
header or signature). If Instantly lets you set custom headers, require `x-webhook-secret`
against env `INSTANTLY_WEBHOOK_SECRET`. If neither exists, say so in the report: do not
accept unauthenticated webhooks; fall back to W1 polling.
**Build:** verify -> parse with Zod (reply_received, email_bounced, lead_unsubscribed, email_sent;
ignore others with 200) -> map with W1's mapper shape (reuse by importing `mappers.ts`; if W1
isn't merged yet, read the stub's signature and code against it) -> `recordActivities`.
Same `externalEventId` scheme as W1 so webhook + poll never double count. Respond 200 fast.
**Tests:** missing env 503, wrong secret 401, valid event recorded, same event twice -> 1 row,
unknown event type 200 and ignored, unsubscribe sets `DO_NOT_CONTACT`.
**Report must include** the exact webhook setup Joseph does in Instantly (URL, events, header).

### W3. HubSpot pull sync and token refresh

**Owns:** `src/lib/connectors/hubspot/{client,sync,refresh,mappers}.ts`, `tests/unit/hubspot/sync/**`, `tests/fixtures/hubspot/**`.
**Docs:** https://developers.hubspot.com/docs/api/crm/contacts , `/crm/v3/objects/{contacts,deals}/search`, OAuth refresh `POST /oauth/v1/token`.
**Build:**
- `refresh.ts`: `registerRefresher("hubspot", ...)` using `grant_type=refresh_token`; new
  access token and expiry written via credentials.ts. Fail closed when client env vars are missing.
- `client.ts`: search contacts and deals modified since a timestamp (`hs_lastmodifieddate`),
  page size 100, `after` paging; get deal-contact associations. Throttle to stay under
  HubSpot's limit (assume 100 requests per 10 seconds unless the docs say otherwise).
- `sync.ts`: resources `"contacts"` (upserts `ExternalIdentity` hubspot IDs via
  `recordActivities` items of type `CRM_CONTACT_UPDATED`) and `"deals"` (deal stage changes ->
  `CRM_DEAL_STAGE_CHANGED`, `externalEventId = "hubspot:deal:<id>:<stage>:<timestamp>"`).
  Cursor = last `hs_lastmodifieddate` seen. Max 3 pages per run.
**Tests:** refresh happens when within 5 min of expiry and not otherwise; two concurrent syncs
refresh once; contact search paging; deal stage change mapping; 401 -> `ProviderAuthError`
and connector `errorMessage` set (by the runner).
**Note:** Lead already has a unique `hubspotId`. Set it through `resolveLead`'s identity hint;
do not write `Lead` directly.

### W4. HubSpot write-back (starts after W3 is merged)

**Owns:** `src/lib/connectors/hubspot/writeback/{index,mappers}.ts`, `tests/unit/hubspot/writeback/**`.
**Build:** `writebackPending({ limit = 50 })`: select `Activity` where `syncedToCrmAt IS NULL`
and `provider != "hubspot"` and the lead has a `hubspotId`, oldest first. For each: create a
HubSpot engagement (note for LinkedIn, email object for email events) associated with the
contact, then set `syncedToCrmAt`. Claim -> act -> record: claim rows with a conditional
update so two runs can't log the same activity twice; on permanent failure store the reason
in `metadata.crmError` and leave it for review. Register it as a `PullSync` with resource
`"writeback"` that returns no activities.
**Never:** create HubSpot contacts automatically in this phase (W4 only logs to existing contacts).
**Tests:** each activity logged once across two concurrent runs; leads without `hubspotId` skipped;
HubSpot 5xx retried, 400 marked failed and not retried.

### W5. LinkedIn via Aimfox

**Owns:** `src/lib/connectors/aimfox/{client,sync,mappers,webhook}.ts`, `src/app/api/webhooks/aimfox/route.ts`, `tests/unit/aimfox/**`, `tests/fixtures/aimfox/**`.
**Docs:** Aimfox API and webhook docs (find them from aimfox.com; record the URL you used).
**Build:** webhook receiver for connection accepted, message sent, message received (reply),
with `x-webhook-secret` against env `AIMFOX_WEBHOOK_SECRET` (or the provider's signature if
documented). Pull sync as a backstop if the API exposes conversations/events.
Normalize LinkedIn URLs with `normalizeLinkedInUrl` from `src/lib/identity/linkedin.ts` (W0); don't write your own.
Map to `LI_CONNECT_ACCEPTED`, `LI_MESSAGE_SENT`, `LI_REPLIED`; `externalEventId = "aimfox:<event id>"`.
**Never:** scrape LinkedIn or call LinkedIn directly.
**Tests:** webhook auth (503/401/200), idempotent delivery, reply marks lead `REPLIED`.
**Report must include** the webhook setup Joseph does in Aimfox.

### W6. Identity resolution (merge first in Phase B)

**Owns:** `src/lib/identity/**`, `tests/unit/identity/**`, `tests/db/identity/**`.
**Build:** replace `resolveLead` internals, same signature. Match order:
1. `ExternalIdentity(provider, providerId)`;
2. `Lead.hubspotId`;
3. normalized email (lowercase, trim; treat `+tag` as the same mailbox only for gmail.com);
4. normalized LinkedIn URL via `normalizeLinkedInUrl` (W0). You may extend it; keep the
   signature, and add a 10+ case table test.
Two different leads matching -> `{ leadId: null, ambiguous: true }`, never merge. Create a lead
only with an email. Fill empty `firstName/lastName/company/linkedinUrl` on an existing lead,
never overwrite non-empty values.
**Tests:** each match path; ambiguity; no overwrite; gmail plus-tag rule; 1,000-hint batch
uses a bounded number of queries (no N+1).

### W7. Lead timeline (UI + API)

**Owns:** `src/app/(dashboard)/leads/[id]/**`, `src/app/api/leads/[id]/timeline/**`, `tests/unit/timeline/**`.
**Build:** `GET /api/leads/:id/timeline?cursor=&channel=` with `requireAuth`, Zod, cursor
pagination on `(occurredAt, id)`, 50 per page, returns `{ items, nextCursor }`. Page: Server
Component shell + client list with channel filter chips (All, Email, LinkedIn, CRM), icon per
channel, relative time, summary; loading, empty, error states. Link from the leads table rows
only if the leads page file isn't someone else's; otherwise list it under "Needs outside my scope".
**Tests:** auth required, invalid id 400, pagination is stable, channel filter works.

### W8. Cross-channel metrics

**Owns:** `src/lib/metrics/**`, `src/app/(dashboard)/statistics/**`, `tests/unit/metrics/**`.
**Build:** from `Activity` only: per channel and per campaign, sent, replied, bounced, reply
rate, bounce rate; last 7 and 30 days; one grouped query per metric set. Statistics page shows
them with loading/empty/error; flags any sender or campaign with bounce rate above 3%.
Labels say "no data yet" instead of 0 when there are no rows.
**Tests:** rate math with fixed data, divide-by-zero, date windows in UTC.

### W9. Connector status UX

**Owns:** `src/app/(dashboard)/connectors/**`.
**Build:** per provider: status, connected account label, last sync time, last error
(`SyncCursor.lastError`, never raw provider bodies), and an admin-only "Sync now" button
calling `POST /api/connectors/[type]/sync` with a confirm step and a disabled state while
running. Read data through existing `GET /api/connectors`; if it lacks sync fields, list the
exact field you need under "Needs outside my scope" rather than editing the route.
**Tests:** none required beyond lint/typecheck/build unless you add lib code.

---

## Part 7. Verifier procedure (sub-agent, one per PR)

Prompt the `verifier` sub-agent with the PR number and the workstream ID. It:
1. Creates its own worktree: `git worktree add ../mg-verify-<pr> origin/<branch>` and `npm ci`.
2. **Ownership check:** `gh pr diff <pr> --name-only`; every path must be in the workstream's
   "Owns" list in Part 6. Any outside path is FAIL.
3. Runs `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`. Any failure is FAIL.
4. Reads the whole diff against this checklist and marks each line PASS/FAIL with file:line:
   - auth first on every route; webhook routes verify and fail closed (503 when unset)
   - Zod on every input and every provider response
   - no secrets in URLs, logs, errors, fixtures; no `process.env` reads for provider keys
   - all HTTP via `http.ts`; all timeline writes via `recordActivities`
   - idempotent writes keyed by `(provider, externalEventId)`
   - no real network calls in tests; fixtures use fake data
   - no `any` without a comment, no unsafe `!`, no dead code, no TODOs without an issue
   - lead status never leaves `DO_NOT_CONTACT`/`BOUNCED`
   - the workstream's "Done when" is actually proven by a test
5. Small mechanical fixes (types, lint, a missing assertion, a missing test case): make them
   in its worktree, uncommitted, and list them. Design problems: no fix, FAIL with reasons.
6. Returns `VERIFIER: PASS` or `VERIFIER: FAIL` with the checklist results.
The orchestrator commits any fixes, posts the verifier's result as a PR comment, applies the
`verifier-pass` or `verifier-fail` label, and removes the verifier worktree.

---

## Part 8. Merger procedure (sub-agent)

Prompt the `merger` sub-agent with the list of open `feat/w*` PRs. For each PR in the Part 5
order, it merges only if **all** are true (checked, never assumed):
- `gh pr checks <pr>` all green on the latest commit;
- label `verifier-pass` present and newer than the latest commit
  (the verifier comment's timestamp is after the last commit's timestamp);
- label `human-approved` present, and `gh api repos/sudoBaymax/Maggie-GTM/issues/<pr>/events`
  shows it was added by `sudoBaymax` or Jerry's GitHub account;
- its dependencies (Part 5) are merged.

Then: `gh pr merge <pr> --squash --delete-branch`; for every other open `feat/w*` PR run
`gh pr update-branch <pr>`; on conflict, comment on that PR "rebase needed after #<merged>"
and tell the orchestrator. After each merge, wait for CI on master; if red, stop and report
which merge broke it. Never force-push, never merge red/unverified/unapproved PRs.
Returns: merged, waiting (why), blocked (why).

When a branch needs a rebase, the orchestrator relaunches that workstream's builder in its
worktree with "rebase onto origin/master and resolve conflicts only in your owned paths",
then re-runs verification.

---

## Part 9. What Joseph does

1. Merge the two prep PRs. Start Claude Code in the repo. Paste the kickoff prompt (Part 10).
2. Answer the open questions in `docs/integration-plan.md` section 8 when asked.
3. For each PR the orchestrator reports: skim it, then add the `human-approved` label.
4. After W0 is merged: run `migrate deploy` on production yourself (same PowerShell block as
   before), then add the new env vars in Netlify when the reports ask:
   `INSTANTLY_WEBHOOK_SECRET`, `AIMFOX_WEBHOOK_SECRET` (each from `openssl rand -base64 32`).
5. Set up the webhooks in Instantly and Aimfox using the exact steps in W2/W5's reports.

---

## Part 10. Kickoff prompt (paste into Claude Code in the repo folder)

> You are the orchestrator. Read `CLAUDE.md`, `docs/integration-plan.md` and
> `docs/agent-runbook.md` in full. Follow the runbook exactly.
> 1. Run Part 2 preflight and report.
> 2. Create the labels in Part 1.
> 3. Run W0 (Part 3 loop, Part 6 W0 spec) as three PRs: W0a, W0b, W0c. Stop after opening them
>    and running the verifier, and tell me what needs my approval.
> 4. After I say "W0 merged and deployed", run Phase B with up to 4 builders at once, then Phase C.
> After every PR opened and every merge, report: PR link, verifier result, what's waiting on me.
> Never merge without the `human-approved` label. Never touch production. Never print secrets.
