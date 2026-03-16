import { z } from 'zod';

// === Domain schemas ===

export const createDomainSchema = z.object({
  domain: z.string().min(1).regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, 'Invalid domain format'),
});

export const updateDomainSchema = z.object({
  active: z.boolean(),
});

// === Mailbox schemas ===

const MAX_TTL_HOURS = 7 * 24; // 7 days

export const createMailboxSchema = z.object({
  domainId: z.number().int().positive().optional(),
  address: z.string().min(1).max(64).regex(/^[a-z0-9._-]+$/i, 'Invalid local part').optional(),
  ttlHours: z.number().min(1).max(MAX_TTL_HOURS).optional(),
  expiresAt: z.string().datetime().optional(),
}).refine(
  (data) => !(data.ttlHours && data.expiresAt),
  { message: 'Cannot specify both ttlHours and expiresAt' },
);

// === Param schemas ===

export const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID must be a number').transform(Number),
});

export const messageIdParamSchema = z.object({
  messageId: z.string().regex(/^\d+$/, 'ID must be a number').transform(Number),
  attachmentId: z.string().regex(/^\d+$/, 'ID must be a number').transform(Number),
});
