import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import domainRoutes from './routes/domains';
import mailboxRoutes from './routes/mailboxes';
import messageRoutes from './routes/messages';
import { handleEmail } from './email-handler';
import { cleanupExpiredMailboxes } from './cron-cleanup';
import type { Env } from './types';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());
app.use('*', logger());

// Global error handler
app.onError((err, c) => {
  console.error('[ERROR]', err);
  return c.json({ success: false, error: { message: 'Internal server error' } }, 500);
});

// Health check
app.get('/', (c) => c.json({ success: true, data: { service: 'temp-mail' } }));

// API routes
app.route('/api/domains', domainRoutes);
app.route('/api/mailboxes', mailboxRoutes);
app.route('/api/messages', messageRoutes);

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    console.log(`[CRON] Running scheduled cleanup at ${new Date().toISOString()}`);
    ctx.waitUntil(cleanupExpiredMailboxes(env));
  },
  async email(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext) {
    console.log(`[EMAIL] Received email from ${message.from} to ${message.to}`);
    try {
      await handleEmail(message, env);
      console.log(`[EMAIL] Successfully processed email from ${message.from}`);
    } catch (err) {
      console.error(`[EMAIL] Error processing email:`, err);
      message.setReject(`Error processing email: ${err}`);
    }
  },
};
