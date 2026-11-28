# Integration plan: one view of email, LinkedIn and CRM

Status: draft for review by Jerry (CTO) and Joseph. Nothing in here is built yet.

## 1. Goal

One place where, for any lead, we can see everything that happened across:

- **Cold email** (Instantly: sends, opens if ever enabled, replies, bounces, unsubscribes)
- **LinkedIn** (Aimfox: connection sent/accepted, messages, replies, video sends)
- **CRM** (HubSpot: contact, company, deal stage, logged calls/meetings/notes)
- **Gmail** (low-volume sends from Maggie itself, already in `campaign_emails`)

Done means: open a lead in Maggie and see one timeline, newest first, with every touch on
every channel, correct within ~15 minutes, and HubSpot shows the same touches so nobody
has to copy anything by hand.

Non-goals for this phase: sending email or LinkedIn messages from Maggie through these
providers, Calendly/Cal.com, the video pipeline.

## 2. Findings from reading the code (fix before or during W0)

| Finding | Where | Why it matters |
|---|---|---|
| Netlify build will fail on a fresh clone: the Prisma client is gitignored and never generated | `package.json` build script | Fixed separately in `fix/netlify-prisma-generate` |
| 5 lint errors on master | `mfa/page.tsx`, `connectors/page.tsx`, `videos/page.tsx`, `lib/gmail.ts` | CI lint gate would be red on day one |
| Every test, even pure crypto, requires the Supabase dev DB | `tests/helpers.ts` `assertDevDatabase` | CI can't run tests without a DB |
| Instantly key is validated with the old v1 API and sent in the query string | `api/connectors/route.ts` `validateInstantly` | Secrets in URLs end up in logs (CLAUDE.md 4.3). v2 uses a Bearer header |
| HubSpot OAuth stores an access token that expires in ~30 min, with no refresh logic | `api/connectors/callback/hubspot/route.ts` | Every sync after 30 minutes would fail |
| HubSpot callback uses `process.env.X!` | same file | Fails open with "undefined" instead of a clear 503 |
| CLAUDE.md rule 2 says `.env` is production | `CLAUDE.md` | No longer true since the dev database was added; confuses agents |

## 3. Data model (W0 owns all schema changes; nobody else touches `schema.prisma`)

`Lead` stays the person record. New tables:

```prisma
enum Channel { EMAIL_INSTANTLY EMAIL_GMAIL LINKEDIN CRM }
enum ActivityType {
  EMAIL_SENT EMAIL_OPENED EMAIL_REPLIED EMAIL_BOUNCED EMAIL_UNSUBSCRIBED
  LI_CONNECT_SENT LI_CONNECT_ACCEPTED LI_MESSAGE_SENT LI_REPLIED LI_VIDEO_SENT
  CRM_DEAL_STAGE_CHANGED CRM_NOTE CRM_CALL CRM_MEETING CRM_CONTACT_UPDATED
}

model ExternalIdentity {           // one person, many provider IDs
  id         String   @id @default(cuid())
  leadId     String
  provider   String   // "instantly" | "hubspot" | "aimfox"
  externalId String
  createdAt  DateTime @default(now())
  lead       Lead     @relation(fields: [leadId], references: [id], onDelete: Cascade)
  @@unique([provider, externalId])
  @@index([leadId])
  @@map("external_identities")
}

model Activity {                   // the unified timeline
  id              String       @id @default(cuid())
  leadId          String
  channel         Channel
  type            ActivityType
  occurredAt      DateTime
  provider        String
  externalEventId String       // provider's event/message ID: idempotency key
  summary         String       // short, no full email bodies (CLAUDE.md section 6 PII)
  metadata        Json?
  syncedToCrmAt   DateTime?    // write-back bookkeeping (W4)
  createdAt       DateTime     @default(now())
  lead            Lead         @relation(fields: [leadId], references: [id], onDelete: Cascade)
  @@unique([provider, externalEventId])
  @@index([leadId, occurredAt])
  @@index([syncedToCrmAt])
  @@map("activities")
}

model SyncCursor {                 // where each pull sync left off
  id        String   @id @default(cuid())
  provider  String
  resource  String   // "campaigns" | "emails" | "contacts" | ...
  cursor    String?
  lastRunAt DateTime?
  lastError String?
  @@unique([provider, resource])
  @@map("sync_cursors")
}
```

Rules:
- **Idempotency:** every write is an upsert on `(provider, externalEventId)`. A webhook and a
  pull sync seeing the same event produce one row.
- **No secrets, no full message bodies** in `Activity`. Summary is capped at 280 chars.
- Existing `CampaignEmail` and `LinkedInTouch` stay; W0 backfills `Activity` rows from them.

## 4. Shared seams W0 creates first (so builders never edit the same file)

| File | What W0 puts there | Who fills it in |
|---|---|---|
| `src/lib/connectors/types.ts` | `ConnectorClient`, `PullSync`, `NormalizedActivity` types | nobody else edits |
| `src/lib/connectors/registry.ts` | one entry per provider, pointing at stub modules | nobody else edits |
| `src/lib/connectors/http.ts` | fetch wrapper: timeout, retry with backoff on 429/5xx, Zod parse, no secrets in logs | nobody else edits |
| `src/lib/connectors/credentials.ts` | load + decrypt connector credentials, refresh hook, fail closed (503) | nobody else edits |
| `src/lib/activity/record.ts` | `recordActivities(normalized[])`: identity resolution call + idempotent upsert | nobody else edits |
| `src/lib/webhooks/verify.ts` | header secret check (constant time) + HMAC helper | nobody else edits |
| `src/app/api/cron/sync/route.ts` | CRON_SECRET-protected entry that runs every registered `PullSync` | nobody else edits |
| `src/lib/connectors/{instantly,hubspot,aimfox}/index.ts` | stubs exporting the interface, throwing "not implemented" | the owning builder |
| `tests/fixtures/{instantly,hubspot,aimfox}/` | empty folders + README | the owning builder |

