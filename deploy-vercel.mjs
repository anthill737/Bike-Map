import { spawn } from 'child_process';

const token = process.env.VERCEL_TOKEN;
if (!token) {
  console.error('VERCEL_TOKEN not set');
  process.exit(1);
}

console.log('Token length:', token.length, 'prefix:', token.substring(0, 4));

const child = spawn(
  process.execPath,
  ['node_modules/vercel/dist/index.js', '--prod', '--yes', '--token', token],
  { stdio: 'inherit', env: { ...process.env } }
);

child.on('exit', (code) => process.exit(code ?? 0));
