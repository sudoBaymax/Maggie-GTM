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

// Pipeline stage schema
// Docs: https://developers.hubspot.com/docs/api/crm/pipelines (read 2026-11-30)
export const HubSpotPipelineStageSchema = z.object({
  id: z.string(),
  label: z.string(),
  displayOrder: z.number(),
  metadata: z.record(z.string(), z.string()).optional(),
}).passthrough();

export const HubSpotPipelineSchema = z.object({
  id: z.string(),
  label: z.string(),
  displayOrder: z.number(),
  stages: z.array(HubSpotPipelineStageSchema).optional(),
}).passthrough();

export const HubSpotPipelinesResponseSchema = z.object({
  results: z.array(HubSpotPipelineSchema),
}).passthrough();

export const HubSpotPipelineStagesResponseSchema = z.object({
  results: z.array(HubSpotPipelineStageSchema),
}).passthrough();

// Association schemas
// Docs: https://developers.hubspot.com/docs/api/crm/associations (read 2026-11-30)
const AssociationTypeSchema = z.object({
  category: z.string(),
  typeId: z.number(),
  label: z.string().nullable().optional(),
}).passthrough();

const AssociationToSchema = z.object({
  toObjectId: z.coerce.string(),
  associationTypes: z.array(AssociationTypeSchema),
}).passthrough();

export const AssociationResultSchema = z.object({
  from: z.object({ id: z.string() }),
  to: z.array(AssociationToSchema),
}).passthrough();

export const BatchAssociationsResponseSchema = z.object({
  results: z.array(AssociationResultSchema),
}).passthrough();

// Portal info schema (for constructing HubSpot URLs)
export const HubSpotPortalInfoSchema = z.object({
  portalId: z.number(),
}).passthrough();

export type HubSpotObject = z.infer<typeof HubSpotObjectSchema>;
export type HubSpotListResponse = z.infer<typeof HubSpotListResponseSchema>;
export type HubSpotSearchResponse = z.infer<typeof HubSpotSearchResponseSchema>;
export type HubSpotPipelineStage = z.infer<typeof HubSpotPipelineStageSchema>;
export type HubSpotPipeline = z.infer<typeof HubSpotPipelineSchema>;
export type AssociationResult = z.infer<typeof AssociationResultSchema>;
