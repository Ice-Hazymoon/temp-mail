import { env } from 'cloudflare:test';

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS \`domains\` (
  \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  \`domain\` text NOT NULL,
  \`active\` integer DEFAULT true NOT NULL,
  \`created_at\` text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS \`domains_domain_unique\` ON \`domains\` (\`domain\`);
CREATE TABLE IF NOT EXISTS \`mailboxes\` (
  \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  \`address\` text NOT NULL,
  \`domain_id\` integer NOT NULL,
  \`expires_at\` text NOT NULL,
  \`created_at\` text NOT NULL,
  FOREIGN KEY (\`domain_id\`) REFERENCES \`domains\`(\`id\`) ON UPDATE no action ON DELETE no action
);
CREATE UNIQUE INDEX IF NOT EXISTS \`mailboxes_address_unique\` ON \`mailboxes\` (\`address\`);
CREATE TABLE IF NOT EXISTS \`messages\` (
  \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  \`mailbox_id\` integer NOT NULL,
  \`message_id\` text,
  \`from_address\` text NOT NULL,
  \`from_name\` text,
  \`to_address\` text NOT NULL,
  \`subject\` text DEFAULT '(no subject)' NOT NULL,
  \`text_body\` text,
  \`html_body\` text,
  \`raw_size\` integer,
  \`read\` integer DEFAULT false NOT NULL,
  \`received_at\` text NOT NULL,
  FOREIGN KEY (\`mailbox_id\`) REFERENCES \`mailboxes\`(\`id\`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS \`attachments\` (
  \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  \`message_id\` integer NOT NULL,
  \`filename\` text NOT NULL,
  \`content_type\` text NOT NULL,
  \`size\` integer NOT NULL,
  \`r2_key\` text NOT NULL,
  \`created_at\` text NOT NULL,
  FOREIGN KEY (\`message_id\`) REFERENCES \`messages\`(\`id\`) ON UPDATE no action ON DELETE no action
);
`;

export async function applyMigrations() {
  const statements = MIGRATION_SQL
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  for (const sql of statements) {
    await env.DB.prepare(sql).run();
  }
}
