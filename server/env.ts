// Loads ./.env into process.env for `npm run dev` / `npm start` (Docker Compose passes variables itself).
// Imported first by server/index.ts: modules such as ivr.ts read their keys when they load.
// Variables already set in the environment always win.
import fs from 'node:fs';
import path from 'node:path';

export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v;
  }
  return out;
}

const file = path.resolve(process.cwd(), '.env');
if (process.env.NODE_ENV !== 'test' && !process.env.VITEST && fs.existsSync(file)) {
  const vars = parseDotEnv(fs.readFileSync(file, 'utf8'));
  let n = 0;
  for (const [k, v] of Object.entries(vars)) {
    if (process.env[k] === undefined && v !== '') {
      process.env[k] = v;
      n++;
    }
  }
  if (n) console.log(`[env] loaded ${n} setting${n === 1 ? '' : 's'} from .env`);
}
