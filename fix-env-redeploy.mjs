/**
 * Fix the VITE_SUPABASE_URL env var in the Vercel project (dashboard URL → API URL)
 * then trigger a new production deployment.
 */
import { spawn } from 'child_process';
import https from 'https';
import fs from 'fs';

const TOKEN = process.env.VERCEL_TOKEN;
if (!TOKEN) { console.error('VERCEL_TOKEN not set'); process.exit(1); }

const PROJECT_ID = 'prj_9lwzpaum6sBJxP5wA38mqNbJstzD';

// Extract the real Supabase project ref from the dashboard URL
// Dashboard URL: https://supabase.com/dashboard/project/PROJECTREF
// API URL:       https://PROJECTREF.supabase.co
const supabaseUrl = process.env.VITE_SUPABASE_URL;
let correctApiUrl = supabaseUrl;
const dashboardMatch = supabaseUrl && supabaseUrl.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/);
if (dashboardMatch) {
  const ref = dashboardMatch[1];
  correctApiUrl = `https://${ref}.supabase.co`;
  console.log(`Detected dashboard URL. Correcting to API URL: https://${ref.substring(0,6)}******.supabase.co`);
} else {
  console.log('VITE_SUPABASE_URL does not look like a dashboard URL — using as-is');
}

function apiRequest(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'api.vercel.com',
      path: urlPath,
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };
    const req = https.request(opts, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  // 1. List current env vars for the project
  console.log('Fetching current env vars...');
  const listRes = await apiRequest('GET', `/v10/projects/${PROJECT_ID}/env`, null);
  if (listRes.status !== 200) {
    console.error('Failed to list env vars:', JSON.stringify(listRes.body));
    process.exit(1);
  }

  const envs = listRes.body?.envs || [];
  const supabaseEnv = envs.find(e => e.key === 'VITE_SUPABASE_URL');
  
  console.log('Found env vars:', envs.map(e => e.key).join(', '));

  if (supabaseEnv) {
    console.log(`Updating VITE_SUPABASE_URL (id=${supabaseEnv.id})...`);
    const patchRes = await apiRequest('PATCH', `/v10/projects/${PROJECT_ID}/env/${supabaseEnv.id}`, {
      value: correctApiUrl,
      target: ['production', 'preview', 'development'],
      type: 'plain',
    });
    console.log('PATCH status:', patchRes.status);
    if (patchRes.status !== 200) {
      console.error('Failed to update env var:', JSON.stringify(patchRes.body));
      process.exit(1);
    }
  } else {
    console.log('VITE_SUPABASE_URL not found in project env vars — creating it...');
    const createRes = await apiRequest('POST', `/v10/projects/${PROJECT_ID}/env`, [
      { key: 'VITE_SUPABASE_URL', value: correctApiUrl, target: ['production', 'preview', 'development'], type: 'plain' }
    ]);
    console.log('POST status:', createRes.status);
    if (createRes.status !== 200 && createRes.status !== 201) {
      console.error('Failed to create env var:', JSON.stringify(createRes.body));
      process.exit(1);
    }
  }

  console.log('Env var updated. Running production redeploy...');

  // 2. Redeploy with corrected env var
  const args = [
    'node_modules/vercel/dist/index.js',
    '--prod', '--yes',
    '--token', TOKEN,
  ];
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: correctApiUrl },
  });
  child.on('exit', (code) => {
    if (code !== 0) {
      console.error('Vercel CLI exited with code', code);
      process.exit(code ?? 1);
    }
    console.log('\nRedeploy complete!');
  });
}

main().catch((err) => { console.error(err); process.exit(1); });
