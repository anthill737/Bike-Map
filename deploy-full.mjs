/**
 * Full Vercel deployment script.
 * 1. Creates (or fetches) the Vercel project via API with VITE_ env vars pre-loaded.
 * 2. Writes .vercel/project.json so the CLI links to the correct project.
 * 3. Runs `vercel --prod --yes` to deploy.
 */
import { spawn } from 'child_process';
import https from 'https';
import fs from 'fs';
import path from 'path';

const TOKEN = process.env.VERCEL_TOKEN;
if (!TOKEN) { console.error('VERCEL_TOKEN not set'); process.exit(1); }

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY;
const GH_KEY = process.env.VITE_GRAPHHOPPER_API_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY || !GH_KEY) {
  console.error('Missing VITE_ env vars:', { SUPABASE_URL: !!SUPABASE_URL, SUPABASE_KEY: !!SUPABASE_KEY, GH_KEY: !!GH_KEY });
  process.exit(1);
}

const PROJECT_NAME = 'bike-map';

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

const ENV_TARGETS = ['production', 'preview', 'development'];
const envVars = [
  { key: 'VITE_SUPABASE_URL',       value: SUPABASE_URL, target: ENV_TARGETS, type: 'plain' },
  { key: 'VITE_SUPABASE_ANON_KEY',  value: SUPABASE_KEY, target: ENV_TARGETS, type: 'plain' },
  { key: 'VITE_GRAPHHOPPER_API_KEY', value: GH_KEY,      target: ENV_TARGETS, type: 'plain' },
];

async function main() {
  // 1. Fetch the authenticated user to get orgId
  console.log('Fetching Vercel user info...');
  const userRes = await apiRequest('GET', '/v2/user', null);
  if (userRes.status !== 200) {
    console.error('Failed to fetch user:', JSON.stringify(userRes.body));
    process.exit(1);
  }
  const orgId = userRes.body.user?.id;
  console.log('Org/user ID:', orgId);

  // 2. Try to get existing project
  console.log(`Looking up project "${PROJECT_NAME}"...`);
  const getRes = await apiRequest('GET', `/v9/projects/${PROJECT_NAME}`, null);

  let project;
  if (getRes.status === 200) {
    project = getRes.body;
    console.log('Project exists:', project.id);

    // Update/add env vars on existing project
    console.log('Upserting env vars...');
    for (const env of envVars) {
      // Check if var exists
      const listRes = await apiRequest('GET', `/v10/projects/${project.id}/env`, null);
      const existing = listRes.body?.envs?.find(e => e.key === env.key && e.target?.includes('production'));
      if (existing) {
        // Patch existing
        const patchRes = await apiRequest('PATCH', `/v10/projects/${project.id}/env/${existing.id}`, { value: env.value, target: env.target });
        console.log(`  PATCH ${env.key}:`, patchRes.status);
      } else {
        // Create new
        const createRes = await apiRequest('POST', `/v10/projects/${project.id}/env`, [env]);
        console.log(`  POST ${env.key}:`, createRes.status);
      }
    }
  } else if (getRes.status === 404) {
    // 3. Create new project with env vars
    console.log('Creating new project...');
    const createRes = await apiRequest('POST', '/v10/projects', {
      name: PROJECT_NAME,
      framework: 'vite',
      environmentVariables: envVars,
    });
    if (createRes.status !== 200 && createRes.status !== 201) {
      console.error('Failed to create project:', JSON.stringify(createRes.body));
      process.exit(1);
    }
    project = createRes.body;
    console.log('Project created:', project.id);
  } else {
    console.error('Unexpected response looking up project:', getRes.status, JSON.stringify(getRes.body));
    process.exit(1);
  }

  // 4. Write .vercel/project.json
  fs.mkdirSync('.vercel', { recursive: true });
  const projectJson = { projectId: project.id, orgId };
  fs.writeFileSync('.vercel/project.json', JSON.stringify(projectJson, null, 2));
  console.log('Wrote .vercel/project.json:', projectJson);

  // 5. Run vercel CLI deploy
  console.log('\nRunning vercel --prod --yes ...');
  const args = [
    'node_modules/vercel/dist/index.js',
    '--prod', '--yes',
    '--token', TOKEN,
  ];
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env },
  });
  child.on('exit', (code) => {
    if (code !== 0) {
      console.error('Vercel CLI exited with code', code);
      process.exit(code ?? 1);
    }
    console.log('\nDeploy complete!');
  });
}

main().catch((err) => { console.error(err); process.exit(1); });
