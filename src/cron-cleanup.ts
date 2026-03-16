import { drizzle } from 'drizzle-orm/d1';
import { lte, eq, inArray } from 'drizzle-orm';
import { mailboxes, messages, attachments } from './db/schema';
import type { Env } from './types';

const BATCH_SIZE = 500;

/** Process items in batches to avoid SQLite variable limits */
async function batchProcess<T, R>(items: T[], batchSize: number, fn: (batch: T[]) => Promise<R>): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    await fn(items.slice(i, i + batchSize));
  }
}

export async function cleanupExpiredMailboxes(env: Env): Promise<void> {
  const db = drizzle(env.DB);
  const now = new Date().toISOString();

  // Find all expired mailboxes
  const expiredMailboxes = await db.select({ id: mailboxes.id })
    .from(mailboxes)
    .where(lte(mailboxes.expiresAt, now))
    .all();

  if (expiredMailboxes.length === 0) {
    console.log('[CRON] No expired mailboxes to clean up');
    return;
  }

  const mailboxIds = expiredMailboxes.map(m => m.id);
  console.log(`[CRON] Cleaning up ${mailboxIds.length} expired mailboxes`);

  // Process mailbox batches
  await batchProcess(mailboxIds, BATCH_SIZE, async (mbBatch) => {
    // Find messages
    const msgs = await db.select({ id: messages.id })
      .from(messages)
      .where(inArray(messages.mailboxId, mbBatch))
      .all();

    if (msgs.length > 0) {
      const msgIds = msgs.map(m => m.id);

      // Find and delete attachments
      await batchProcess(msgIds, BATCH_SIZE, async (msgBatch) => {
        const atts = await db.select({ r2Key: attachments.r2Key })
          .from(attachments)
          .where(inArray(attachments.messageId, msgBatch))
          .all();

        if (atts.length > 0) {
          // Delete from R2 (max 1000 per call)
          const keys = atts.map(a => a.r2Key);
          for (let i = 0; i < keys.length; i += 1000) {
            await env.R2.delete(keys.slice(i, i + 1000));
          }
          await db.delete(attachments).where(inArray(attachments.messageId, msgBatch));
        }
      });

      // Delete messages
      await batchProcess(msgIds, BATCH_SIZE, async (msgBatch) => {
        await db.delete(messages).where(inArray(messages.id, msgBatch));
      });
    }

    // Delete mailboxes
    await db.delete(mailboxes).where(inArray(mailboxes.id, mbBatch));
  });

  console.log(`[CRON] Cleanup complete: removed ${mailboxIds.length} mailboxes`);
}
