# Maggie GTM Playbook: outreach strategy + stack integration

Owner: Joseph Jatou (Founding Member, GTM). Last updated: 2026-11-29.
Read with `CLAUDE.md` (rules always win) and `docs/integration-plan.md` (how we build).

This file answers two questions for any agent working in this repo:
1. **What are we trying to do?** (Part A: outreach strategy)
2. **How does every tool connect so data flows cleanly?** (Part B: integration playbook)

Anything here that depends on a vendor's current behavior has a source link and the date it was
read. Re-check those links before building against them (CLAUDE.md research rules).

---

# Part A. Outreach strategy

## A1. The one number

**20 meetings a month with decision makers** (CTO, co-founder, C-suite; not managers).
Joseph books the first call (need and fit). A founder or technical co-founder runs the second call.
Every feature in Maggie is judged by one question: *does this book more of those meetings, or
book them faster?* If not, it waits.

## A2. What Magni sells

- **What:** AI inference optimization. Same GPUs, faster and cheaper models (LLMs, vision,
  voice, video diffusion). Claim used in outreach: **2x to 8.5x speedups**.
- **How:** custom work per customer: rewriting the inference engine and scheduler for their
  specific hardware and model, rather than a one-size-fits-all engine like vLLM. An agentic
  system does the low-level work; expert engineers verify it.
- **Offer (as said to prospects):** Magni takes a fraction of the savings it generates. If it
  doesn't save money or improve GPU performance by at least 2x, the customer doesn't pay.
  Land with one scoped task, then a 6 to 12 month optimization contract. Never a one-off job.
- **Positioning:** "GPU doctor." Buyers care about results (lower GPU bill, more throughput),
  not kernel math. Keep copy plain.
- **Main objection:** "Why not just use our own AI agents?" Answer: low-level inference math
  needs real expertise to know the agent is right. Magni encoded that, and engineers verify it.
- **Customers you may name in copy:** Faire, Moda, Replika. **Do not name Nucleus** in outreach.

## A3. Who we target (ICP)

- Companies **running their own models** (LLM, vision, voice, video) and paying real compute
  bills: ideally $5K to $10K+ a month.
- Stage: Series A and up, or Seed with more than $5M raised. Mid-market up to enterprise.
  Regions: US, plus UK, Europe and Israel AI startups.
- Also "boring" software companies with medium-to-heavy AI (example: insurtech turning uploaded
  video into filed paperwork).
- **Priority signal:** the company publicly mentions inference (benchmarks, papers, blog posts,
  site copy).
- **Exclude from cold lists:** GPU clouds and neoclouds (those are separate partnership deals),
  and unfunded or pre-revenue startups.
- **Per company:** 3 to 5 decision makers (C-suite plus technical leaders).
- **Lead tiers:** A = top decision makers at top-fit accounts; B, C, D descend in fit.
  Warm before cold, always: warm is closer to revenue.

## A4. Lists and who sends what

| List | Who's on it | Channel | Sending domain |
|---|---|---|---|
| **Quality** | ICP companies with relevant public news or a private referral | Personal email from Gmail, LinkedIn by hand, calls | `magnihq.com` (low volume, protected) |
| **Quantity** | All other ICP companies | Instantly sequences | Burner/secondary domains only. **Never `magnihq.com`** |

Rules:
- `magnihq.com` is the real company domain (clients, investors and YC see it). Strict low caps.
  Its hard ceiling lives in code (CLAUDE.md 5.1).
- Volume email goes only through Instantly. Maggie does not send bulk email itself.

## A5. Sequences

**Cold email (Instantly):** 1 email plus 3 follow-ups on **Days 1, 2, 4, 6**. Step 1 uses
spintax. It keeps the line about the founders' toughest-program-at-UWaterloo background
(credibility). Stop on a real reply; do **not** stop on out-of-office auto-replies.
- **Volume math (the core constraint):** 50 new prospects/day is the max. Each prospect gets up
  to 4 emails, so once the pipeline is full (by day 6), each day sends
  50 step-1 + 50 step-2 + 50 step-3 + 50 step-4 = **~200 emails/day** (fewer as people reply).
  Fill-up: day 1 ≈ 50, day 2 ≈ 100, days 3–4 ≈ 100–150, day 6 on ≈ 200.
  Spread over 15 inboxes, that's ~13 per inbox per day.
