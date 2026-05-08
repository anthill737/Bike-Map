import { spawn } from 'child_process';
import fs from 'fs';

// Try process.env first, then fall back to .env.local
let token = process.env.VERCEL_TOKEN;
if (!token) {
  try {
    const raw = fs.readFileSync('.env.local', 'utf8');
    const match = raw.match(/^VERCEL_TOKEN\s*=\s*(.+)$/m);
    if (match) token = match[1].trim().replace(/^['"]|['"]$/g, '');
  } catch {
    // no .env.local
  }
}

if (!token) {
  console.error('VERCEL_TOKEN not set and not found in .env.local');
  process.exit(1);
}

console.log('Token found, length:', token.length, 'prefix:', token.substring(0, 4));

const child = spawn(
  process.execPath,
  ['node_modules/vercel/dist/index.js', '--prod', '--yes', '--token', token],
  { stdio: 'inherit', env: { ...process.env } }
);

child.on('exit', (code) => process.exit(code ?? 0));
