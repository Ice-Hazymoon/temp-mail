# Temp Mail - Temporary Email Service

## Architecture

- **Runtime**: Cloudflare Workers
- **Framework**: Hono
- **ORM**: Drizzle ORM
- **Database**: Cloudflare D1 (SQLite)
- **Storage**: Cloudflare R2 (attachments)
- **Email**: Cloudflare Email Routing (catch-all → Worker)
- **Testing**: Vitest + @cloudflare/vitest-pool-workers

## URLs

- **API**: `https://temp-mail.porn.workers.dev` / `https://mail-api.stellar-systems-llc.com`
- **Domain**: `stellar-systems-llc.com` (email routing configured with catch-all → temp-mail worker)

## Commands

```bash
bun run dev          # Local dev server
bun run deploy       # Deploy to Cloudflare
bun run test         # Run tests
bun run db:generate  # Generate Drizzle migrations
bun run db:migrate:local   # Apply migrations locally
bun run db:migrate:remote  # Apply migrations to remote D1
```

## API Endpoints

- `GET /` — health check
- `GET/POST/PATCH/DELETE /api/domains` — domain management
- `GET/POST/DELETE /api/mailboxes` — mailbox CRUD
- `GET /api/mailboxes/:id/messages` — inbox
- `GET/DELETE /api/messages/:id` — message detail
- `GET /api/messages/:messageId/attachments/:attachmentId` — download attachment

## Key Files

- `src/index.ts` — main worker entry (fetch + email handlers)
- `src/email-handler.ts` — email parsing with postal-mime, stores to D1/R2
- `src/db/schema.ts` — Drizzle schema (domains, mailboxes, messages, attachments)
- `src/routes/` — Hono route handlers
- `test/api.test.ts` — API integration tests