- **Live Instantly config (campaign "Magni B-tier batch 1"):** start date Dec 7, 2026; daily
  limit 100 for the first 2 days, then 200 if bounces are clean; max new leads 50/day;
  waits 1/2/2 days; stop on reply ON; stop on auto-reply OFF; 15 sending inboxes
  (10 Magni-branded burners + 5 cosmicnimble). If the daily limit stays at 100 while 50 new/day
  continue, follow-ups back up, so raise it on schedule or lower new leads.
- Gate: only resume sending when an inbox placement test shows **≥70% Gmail inbox placement**.

**What Maggie does for cold email (it does not send it):**
- **Volume vs plan:** per day, planned (from the 50/day cohort math) vs actual sent, per step.
  Flag a follow-up backlog (actual step 2–4 sends below plan).
- **Cohorts:** group leads by the day they got step 1; show each cohort's progress through
  steps 2–4 and its reply/bounce rates.
- **Inbox health:** per-inbox sends, bounces (alert above 3%), account errors, latest placement
  test result. Suggest pausing an inbox; never pause it automatically in this phase.
- **Lead supply:** days of uncontacted leads left at 50/day, so the list never runs dry.
- **Replies** go straight to the Today queue (B6), with OOO kept separate.
- Tone: like a coworker's email. Sign-off "Joseph". Never use the phrase "quick one".

**LinkedIn (Prosp today; Aimfox for video sends):** connect from Joseph's own profile.
- Day 1: short "respect" opener (no pitch, just curiosity). A/B test connect notes.
- Day 4: voice note (Joseph records it). Day 5: "First Name?" Day 7: final one-line note.
- Day 1 and Day 4 are personalized per prospect. Post-connect messages are short multi-line
  paragraphs; Day 7 is a single line.
- **Personalized video:** one real recording; only the prospect's name and company are swapped
  and lip-synced (CLAUDE.md 16). Under 35 seconds, then a 1 to 2 week follow-up sequence.
  Validate the script on 3 leads before scaling. Goal ~100/day once proven.

**Calls (Nooks parallel dialer):** focused dial blocks. Daily input goal: 150 dials,
150 emails, 50 LinkedIn messages.

**Pre-meeting texts (anti no-show):** right after booking, a resource ~70% of the way to the
call, the day before, and 30 minutes before. Word them so they need an answer.

## A6. Funnel stages (HubSpot deal pipeline)

```
Warm Prospect -> Meeting Booked -> Meeting Shown - Qualified
                                -> Meeting Shown - Disqualified
                                -> No Show (follow up 3x; if they reschedule and show,
                                            move to Shown - Qualified/Disqualified)
Meeting Shown - Qualified -> Second Call - Closing Call -> Pilot -> Contract
```

- **Warm Prospect** = engaged (positive reply, warm intro) but no sales call booked yet.
- **Meeting Booked** = a sales call only: the calendar invites that include Arnold. Do not log
  non-sales calls (vendor demos, networking) as meetings.
- Don't create deals for partnership contacts (e.g. GPU clouds, data centers) unless Joseph says so.
- Nurture leads (no meeting) live in HubSpot star-rating lists (5 Star down to 1 Star).

## A7. What we measure (weekly scorecard)

Per channel and per campaign, every week:

| Inputs | Outputs | Conversion |
|---|---|---|
| Emails sent, LinkedIn connects + messages, dials, videos sent | Replies (positive / negative / OOO), meetings booked, meetings shown, qualified, pilots | Reply rate, positive-reply rate, reply -> meeting, booked -> shown, shown -> qualified |

Health metrics: bounce rate per sender (alert above 3%), spam-placement test results, Instantly
account errors. Weekly review lives in a Notion scorecard today; Maggie should produce the
numbers so nobody counts by hand.

---

# Part B. Integration playbook

## B1. Principles

1. **HubSpot is the system of record** for people, companies, deals and tasks. Maggie is the
   **engine**: it pulls events from every tool, joins them per person, decides what's next, and
   writes the result back to HubSpot. Humans live in HubSpot and Maggie's Today screen; nobody
   copies data by hand.
