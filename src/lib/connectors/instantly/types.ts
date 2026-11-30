import { z } from "zod";

// All fields optional so a schema mismatch doesn't kill the whole response.
// .passthrough() keeps unknown fields the API returns.

export const CampaignSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  status: z.unknown().optional(),
  campaign_schedule: z.unknown().optional(),
  daily_limit: z.number().optional(),
  timestamp_created: z.string().optional(),
  timestamp_updated: z.string().optional(),
  email_list: z.array(z.string()).optional(),
}).passthrough();

export const CampaignAnalyticsSchema = z.object({
  campaign_id: z.string().optional(),
  campaign_status: z.unknown().optional(),
  leads_count: z.number().optional(),
  contacted_count: z.number().optional(),
  emails_sent_count: z.number().optional(),
  new_leads_contacted_count: z.number().optional(),
  open_count: z.number().optional(),
  open_count_unique: z.number().optional(),
  reply_count: z.number().optional(),
  reply_count_unique: z.number().optional(),
  reply_count_automatic: z.number().optional(),
  reply_count_automatic_unique: z.number().optional(),
  link_click_count: z.number().optional(),
  bounced_count: z.number().optional(),
  unsubscribed_count: z.number().optional(),
  completed_count: z.number().optional(),
  total_opportunities: z.number().optional(),
  total_opportunity_value: z.number().optional(),
}).passthrough();

/**
 * Instantly account status: 1=active, 2=paused, 3=error, -1/-2/-3=failures
 * warmup_status: 0=off, 1=active, -1=error, -2=paused, -3=disabled
 * Source: https://developer.instantly.ai/api-reference/account/list-account (2026-11-30)
 */
export const AccountSchema = z.object({
  email: z.string().optional(),
  status: z.number().optional(),
  warmup_status: z.number().optional(),
  daily_limit: z.number().nullable().optional(),
  provider_code: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
}).passthrough();

export const DailyAnalyticsSchema = z.object({
  date: z.string().optional(),
  sent: z.number().optional(),
  contacted: z.number().optional(),
  new_leads_contacted: z.number().optional(),
  bounced: z.number().optional(),
  replies: z.number().optional(),
  unique_replies: z.number().optional(),
  replies_automatic: z.number().optional(),
  unique_replies_automatic: z.number().optional(),
  opportunities: z.number().optional(),
  unique_opportunities: z.number().optional(),
}).passthrough();

export type DailyAnalytics = z.infer<typeof DailyAnalyticsSchema>;

export const EmailSchema = z.object({
  id: z.string().optional(),
  from_address_email: z.string().optional(),
  to_address_email_list: z.unknown().optional(),
  subject: z.string().optional(),
  timestamp_email: z.string().optional(),
  ue_type: z.unknown().optional(),
  is_auto_reply: z.unknown().optional(),
  i_status: z.unknown().optional(),
  thread_id: z.string().optional(),
}).passthrough();

export const LeadSchema = z.object({
  id: z.string().optional(),
  email: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  company_name: z.string().optional(),
  campaign_id: z.string().optional(),
  lead_status: z.unknown().optional(),
}).passthrough();

/**
 * Sending status response from GET /api/v2/campaigns/{id}/sending-status?with_ai_summary=true
 * Source: https://developer.instantly.ai/api-reference/campaign/get-campaign-sending-status
 * Verified: 2026-11-30
 */
export const SendingStatusSummarySchema = z.object({
  status: z.string().nullable().optional(),
  status_message: z.string().nullable().optional(),
  issue_started_at: z.string().nullable().optional(),
  last_healthy_send_at: z.string().nullable().optional(),
  ai_summary: z.string().nullable().optional(),
}).passthrough();

export const SendingStatusResponseSchema = z.object({
  diagnostics: z.unknown().nullable().optional(),
  summary: SendingStatusSummarySchema.nullable().optional(),
}).passthrough();

export type SendingStatusResponse = z.infer<typeof SendingStatusResponseSchema>;

/**
 * Richer email schema for the inbox view (received emails, threads).
 * Includes body, eaccount, campaign_id, lead, and other fields needed
 * for the reply flow.
 * Source: https://developer.instantly.ai/api-reference/email/list-email (2026-11-30)
 */