W0 also: fixes the 5 lint errors, splits tests into `test:unit` (no DB) and `test:db`, makes
CI run `test:unit`, moves Instantly validation to the v2 Bearer header, makes the HubSpot
callback fail closed, and corrects CLAUDE.md rule 2.

## 5. Workstreams

W0 runs alone and merges first. W1 to W9 run in parallel after W0 is merged. Each owns only
the paths listed. Touching anything else means stop and ask.

| ID | Workstream | Owns (only these paths) | Depends on | Done when |
|---|---|---|---|---|
| W0 | Foundation | `prisma/`, everything in section 4, `CLAUDE.md`, `package.json`, lint fixes | none | schema migrated on dev DB, CI green, stubs compile |
| W1 | Instantly pull sync | `src/lib/connectors/instantly/**`, `tests/instantly/**`, `tests/fixtures/instantly/**` | W0 | campaigns, leads and email events pulled via API v2 with a cursor; replies and bounces become `Activity` rows; mocked tests |
| W2 | Instantly webhooks | `src/app/api/webhooks/instantly/**`, `tests/webhooks/instantly/**` | W0 | reply, bounce, unsubscribe events verified and recorded; duplicate delivery is a no-op; unsubscribe sets `DO_NOT_CONTACT` |
| W3 | HubSpot pull sync + token refresh | `src/lib/connectors/hubspot/{client,sync,refresh}.ts`, `tests/hubspot/sync/**` | W0 | refresh before expiry; contacts matched to leads; deal stage changes and engagements become `Activity` rows |
| W4 | HubSpot write-back | `src/lib/connectors/hubspot/writeback/**`, `tests/hubspot/writeback/**` | W0 (uses W3's client through the registry interface only) | every `Activity` with `syncedToCrmAt = null` is logged on the HubSpot contact timeline once; retries are safe |
| W5 | LinkedIn via Aimfox | `src/lib/connectors/aimfox/**`, `src/app/api/webhooks/aimfox/**`, `tests/aimfox/**` | W0 | accepted, message, reply events recorded; LinkedIn URL normalized; no LinkedIn scraping |
| W6 | Identity resolution | `src/lib/identity/**`, `tests/identity/**` | W0 | match order: provider ID, lowercased email, normalized LinkedIn URL, HubSpot ID; ambiguous matches flagged, never merged silently |
| W7 | Lead timeline UI + API | `src/app/(dashboard)/leads/[id]/**`, `src/app/api/leads/[id]/timeline/**` | W0 | one page per lead, newest first, filter by channel, loading/empty/error states, cursor pagination |
| W8 | Cross-channel metrics | `src/lib/metrics/**`, `src/app/(dashboard)/statistics/**` | W0 | reply rate per channel and campaign, from `Activity`, no fake zeros |
| W9 | Connector status UX | `src/app/(dashboard)/connectors/**` | W0 | shows last sync, last error, "sync now" (admin only) per provider |

Merge order after W0: W6, then W1/W2/W3/W5 in any order, then W4, then W7/W8/W9.
W6 merges first because `recordActivities` calls it; until then W0 ships a minimal email-only matcher.

## 6. Rules every builder follows (on top of CLAUDE.md)

- Work only in your worktree, on your branch `feat/w<N>-<name>`, only in your owned paths.
- External APIs are mocked in tests with fixtures recorded from the provider's docs. No real
  network calls, no real sends, no paid calls.
- Credentials come only from `credentials.ts`. Never read `process.env` for provider keys.
- PR under ~400 changed lines. If bigger, split it and say so.
- Finish with the CLAUDE.md section 18 report in the PR description.

## 7. Verification and merging

The step-by-step procedure is in `docs/agent-runbook.md`. In short:

1. **CI (required check):** lint, typecheck, `prisma validate`, unit tests, build, gitleaks.
2. **Verifier sub-agent:** checks file ownership, runs every check, reviews against CLAUDE.md,
   proposes small fixes. Result is recorded as a `verifier-pass`/`verifier-fail` label.
3. **Human approval:** Joseph or Jerry adds the `human-approved` label. (GitHub doesn't allow
   approving your own PR, and the agents push as Joseph, so the label is the approval.)
4. **Merger sub-agent:** merges green, verified, human-approved PRs one at a time in the
   section 5 order, updates the remaining branches, waits for CI on master.
5. **Production:** after W0 merges, a human runs `migrate deploy` (only W0 has a migration).

## 8. Open questions for Jerry

1. Instantly plan: does our Hypergrowth plan include API v2 and webhooks? (Needed for W1/W2.)
2. HubSpot: OAuth app (current code) or a private app token? Private app is simpler for one portal.
3. Aimfox: which webhook events and is there a signing secret?
4. Sync frequency: is every 15 minutes enough? (Netlify scheduled functions.)
5. Who is the second approver when Joseph writes the prompt and an agent writes the code?
