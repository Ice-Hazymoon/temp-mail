# Temp Mail

A disposable email service built on Cloudflare's edge infrastructure. Create temporary mailboxes, receive real emails, and auto-cleanup expired data — all running as a single Cloudflare Worker.

## Features

- **Generate temporary mailboxes** with configurable expiry (up to 7 days)
- **Receive real emails** via Cloudflare Email Routing (catch-all → Worker)
- **View inbox & message details** including HTML/text bodies
- **Attachment handling** — parsed, stored in R2, downloadable via API
- **Multi-domain support** — manage multiple domains from one deployment
- **Auto-cleanup** — daily cron purges expired mailboxes, messages, and R2 objects
- **Validated API** — all inputs validated with Zod, consistent JSON responses

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | [Cloudflare Workers](https://workers.cloudflare.com/) |
| Framework | [Hono](https://hono.dev/) |
| Database | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite) |
| Storage | [Cloudflare R2](https://developers.cloudflare.com/r2/) (attachments) |
| Email | [Cloudflare Email Routing](https://developers.cloudflare.com/email-routing/) |
| ORM | [Drizzle ORM](https://orm.drizzle.team/) |
| Validation | [Zod](https://zod.dev/) + [@hono/zod-validator](https://github.com/honojs/middleware) |
| Testing | [Vitest](https://vitest.dev/) + [@cloudflare/vitest-pool-workers](https://developers.cloudflare.com/workers/testing/vitest-integration/) |

## API

All responses follow a unified format:

```json
// Success
{ "success": true, "data": { ... } }

// Error
{ "success": false, "error": { "message": "..." } }
```

### Domains

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/domains` | List all domains |
| `POST` | `/api/domains` | Add a domain |
| `PATCH` | `/api/domains/:id` | Enable/disable a domain |
| `DELETE` | `/api/domains/:id` | Remove a domain (no linked mailboxes) |

### Mailboxes

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/mailboxes` | List active (non-expired) mailboxes |
| `POST` | `/api/mailboxes` | Create a temporary mailbox |
| `GET` | `/api/mailboxes/:id` | Get mailbox details |
| `GET` | `/api/mailboxes/:id/messages` | List inbox (newest first) |
| `DELETE` | `/api/mailboxes/:id` | Delete mailbox + messages + attachments |

**Create mailbox options:**

```json
{
  "domainId": 1,              // optional, defaults to first active domain
  "address": "myname",        // optional, auto-generated if omitted
  "ttlHours": 24,             // optional, 1–168 (max 7 days), default 24
  "expiresAt": "2025-01-01T..." // optional, alternative to ttlHours
}
```

### Messages

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/messages/:id` | Get message detail (marks as read) |
| `GET` | `/api/messages/:id/attachments/:aid` | Download attachment |
| `DELETE` | `/api/messages/:id` | Delete message + attachments |

## Setup

### Prerequisites

- [Bun](https://bun.sh/) (or Node.js 18+)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) (`npm i -g wrangler`)
- A Cloudflare account with a domain configured for Email Routing

### 1. Clone & Install

```bash
git clone <repo-url>
cd temp-mail
bun install
```

### 2. Create Cloudflare Resources

```bash
# Create D1 database
wrangler d1 create temp-mail-db

# Create R2 bucket
wrangler r2 bucket create temp-mail-attachments
```

### 3. Configure

Update `wrangler.json` with your D1 database ID:

```json
{
  "d1_databases": [{
    "binding": "DB",
    "database_name": "temp-mail-db",
    "database_id": "<YOUR_DATABASE_ID>",
    "migrations_dir": "drizzle"
  }]
}
```

### 4. Run Migrations

```bash
# Generate migrations (if schema changed)
bun run db:generate

# Apply to remote D1
bun run db:migrate:remote
```

### 5. Deploy

```bash
bun run deploy
```

### 6. Configure Email Routing

1. Go to Cloudflare Dashboard → your domain → Email → Email Routing
2. Under **Email Workers** tab, verify `temp-mail` worker appears
3. Under **Routing Rules** tab, edit the **Catch-All** rule:
   - Action: **Send to Worker**
   - Target: **temp-mail**
   - Enable the toggle

### 7. Add Your Domain via API

```bash
curl -X POST https://your-worker.workers.dev/api/domains \
  -H 'Content-Type: application/json' \
  -d '{"domain":"yourdomain.com"}'
```

## Development

```bash
# Start local dev server
bun run dev

# Run tests
bun run test

# Run tests in watch mode
bun run test:watch
```

## Project Structure

```
src/
├── index.ts              # Worker entry (fetch + email + cron handlers)
├── email-handler.ts      # Email parsing (postal-mime) → D1/R2
├── cron-cleanup.ts       # Daily cleanup of expired mailboxes
├── types.ts              # Env bindings type
├── db/
│   └── schema.ts         # Drizzle schema (domains, mailboxes, messages, attachments)
├── routes/
│   ├── domains.ts        # Domain CRUD
│   ├── mailboxes.ts      # Mailbox CRUD + inbox
│   └── messages.ts       # Message detail + attachment download
└── lib/
    ├── schemas.ts         # Zod validation schemas
    ├── validate.ts        # Hono Zod validator wrapper
    ├── response.ts        # Unified response helpers
    └── utils.ts           # Address generation, expiry helpers
```

## License

MIT
