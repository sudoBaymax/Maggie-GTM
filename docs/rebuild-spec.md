# Maggie v2: rebuild spec (lean dashboard)

Owner: Joseph Jatou. Written 2026-11-30. Read with `CLAUDE.md` (rules win), `docs/gtm-playbook.md`
(the why), `docs/integration-plan.md` (data layer, still valid underneath this).

**Why this exists:** the app grew too many pages (Command Center, Maggie Agent, Get Started,
Inbox, Leads, Campaigns, Live Data, Statistics, Videos, Content) and a custom Claude agent that
showed partial data as if it were complete. v2 keeps only what Joseph uses every day.

**The test for every feature:** does it help book or hold a decision-maker meeting? If not, it
is not in v2.

---

## 1. Navigation (final)

```
Home      — one automatic summary across email, LinkedIn and CRM
CRM       — HubSpot deal pipeline, always current
Email     — Instantly status, inboxes/domains, replies to answer, notepad, analytics
LinkedIn  — metrics + a sheet of weekly data (filled by Claude outside the app)
Connectors
Settings
```

Everything else is removed from the nav. **Do not drop tables or data in production** (CLAUDE.md
rule 9): first hide routes behind the new nav, then remove code in a later PR, and only drop
tables after a human-approved backup plan.

---

## 2. Home (summary)

- Three cards, one per channel, then one short status paragraph.
- **Email card:** sent today vs plan, reply rate (7d), positive replies (7d), bounce rate (7d),
  inboxes healthy / total. Plus Instantly's own AI summary of the campaign: the
  `GET /api/v2/campaigns/{id}/sending-status?with_ai_summary=true` endpoint (verify the response
  shape in the docs before building).
- **LinkedIn card:** last 7 days from the LinkedIn sheet: connects sent, acceptance %, reply %,
  meetings.