2. **Each tool keeps doing what it's good at.** Instantly sends cold email. Prosp/Aimfox run
   LinkedIn. Nooks dials. Calendly books. Maggie doesn't rebuild any of them in this phase.
3. **Events, not snapshots.** Every touch becomes one `Activity` row (integration plan section 3),
   idempotent on `(provider, externalEventId)`. Webhooks for speed, pull sync every 15 min as a
   safety net. Same event from both = one row.
4. **One person, many IDs.** `ExternalIdentity` links each provider's ID to one `Lead`. Match
   order: provider ID, lowercased email, normalized LinkedIn URL, HubSpot ID. Ambiguous = flag
   for a human, never merge silently.
5. **Stop everywhere on a signal from anywhere.** A reply, booking or opt-out on any channel
   stops automated outreach on every channel for that person.
6. **Read-only by default.** In this phase Maggie only reads from providers and writes to
   HubSpot. Anything that changes a sequence in another tool (pause, stop, blocklist) goes in
   the Today queue for a human to confirm, until it's proven safe.

## B2. System map

```
 Instantly ──webhook + pull──┐
 Aimfox / Prosp ──webhook────┤
 Calendly ──webhook──────────┼──▶ Maggie: identity ─▶ Activity timeline ─▶ rules ─▶ Today queue
 Gmail (Maggie sends) ───────┤                                  │                    (humans act)
 Nooks (calls) ──pull────────┘                                  ▼
                                                    HubSpot write-back: contact timeline,
                                                    deal stage, tasks
```

## B3. Event -> what Maggie does

| Event (provider) | Activity | Lead status | HubSpot | Today queue / stop rule |
|---|---|---|---|---|
| `email_sent` (Instantly) | `EMAIL_SENT` | NEW -> CONTACTED | Log on contact timeline | none |
| `reply_received` (Instantly), real reply | `EMAIL_REPLIED` | REPLIED | Log reply summary (no full body) | **Top of queue: reply now.** Stop LinkedIn automation for this person |
| Auto-reply / out of office (Instantly interest status 0) | `EMAIL_REPLIED` with `metadata.autoReply = true` | unchanged | Log only | Sequence continues (Joseph's rule: OOO doesn't stop it) |
| `lead_interested` (Instantly) or positive reply confirmed by a human | none extra | INTERESTED | Create/move deal to **Warm Prospect** | Book a meeting task |
| `lead_not_interested` | none extra | NOT_INTERESTED | Log | Stop all channels |
| `lead_unsubscribed` or opt-out wording in any reply | `EMAIL_UNSUBSCRIBED` | **DO_NOT_CONTACT** | Log + set opt-out property | Stop all channels, permanently (CLAUDE.md 5.3) |
| `email_bounced` | `EMAIL_BOUNCED` | BOUNCED | Log | Suggest adding to the Instantly blocklist; check that sender's bounce rate |
| `account_error` | none (system alert) | n/a | n/a | Alert: inbox broken, check deliverability |
| `accepted` (Aimfox) | `LI_CONNECT_ACCEPTED` | unchanged | Log | **Queue the personalized video / Day 1 message** |
| `reply` / `campaign_reply` (Aimfox) | `LI_REPLIED` | REPLIED | Log | Reply now. Stop email sequence for this person |
| `account_logged_out` (Aimfox) | none (system alert) | n/a | n/a | Alert: LinkedIn session expired, outreach paused |
| `invitee.created` (Calendly) | `CRM_MEETING` | BOOKED | Deal -> **Meeting Booked** | Start pre-meeting text tasks. Stop all sequences |
| `invitee.canceled` (Calendly) | `CRM_MEETING` (canceled) | INTERESTED | Log | Reschedule task |
| `invitee_no_show.created` (Calendly) | `CRM_MEETING` (no show) | INTERESTED | Deal -> **No Show** | 3 follow-up tasks |
| Deal stage change (HubSpot) | `CRM_DEAL_STAGE_CHANGED` | mirror | source | Update scorecard |
| Call logged (Nooks/HubSpot) | `CRM_CALL` | unchanged | source | Next-step task if connected |

