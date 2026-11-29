import { z } from "zod";

const PropertiesSchema = z.record(z.string(), z.string().nullable());

export const HubSpotObjectSchema = z.object({
  id: z.string(),
  properties: PropertiesSchema,
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  archived: z.boolean().optional(),
}).passthrough();

export const PagingSchema = z.object({
  next: z.object({
    after: z.string(),
    link: z.string().optional(),
  }).optional(),
}).optional();

export const HubSpotListResponseSchema = z.object({
  results: z.array(HubSpotObjectSchema),
  paging: PagingSchema.optional(),
  total: z.number().optional(),
}).passthrough();

export const HubSpotSearchResponseSchema = z.object({
  results: z.array(HubSpotObjectSchema),
  total: z.number(),
  paging: PagingSchema.optional(),
}).passthrough();

export type HubSpotObject = z.infer<typeof HubSpotObjectSchema>;
export type HubSpotListResponse = z.infer<typeof HubSpotListResponseSchema>;
export type HubSpotSearchResponse = z.infer<typeof HubSpotSearchResponseSchema>;
