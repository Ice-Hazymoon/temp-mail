import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { drizzle } from 'drizzle-orm/d1';
import { eq, gt, desc } from 'drizzle-orm';
import { mailboxes, domains, messages, attachments } from '../db/schema';
import { generateAddress, getExpiresAt } from '../lib/utils';
import { createMailboxSchema, idParamSchema } from '../lib/schemas';
import { ok, err } from '../lib/response';
import type { Env } from '../types';

const MAX_TTL_HOURS = 7 * 24;

const app = new Hono<{ Bindings: Env }>();

// List all active (non-expired) mailboxes
app.get('/', async (c) => {
  const db = drizzle(c.env.DB);
  const now = new Date().toISOString();
  const result = await db.select()
    .from(mailboxes)
    .where(gt(mailboxes.expiresAt, now))
    .all();
  return ok(c, result);
});

// Create a new temporary mailbox
app.post('/', validate('json', createMailboxSchema), async (c) => {
  const body = c.req.valid('json');
  const db = drizzle(c.env.DB);

  // Get domain
  let domainId = body.domainId;
  if (!domainId) {
    const [first] = await db.select().from(domains).where(eq(domains.active, true)).limit(1);
    if (!first) return err(c, 'No active domain available', 400);
    domainId = first.id;
  }

  const [domain] = await db.select().from(domains).where(eq(domains.id, domainId));
  if (!domain) return err(c, 'Domain not found', 404);

  const localPart = body.address || generateAddress();
  const address = `${localPart}@${domain.domain}`;

  // Check address uniqueness
  const [existing] = await db.select().from(mailboxes).where(eq(mailboxes.address, address));
  if (existing) return err(c, 'Mailbox address already exists', 400);

  // Calculate expiry
  let expiresAt: string;
  if (body.expiresAt) {
    const requested = new Date(body.expiresAt);
    const maxDate = new Date();
    maxDate.setHours(maxDate.getHours() + MAX_TTL_HOURS);
    if (requested > maxDate) {
      return err(c, 'expiresAt cannot exceed 7 days from now', 400);
    }
    if (requested <= new Date()) {
      return err(c, 'expiresAt must be in the future', 400);
    }
    expiresAt = requested.toISOString();
  } else {
    expiresAt = getExpiresAt(body.ttlHours ?? 24);
  }

  const [result] = await db.insert(mailboxes).values({
    address,
    domainId,
    expiresAt,
  }).returning();

  return ok(c, result, 201);
});

// Get mailbox details
app.get('/:id', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  const [mailbox] = await db.select().from(mailboxes).where(eq(mailboxes.id, id));
  if (!mailbox) return err(c, 'Mailbox not found', 404);

  const expired = new Date(mailbox.expiresAt) < new Date();
  return ok(c, { ...mailbox, expired });
});

// Get inbox (messages for a mailbox)
app.get('/:id/messages', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  const [mailbox] = await db.select().from(mailboxes).where(eq(mailboxes.id, id));
  if (!mailbox) return err(c, 'Mailbox not found', 404);

  const result = await db.select({
    id: messages.id,
    fromAddress: messages.fromAddress,
    fromName: messages.fromName,
    subject: messages.subject,
    read: messages.read,
    receivedAt: messages.receivedAt,
    rawSize: messages.rawSize,
  })
    .from(messages)
    .where(eq(messages.mailboxId, id))
    .orderBy(desc(messages.receivedAt))
    .all();

  return ok(c, result);
});

// Delete a mailbox and its messages
app.delete('/:id', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  // Collect all R2 keys to delete
  const msgIds = await db.select({ id: messages.id }).from(messages).where(eq(messages.mailboxId, id));
  if (msgIds.length > 0) {
    const messageIdList = msgIds.map(m => m.id);
    const atts = await db.select({ r2Key: attachments.r2Key, messageId: attachments.messageId })
      .from(attachments)
      .all();
    const keysToDelete = atts.filter(a => messageIdList.includes(a.messageId)).map(a => a.r2Key);

    // Batch delete from R2
    if (keysToDelete.length > 0) {
      for (let i = 0; i < keysToDelete.length; i += 1000) {
        await c.env.R2.delete(keysToDelete.slice(i, i + 1000));
      }
    }

    // Delete DB records
    for (const msgId of messageIdList) {
      await db.delete(attachments).where(eq(attachments.messageId, msgId));
    }
    await db.delete(messages).where(eq(messages.mailboxId, id));
  }

  const [result] = await db.delete(mailboxes).where(eq(mailboxes.id, id)).returning();
  if (!result) return err(c, 'Mailbox not found', 404);

  return ok(c, null);
});

export default app;
