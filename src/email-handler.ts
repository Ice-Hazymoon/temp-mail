import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import PostalMime from 'postal-mime';
import { mailboxes, messages, attachments } from './db/schema';
import type { Env } from './types';

export async function handleEmail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  const db = drizzle(env.DB);
  const toAddress = message.to.toLowerCase();

  // Find matching mailbox
  const [mailbox] = await db.select()
    .from(mailboxes)
    .where(eq(mailboxes.address, toAddress));

  if (!mailbox) {
    // No mailbox found, reject
    message.setReject('Address not found');
    return;
  }

  // Check if mailbox is expired
  if (new Date(mailbox.expiresAt) < new Date()) {
    message.setReject('Mailbox expired');
    return;
  }

  // Read raw email
  const rawEmail = await new Response(message.raw).arrayBuffer();
  const rawSize = rawEmail.byteLength;

  // Parse email with postal-mime
  const parser = new PostalMime();
  const parsed = await parser.parse(rawEmail);

  // Extract sender info
  const fromAddress = parsed.from?.address || message.from;
  const fromName = parsed.from?.name || null;

  // Store message
  const [msg] = await db.insert(messages).values({
    mailboxId: mailbox.id,
    messageId: parsed.messageId || null,
    fromAddress,
    fromName,
    toAddress,
    subject: parsed.subject || '(no subject)',
    textBody: parsed.text || null,
    htmlBody: parsed.html || null,
    rawSize,
  }).returning();

  // Store attachments in R2
  if (parsed.attachments && parsed.attachments.length > 0) {
    for (let i = 0; i < parsed.attachments.length; i++) {
      const att = parsed.attachments[i];
      const filename = att.filename || 'unnamed';
      const r2Key = `attachments/${msg.id}/${i}-${filename}`;
      await env.R2.put(r2Key, att.content, {
        httpMetadata: { contentType: att.mimeType },
      });

      await db.insert(attachments).values({
        messageId: msg.id,
        filename,
        contentType: att.mimeType,
        size: att.content.byteLength,
        r2Key,
      });
    }
  }
}
