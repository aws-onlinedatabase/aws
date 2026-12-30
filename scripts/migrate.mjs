// Applies the migrations to every database in wrangler.jsonc: npm run db:migrate (online) or npm run db:migrate -- --local
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const where = process.argv.includes('--local') ? '--local' : '--remote';
for (const [, name] of readFileSync('wrangler.jsonc', 'utf8').matchAll(/"binding":\s*"(DB|PA_[A-Z0-9]+)"/g)) execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', name, where], { stdio: 'inherit' });
