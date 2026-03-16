import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src/index';
import { applyMigrations } from './setup';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

beforeAll(async () => {
  await applyMigrations();
});

async function api(path: string, options?: RequestInit) {
  const req = new IncomingRequest(`http://localhost${path}`, options);
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function json(body: object) {
  return { method: 'POST' as const, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

// === Health ===

describe('Health', () => {
  it('GET / returns ok', async () => {
    const res = await api('/');
    expect(res.status).toBe(200);
    const { success, data } = await res.json() as any;
    expect(success).toBe(true);
    expect(data.service).toBe('temp-mail');
  });
});

// === Domains ===

describe('Domains API', () => {
  let domainId: number;

  it('POST /api/domains creates a domain', async () => {
    const res = await api('/api/domains', json({ domain: 'test.example.com' }));
    expect(res.status).toBe(201);
    const { success, data } = await res.json() as any;
    expect(success).toBe(true);
    expect(data.domain).toBe('test.example.com');
    domainId = data.id;
  });

  it('POST /api/domains rejects duplicate', async () => {
    const res = await api('/api/domains', json({ domain: 'test.example.com' }));
    expect(res.status).toBe(400);
    const { success, error } = await res.json() as any;
    expect(success).toBe(false);
    expect(error.message).toContain('already exists');
  });

  it('POST /api/domains rejects invalid domain', async () => {
    const res = await api('/api/domains', json({ domain: 'not a domain!' }));
    expect(res.status).toBe(400);
  });

  it('POST /api/domains rejects empty body', async () => {
    const res = await api('/api/domains', json({}));
    expect(res.status).toBe(400);
  });

  it('GET /api/domains lists domains', async () => {
    const res = await api('/api/domains');
    expect(res.status).toBe(200);
    const { data } = await res.json() as any;
    expect(data.length).toBeGreaterThanOrEqual(1);
  });

  it('PATCH /api/domains/:id updates domain', async () => {
    const res = await api(`/api/domains/${domainId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(res.status).toBe(200);
    const { data } = await res.json() as any;
    expect(data.active).toBe(false);

    // Re-enable for subsequent tests
    await api(`/api/domains/${domainId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: true }),
    });
  });

  it('PATCH /api/domains/:id rejects non-numeric id', async () => {
    const res = await api('/api/domains/abc', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(res.status).toBe(400);
  });
});

// === Mailboxes ===

describe('Mailboxes API', () => {
  let domainId: number;
  let mailboxId: number;

  beforeAll(async () => {
    const res = await api('/api/domains', json({ domain: 'mail.example.com' }));
    const { data } = await res.json() as any;
    domainId = data.id;
  });

  it('POST creates a mailbox with ttlHours', async () => {
    const res = await api('/api/mailboxes', json({ domainId, address: 'testuser', ttlHours: 1 }));
    expect(res.status).toBe(201);
    const { data } = await res.json() as any;
    expect(data.address).toBe('testuser@mail.example.com');
    mailboxId = data.id;
  });

  it('POST creates with expiresAt', async () => {
    const future = new Date();
    future.setDate(future.getDate() + 3);
    const res = await api('/api/mailboxes', json({ domainId, address: 'exptest', expiresAt: future.toISOString() }));
    expect(res.status).toBe(201);
    const { data } = await res.json() as any;
    expect(data.address).toBe('exptest@mail.example.com');
  });

  it('POST rejects expiresAt > 7 days', async () => {
    const tooFar = new Date();
    tooFar.setDate(tooFar.getDate() + 8);
    const res = await api('/api/mailboxes', json({ domainId, address: 'toolong', expiresAt: tooFar.toISOString() }));
    expect(res.status).toBe(400);
    const { error } = await res.json() as any;
    expect(error.message).toContain('7 days');
  });

  it('POST rejects expiresAt in the past', async () => {
    const past = new Date('2020-01-01T00:00:00.000Z');
    const res = await api('/api/mailboxes', json({ domainId, address: 'pastexp', expiresAt: past.toISOString() }));
    expect(res.status).toBe(400);
    const { error } = await res.json() as any;
    expect(error.message).toContain('future');
  });

  it('POST rejects both ttlHours and expiresAt', async () => {
    const future = new Date();
    future.setDate(future.getDate() + 1);
    const res = await api('/api/mailboxes', json({ domainId, address: 'both', ttlHours: 1, expiresAt: future.toISOString() }));
    expect(res.status).toBe(400);
  });

  it('POST rejects ttlHours > 168', async () => {
    const res = await api('/api/mailboxes', json({ domainId, address: 'capped', ttlHours: 999 }));
    expect(res.status).toBe(400);
  });

  it('POST rejects ttlHours < 1', async () => {
    const res = await api('/api/mailboxes', json({ domainId, address: 'neg', ttlHours: 0 }));
    expect(res.status).toBe(400);
  });

  it('POST rejects duplicate address', async () => {
    const res = await api('/api/mailboxes', json({ domainId, address: 'testuser' }));
    expect(res.status).toBe(400);
    const { error } = await res.json() as any;
    expect(error.message).toContain('already exists');
  });

  it('POST rejects invalid address chars', async () => {
    const res = await api('/api/mailboxes', json({ domainId, address: 'bad address!' }));
    expect(res.status).toBe(400);
  });

  it('GET /api/mailboxes lists active', async () => {
    const res = await api('/api/mailboxes');
    expect(res.status).toBe(200);
    const { data } = await res.json() as any;
    expect(data.length).toBeGreaterThanOrEqual(1);
  });

  it('GET /api/mailboxes/:id returns details with expired flag', async () => {
    const res = await api(`/api/mailboxes/${mailboxId}`);
    expect(res.status).toBe(200);
    const { data } = await res.json() as any;
    expect(data.address).toBe('testuser@mail.example.com');
    expect(data.expired).toBe(false);
  });

  it('GET /api/mailboxes/:id/messages returns empty inbox', async () => {
    const res = await api(`/api/mailboxes/${mailboxId}/messages`);
    expect(res.status).toBe(200);
    const { data } = await res.json() as any;
    expect(data).toEqual([]);
  });

  it('DELETE removes mailbox', async () => {
    const createRes = await api('/api/mailboxes', json({ domainId, address: 'todelete' }));
    const { data: mb } = await createRes.json() as any;

    const res = await api(`/api/mailboxes/${mb.id}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    const { success } = await res.json() as any;
    expect(success).toBe(true);
  });
});

// === Messages ===

describe('Messages API', () => {
  it('GET /api/messages/:id returns 404 for missing', async () => {
    const res = await api('/api/messages/99999');
    expect(res.status).toBe(404);
    const { success, error } = await res.json() as any;
    expect(success).toBe(false);
    expect(error.message).toBeDefined();
  });

  it('GET /api/messages/:mid/attachments/:aid returns 404 for wrong combo', async () => {
    const res = await api('/api/messages/99999/attachments/1');
    expect(res.status).toBe(404);
  });

  it('rejects non-numeric id params', async () => {
    const res = await api('/api/messages/abc');
    expect(res.status).toBe(400);
  });
});

// === Domain deletion with FK constraint ===

describe('Domain FK constraint', () => {
  it('DELETE /api/domains/:id rejects if mailboxes exist', async () => {
    // Create domain + mailbox
    const dRes = await api('/api/domains', json({ domain: 'fktest.example.com' }));
    const { data: domain } = await dRes.json() as any;

    await api('/api/mailboxes', json({ domainId: domain.id, address: 'fk1' }));

    // Try to delete domain
    const res = await api(`/api/domains/${domain.id}`, { method: 'DELETE' });
    expect(res.status).toBe(400);
    const { error } = await res.json() as any;
    expect(error.message).toContain('mailboxes');
  });
});
