import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { drizzle } from 'drizzle-orm/d1';
import { eq, and } from 'drizzle-orm';
import { messages, attachments } from '../db/schema';
import { idParamSchema, messageIdParamSchema } from '../lib/schemas';
import { ok, err } from '../lib/response';
import type { Env } from '../types';

function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, '_');
}

const app = new Hono<{ Bindings: Env }>();

// Get message detail
app.get('/:id', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  const [message] = await db.select().from(messages).where(eq(messages.id, id));
  if (!message) return err(c, 'Message not found', 404);

  // Mark as read
  if (!message.read) {
    await db.update(messages).set({ read: true }).where(eq(messages.id, id));
  }

  const atts = await db.select({
    id: attachments.id,
    filename: attachments.filename,
    contentType: attachments.contentType,
    size: attachments.size,
  }).from(attachments).where(eq(attachments.messageId, id));

  return ok(c, {
    message: { ...message, read: true },
    attachments: atts,
  });
});

// Download attachment
app.get('/:messageId/attachments/:attachmentId', validate('param', messageIdParamSchema), async (c) => {
  const { messageId, attachmentId } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  const [att] = await db.select().from(attachments).where(
    and(eq(attachments.id, attachmentId), eq(attachments.messageId, messageId))
  );
  if (!att) return err(c, 'Attachment not found', 404);

  const object = await c.env.R2.get(att.r2Key);
  if (!object) return err(c, 'File not found in storage', 404);

  const safeFilename = sanitizeFilename(att.filename);
  return new Response(object.body, {
    headers: {
      'Content-Type': att.contentType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Content-Length': att.size.toString(),
    },
  });
});

// Delete a message
app.delete('/:id', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  // Delete attachments from R2
  const atts = await db.select().from(attachments).where(eq(attachments.messageId, id));
  if (atts.length > 0) {
    await c.env.R2.delete(atts.map(a => a.r2Key));
    await db.delete(attachments).where(eq(attachments.messageId, id));
  }

  const [result] = await db.delete(messages).where(eq(messages.id, id)).returning();
  if (!result) return err(c, 'Message not found', 404);

  return ok(c, null);
});

export default app;