export const ReceivedEmailSchema = z.object({
  id: z.string(),
  timestamp_created: z.string().nullable().optional(),
  timestamp_email: z.string().nullable().optional(),
  message_id: z.string().nullable().optional(),
  subject: z.string().nullable().optional(),
  from_address_email: z.string().nullable().optional(),
  to_address_email_list: z.unknown().optional(),
  body: z.object({
    text: z.string().nullable().optional(),
    html: z.string().nullable().optional(),
  }).nullable().optional(),
  campaign_id: z.string().nullable().optional(),
  lead: z.string().nullable().optional(),
  eaccount: z.string().nullable().optional(),
  ue_type: z.number().nullable().optional(),
  thread_id: z.string().nullable().optional(),
  i_status: z.number().nullable().optional(),
  is_auto_reply: z.unknown().optional(),
  attachment_json: z.unknown().nullable().optional(),
}).passthrough();

export type ReceivedEmail = z.infer<typeof ReceivedEmailSchema>;

/**
 * Request body for POST /api/v2/emails/reply
 * Source: https://developer.instantly.ai/api-reference/email/reply-to-an-email (2026-11-30)
 */
export const ReplyRequestSchema = z.object({
  reply_to_uuid: z.string(),
  eaccount: z.string(),
  subject: z.string(),
  body: z.object({
    html: z.string(),
  }),
  cc_address_email_list: z.string().optional(),
});

export type ReplyRequest = z.infer<typeof ReplyRequestSchema>;

/**
 * Per-step, per-variant analytics from GET /api/v2/campaigns/analytics/steps
 * Source: https://developer.instantly.ai/api-reference/campaign/get-campaign-steps-analytics
 * Verified: 2026-11-30
 */
export const CampaignStepAnalyticsSchema = z.object({
  step: z.string().nullable().optional(),
  variant: z.string().nullable().optional(),
  sent: z.number().optional(),
  opened: z.number().optional(),
  unique_opened: z.number().optional(),
  replies: z.number().optional(),
  unique_replies: z.number().optional(),
  replies_automatic: z.number().optional(),
  unique_replies_automatic: z.number().optional(),
  clicks: z.number().optional(),
  unique_clicks: z.number().optional(),
  opportunities: z.number().optional(),
  unique_opportunities: z.number().optional(),
}).passthrough();

export type CampaignStepAnalytics = z.infer<typeof CampaignStepAnalyticsSchema>;

/**
 * Per-account, per-day analytics from GET /api/v2/accounts/analytics/daily
 * Source: https://developer.instantly.ai/api-reference/account/get-daily-account-analytics
 * Verified: 2026-11-30
 */
export const AccountDailyAnalyticsSchema = z.object({
  date: z.string().optional(),
  email_account: z.string().optional(),
  sent: z.number().optional(),
  bounced: z.number().optional(),
  contacted: z.number().optional(),
  new_leads_contacted: z.number().optional(),
  opened: z.number().optional(),
  unique_opened: z.number().optional(),
  replies: z.number().optional(),
  unique_replies: z.number().optional(),
  replies_automatic: z.number().optional(),
  unique_replies_automatic: z.number().optional(),
  clicks: z.number().optional(),
  unique_clicks: z.number().optional(),
}).passthrough();

export type AccountDailyAnalytics = z.infer<typeof AccountDailyAnalyticsSchema>;

/**
 * Warmup aggregate data per account from POST /api/v2/accounts/warmup-analytics
 * Source: https://developer.instantly.ai/api-reference/account/get-warmup-analytics
 * Verified: 2026-11-30
 */
export const WarmupAggregateSchema = z.object({
  sent: z.number().optional(),
  received: z.number().optional(),
  landed_inbox: z.number().optional(),
  landed_spam: z.number().optional(),
  health_score_label: z.string().optional(),
  health_score: z.number().optional(),
}).passthrough();

export type WarmupAggregate = z.infer<typeof WarmupAggregateSchema>;

/**
 * Full warmup analytics response shape.
 * email_date_data is per-email per-day; aggregate_data is per-email totals.
 */
export const WarmupAnalyticsResponseSchema = z.object({
  email_date_data: z.record(z.string(), z.record(z.string(), z.object({
    sent: z.number().optional(),
    landed_inbox: z.number().optional(),
    landed_spam: z.number().optional(),
    received: z.number().optional(),
  }).passthrough())).optional(),
  aggregate_data: z.record(z.string(), WarmupAggregateSchema).optional(),
}).passthrough();

export type WarmupAnalyticsResponse = z.infer<typeof WarmupAnalyticsResponseSchema>;

export type Campaign = z.infer<typeof CampaignSchema>;
export type CampaignAnalytics = z.infer<typeof CampaignAnalyticsSchema>;
export type Account = z.infer<typeof AccountSchema>;
export type Email = z.infer<typeof EmailSchema>;
export type Lead = z.infer<typeof LeadSchema>;
