import { readFileSync } from 'node:fs';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(readFileSync(new URL('../lib/schema.sql', import.meta.url), 'utf8'));
await client.query(readFileSync(new URL('../lib/upgrade-tees.sql', import.meta.url), 'utf8'));
await client.query(readFileSync(new URL('../lib/upgrade-match-entries.sql', import.meta.url), 'utf8'));
await client.query(readFileSync(new URL('../lib/upgrade-score-authors.sql', import.meta.url), 'utf8'));
await client.query(readFileSync(new URL('../lib/upgrade-player-tee.sql', import.meta.url), 'utf8'));
await client.end();
console.log('Database schema is up to date');