## B4. Provider facts (verified 2026-11-29, re-check before building)

**Instantly (API v2)**
- Webhooks require the **Hypergrowth plan or higher**. We're on Hypergrowth, so they're available.
  Source: https://hookdeck.com/webhooks/platforms/guide-to-instantly-webhooks-features-and-best-practices
  and https://instantly.ai/blog/how-to-integrate-email-api-webhooks-for-real-time-reply-tracking/
- Create via `POST https://api.instantly.ai/api/v2/webhooks` with a Bearer token; scope
  `webhooks:create` (or `all:all`). Instantly lets you attach **custom headers** to each webhook.
  Use that for our shared secret, because Instantly doesn't sign payloads.
  Source: https://developer.instantly.ai/api-reference/webhook/create-webhook
- Event names: `email_sent`, `email_opened`, `reply_received`, `auto_reply_received`,
  `email_bounced`, `lead_unsubscribed`, `account_error`, `campaign_completed`, plus lead-status
  events (`lead_interested`, `lead_not_interested`, `lead_neutral`, ...). The docs and the API
  enum disagree on a few names (`link_clicked` vs `email_link_clicked`; `auto_reply_received`
  missing from the API list), so handle both spellings.
  Source: https://developer.instantly.ai/guides/webhook-events and https://developer.instantly.ai/api/v2/webhook
- Failed deliveries are retried, then the webhook auto-disables. Resume with
  `POST /api/v2/webhooks/{id}/resume`. Delivery log at `GET /api/v2/webhook-events`.
  **The connector status page must show a disabled webhook as an error.**
- Lead interest status values: 0 Out of Office, 1 Interested, 2 Meeting Booked, 3 Meeting
  Completed, 4 Closed (negatives exist too). Set via `POST /api/v2/leads/update-interest-status`
  (async, returns "background job submitted").
  Source: https://developer.instantly.ai/api/v2/schemas/def-10 and
  https://developer.instantly.ai/api-reference/lead/update-the-interest-status-of-a-lead
- **Unverified:** whether setting interest status to "Meeting Booked" stops that lead's
  remaining steps. Test on a test lead before relying on it for the cross-channel stop rule.
- The existing code validates the key with the old v1 API and sends it in the query string. W0 fixes
  that (v2 Bearer header).