- **CRM card:** deals per stage, meetings this week, pilots.
- **Status paragraph:** generated from the numbers with plain templates ("Email: 186/200 sent,
  2 positive replies, 1 inbox with errors"). **No LLM call** for the summary itself.
- Every number links to the tab it came from. Every number shows when it was last refreshed.

## 3. CRM tab

- **Source = HubSpot "All deals"**: every deal in the pipeline, whoever owns it. Never filter
  by owner (not "My deals"), so Jerry's, Arnold's and Joseph's deals all show. Match HubSpot's
  All deals count exactly; show the count on the page.
- A board of the HubSpot deal pipeline "Magni Sales Pipeline", columns in this order:
  Warm Prospect → Meeting Booked → Meeting Shown - Qualified / Meeting Shown - Disqualified →
  No Show → Second Call - Closing Call → Pilot → Contract (Closed Won/Lost collapsed at the end).
- Each card: company, contact, **next meeting date and time (ET)** (not the create date), amount,
  days in stage.
- Read-only in v2. Clicking a card opens the deal in HubSpot.
- **Always current:** HubSpot webhooks for deal and meeting changes where available; otherwise
  poll every 2 minutes while the tab is open, and every 15 minutes in the background. Show
  "updated Xs ago".
  - HubSpot note (checked 2026-11-29): new **legacy** private apps can no longer be created; use a
    private app with static auth on the new developer platform, or OAuth with token refresh.
    Jerry decides (playbook B8). Sources in `docs/gtm-playbook.md` B4.
- Meetings come from HubSpot (which syncs Arnold's calendar). Only sales calls with Arnold count.

## 4. Email tab (one page, top to bottom)

### 4.1 Instantly AI bar (top)
- Joseph wants Instantly's AI, not a custom Claude agent.
- **What exists (checked 2026-11-30):**
  - Instantly runs a **hosted MCP server at `mcp.instantly.ai`** that exposes the full V2 API as
    tools (https://developer.instantly.ai/mcp/introduction).
  - Campaign `sending-status` can return an **AI summary** (`with_ai_summary=true`).
  - Instantly has **AI Inbox Manager** and **AI Sales Agent** APIs (`/api/v2/ai-agents/...`).
  - **Not found:** a public API to chat with the in-app "Instantly AI" assistant. Unverified;
    check the docs index (https://developer.instantly.ai/llms.txt) before building.
- **Build:** the bar shows Instantly's AI summary for the campaign, plus a "Open Instantly AI"
  button that deep-links to the Instantly app. If Joseph later wants questions answered in Maggie,
  wire a model to Instantly's official MCP server (no custom tools to maintain). Remove the old
  custom agent (`/agent`, `MaggieChat`, `/api/command-center`).

### 4.2 Headline numbers (date filter: today / 7d / 30d / custom)
- Inbox placement % (latest test, 70% bar) · Bounce rate (2.5% bar) · Reply rate ·
  Positive reply rate · Sent vs plan vs capacity · Inboxes healthy / total · **# inboxes** ·
  **# domains** · Meetings booked from email.
- **No open rate** (open tracking is off on purpose).
- Count only real campaigns. Exclude campaigns whose name starts with "Warmup" (their test
  replies are auto-tagged Interested and inflate everything).

### 4.3 Domains and inboxes
- Click "# domains" or "# inboxes" to open a panel: one row per domain, expandable to its inboxes.
- Per domain and per inbox: sent, bounces, bounce %, replies, warmup on/off, health score, daily
  limit, errors, last placement result. Red when over a threshold.
- One clean bar chart: sent and bounce % per domain.

### 4.4 Replies to answer ("unique" replies only)
- A list of real replies: excludes out-of-office/auto-replies, bounces and unsubscribes (those are
  handled automatically per playbook scenarios I–K).
- Each reply shows the thread and a reply box. **Sending happens in Maggie** through
  `POST /api/v2/emails/reply` with `eaccount` (the burner inbox), `reply_to_uuid`, and
  **`cc_address_email_list: "founders@magnihq.com"` added automatically**
  (https://developer.instantly.ai/api-reference/email/reply-to-an-email).
- Scenario C (technical question): one click adds Jerry (CC) and Arnold (CC) as well.
- Tag each reply with its playbook scenario (B–M); the tag drives the reply breakdown in 4.6.
- Safety (CLAUDE.md rules 5 and 8): sending requires an explicit click and a confirm that names
  the recipient and CCs; never auto-send; never send in dev or tests (mock the API).
- Open item: confirm `founders@magnihq.com` exists and who receives it.

### 4.5 Notepad
- One persistent note that stays pinned on the Email page (collapsible).
- Stored per week (week starting Monday, ET). Expand to see previous weeks' notes, newest first.
- Autosaves; shows who edited and when. Plain text or simple markdown.
- Table: `weekly_notes (id, week_start date unique, body text, updated_by, updated_at)`.

### 4.6 Advanced analytics (bottom)
- **Per step** (email 1–4) and **per variant**: sent, replies, reply rate.
  `GET /api/v2/campaigns/analytics/steps`.
- **Daily trend:** sent, replies, bounces. `GET /api/v2/campaigns/analytics/daily`.
- **Per inbox per day:** `GET /api/v2/accounts/analytics/daily`.
- **Warmup:** `POST /api/v2/accounts/warmup-analytics`.
- **Cohorts:** leads grouped by the day they got email 1, progress through steps 2–4.
- **Reply breakdown** by scenario tag (interested, not now, wrong person, objection, pricing,
  not interested, unsubscribe, OOO).
- **Lead supply:** uncontacted leads left and days left at 50/day.
- **Response speed:** median time from prospect reply to our reply (goal under 5 minutes).
- Endpoint list from https://developer.instantly.ai/api-reference/groups/analytics (read
  2026-11-30). Re-check before building.

## 5. LinkedIn tab

- **The data:** one table, filled **outside the app** by a weekly Claude job that reads LinkedIn
  group chats and outreach in the browser (read-only on LinkedIn: no clicking send/connect).
- **How rows get in:** Claude posts to `POST /api/linkedin/rows` with a dedicated write token
  (header, constant-time compare, fail closed), or the team uploads a CSV. Idempotent on
  `(date, campaign)`: the same week sent twice does not double-count.
- **Columns:** date, campaign, connects sent, connects accepted, messages sent, messages seen,
  reactions, replies, positive replies, videos sent, group chats created, meetings booked, notes.
- **Sheet view:** spreadsheet-style table, sortable, editable by Joseph, filter by campaign and
  date / date range.
- **Metrics (computed from the rows in the current filter):**
  - Open rate = messages seen ÷ messages sent (label it "seen rate": LinkedIn read receipts can be
    turned off, so it undercounts).
  - Reaction rate = reactions ÷ messages sent.
  - Response rate = replies ÷ messages sent.
  - Connection acceptance rate = accepted ÷ connects sent.
- Weekly: each group chat is also logged on the HubSpot contact (done by the same Claude job).

## 6. Connectors and Settings

- Connectors: Instantly, HubSpot, Gmail (if still needed for magnihq.com), LinkedIn sheet token.
  Remove unused ones from the page (Sync, ElevenLabs, Aimfox, MCP cards) until they are used.
- Each connector shows: connected, last successful sync, last error. "Test" button runs a
  read-only call.
- **Known bug to fix first:** connector keys fail with "Decryption failed for connectors.apiKey"
  because they were encrypted with a different `ENCRYPTION_KEY`. A reconnect fixes the data;
  the code should catch this and show "Re-enter this key" instead of breaking the page.
- Settings: users, roles, MFA, send-limit config (unchanged rules from CLAUDE.md section 5).

## 7. What gets removed

`/command-center`, `/agent` + `MaggieChat` bubble, `/get-started`, `/inbox` (replaced by Email 4.4),
`/leads`, `/campaigns` + `/campaigns/launch`, `/data` (Live Data), `/statistics`, `/videos`,
`/content`, and their API routes. Hide first, delete in a follow-up PR, keep DB tables until a
human-approved cleanup. Also revert the "everything optional / z.unknown()" Instantly schemas
from PR #25: keep strict schemas for the fields we display, `.passthrough()` for the rest, and
**surface** a parse failure as an error on the card instead of silently dropping rows.

## 8. Build order (one PR each, under ~400 lines, CLAUDE.md workflow)

1. **Nav + removals (hide)** and the connector decryption error handling.
2. **Email headline + domains/inboxes panel** (read-only Instantly).
3. **Replies to answer** with auto-CC founders@ (mocked in tests; dry-run first).
4. **Notepad.**
5. **CRM board** (read-only HubSpot, polling; webhooks once Jerry picks the auth type).
6. **LinkedIn table + metrics + write endpoint.**
7. **Home summary.**
8. **Advanced analytics.**
9. **Delete the hidden code** (separate PR, after 1–8 are in use for a week).

Each step: `/office-hours` or the 2.1 plan → build → `/review` → tests → PR → human-approved label.
No agent merges its own PR.

## 9. Done means

- Joseph opens Home and knows where email, LinkedIn and the pipeline stand in 10 seconds.
- Every number matches its source (Instantly, HubSpot, the LinkedIn sheet) when spot-checked.
- No page shows a number it could not load as if it were real: it shows an error instead.
