import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import { domains, mailboxes } from '../db/schema';
import { createDomainSchema, updateDomainSchema, idParamSchema } from '../lib/schemas';
import { ok, err } from '../lib/response';
import type { Env } from '../types';

const app = new Hono<{ Bindings: Env }>();

// List all domains
app.get('/', async (c) => {
  const db = drizzle(c.env.DB);
  const result = await db.select().from(domains).all();
  return ok(c, result);
});

// Add a domain
app.post('/', validate('json', createDomainSchema), async (c) => {
  const { domain } = c.req.valid('json');
  const db = drizzle(c.env.DB);

  const [existing] = await db.select().from(domains).where(eq(domains.domain, domain));
  if (existing) return err(c, 'Domain already exists', 400);

  const [result] = await db.insert(domains).values({ domain }).returning();
  return ok(c, result, 201);
});

// Update domain status
app.patch('/:id', validate('param', idParamSchema), validate('json', updateDomainSchema), async (c) => {
  const { id } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = drizzle(c.env.DB);

  const [result] = await db.update(domains)
    .set({ active: body.active })
    .where(eq(domains.id, id))
    .returning();

  if (!result) return err(c, 'Domain not found', 404);
  return ok(c, result);
});

// Delete a domain (fails if mailboxes still reference it)
app.delete('/:id', validate('param', idParamSchema), async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB);

  const linked = await db.select({ id: mailboxes.id }).from(mailboxes).where(eq(mailboxes.domainId, id)).limit(1);
  if (linked.length > 0) {
    return err(c, 'Cannot delete domain with existing mailboxes. Delete mailboxes first.', 400);
  }

  const [result] = await db.delete(domains).where(eq(domains.id, id)).returning();
  if (!result) return err(c, 'Domain not found', 404);
  return ok(c, null);
});

export default app;