**HubSpot**
- **New legacy private apps can no longer be created** (HubSpot's docs say from Oct 26, 2026).
  Existing ones still work. For new server-to-server access, use the new developer platform's
  private app with **static auth**.
  Source: https://developers.hubspot.com/docs/apps/legacy-apps/private-apps/overview and
  https://community.hubspot.com/t/api-access-and-client-credentials-flow-alternatives/151857
- Public/OAuth apps get short-lived access tokens plus a refresh token. That's why the current
  OAuth callback breaks after ~30 minutes with no refresh logic.
  Source: https://developers.hubspot.com/blog/hubspot-integration-choosing-private-public-hubspot-apps
- Private apps don't support custom timeline events, so log touches as standard engagements
  (notes, emails, calls, meetings) on the contact.
  Source: https://developers.hubspot.com/docs/apps/legacy-apps/private-apps/overview
- **Recommendation for Jerry (open question 2):** one portal, server-to-server, so use a
  static-auth private app on the new platform. If we keep OAuth, W3 must ship token refresh.

**Aimfox**
- Webhooks are in **beta**. They can be set up in Workspace settings > Webhooks or via the API.
- **Aimfox does not sign requests.** You set an optional auth header name and value, which is the
  only check. Use a long random value over HTTPS. Dedupe on the payload `id`.
- Retries: up to 6 (1 min, 5 min, 30 min, 1 h, 6 h, 1 day), ending ~32 hours after the failure.
- Useful events: `accepted`, `reply` (first reply per lead), `campaign_reply`, `new_reply`,
  `new_connection`, `account_logged_out`, `campaign_ended`.
  Source: https://hookdeck.com/webhooks/platforms/guide-to-aimfox-webhooks-features-and-best-practices
  (secondary source; confirm against Aimfox's own API docs before building W5)

**Calendly (API v2 only since May 2025)**
- Webhook subscriptions are created **via the API**, not the dashboard.
- Each subscription has a signing key. Verify the `Calendly-Webhook-Signature` header
  (`t=<timestamp>,v1=<sig>`): HMAC-SHA256 over `{timestamp}.{raw body}`.
- Events: `invitee.created`, `invitee.canceled`, `invitee_no_show.created`,
  `routing_form_submission.created`.
  Sources: https://developer.calendly.com/api-docs/overview/webhooks/webhook-signatures and
  https://hookdeck.com/webhooks/platforms/guide-to-calendly-webhooks-features-and-best-practices
- **Unverified:** which Calendly plan includes webhooks. Check before building.

**Prosp (current LinkedIn tool) and Nooks (dialer)**
- **Unverified:** public API/webhook availability. Look up current docs before planning a
  workstream. Until then, calls are read from HubSpot (if Nooks logs there), and LinkedIn
  touches from Prosp are not synced.
- Open decision: keep Prosp for sequences and Aimfox for video, or move LinkedIn fully to
  Aimfox (which has webhooks). One LinkedIn tool means one clean data feed.

## B5. Security rules specific to these integrations

- Every webhook route: secret/signature checked **in a header**, constant-time compare, fail
  closed with 503 if unset (CLAUDE.md 4.3). Calendly: verify the HMAC over the raw body.
  Instantly and Aimfox: custom header secret, since neither signs payloads.
- Reply text is untrusted (prompt injection risk). Store a short summary, never full bodies, and
  delimit it if it ever goes to an LLM (CLAUDE.md 4.6).
- Provider API keys only via `credentials.ts`, encrypted at rest (CLAUDE.md 4.4).
- Tests use recorded fixtures from the docs above. No real calls, no real sends (CLAUDE.md rule 5).

## B6. The Today queue (what makes Maggie useful)

The timeline is plumbing. The **Today queue** is the product: one list per person working
outreach, built from `Activity` + rules, ordered by how close each item is to a meeting:

1. **Replies to answer** (email or LinkedIn), oldest first. Target: answered within minutes.
2. **Meetings in the next 48h** that still need a pre-meeting text.
3. **No-shows** needing follow-up (of 3).
4. **New LinkedIn accepts** that need the video / Day 1 message.
5. **Warm prospects** with no touch in 5+ days.
6. **System alerts:** disabled webhook, logged-out LinkedIn, bounce rate over 3%, account errors.

Each item has one action (open the thread, open HubSpot, mark done). Done items log back to HubSpot.

**Validate before building:** for one week, generate this list by hand each morning from HubSpot
and Instantly. If Joseph uses it daily and it books meetings, build it as the first screen
after W7. If not, change it before writing code.

## B7. Rollout order

1. **Merge W0 + the integration workstreams** in the plan's order (W6 -> W1/W2/W3/W5 -> W4 -> W7/W8/W9).
2. **Add Calendly** (new workstream: webhook + signature, `CRM_MEETING` activities, deal stage).
3. **Rules engine + Today queue** (read-only suggestions first).
4. **Cross-channel stop actions** (pause in Instantly / Aimfox), behind a human confirmation,
   only after the unverified behaviors in B4 are tested on test leads.
5. **Scorecard** (W8 metrics) replaces the manual Notion counts.

## B8. Answers to the integration plan's open questions (section 8)

| # | Question | Answer (2026-11-29) |
|---|---|---|
| 1 | Does Hypergrowth include API v2 and webhooks? | Yes. Webhooks need Hypergrowth or above (sources in B4). |
| 2 | HubSpot OAuth or private app? | Static-auth private app on HubSpot's new developer platform (new legacy private apps can't be created). Keep OAuth only if we add token refresh. Jerry decides. |
| 3 | Aimfox events and signing? | No signing. Auth header only; dedupe on `id`; events in B4. Confirm on Aimfox's own docs. |
| 4 | Is a 15-minute sync enough? | Yes for pull reconciliation, because replies and bookings arrive by webhook in near real time. |
| 5 | Second approver? | Still open. Joseph or Jerry adds `human-approved`; Jerry should approve PRs Joseph prompted. |
