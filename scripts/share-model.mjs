// npm run share-model
// Lets the live site use the model on this laptop (Ollama, qwen2.5:7b) through a Cloudflare quick
// tunnel. Requests must carry OLLAMA_TUNNEL_KEY from .env.local; nothing else gets through.
// Keep this window open: the live site can use the model only while it runs and the laptop is awake.
// A quick tunnel gets a new address every time it starts, so Vercel's LLM_BASE_URL must be updated.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createGate } from '../lib/gate.js';

const envFile = new URL('../.env.local', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const key = process.env.OLLAMA_TUNNEL_KEY || '';
const PORT = Number(process.env.GATE_PORT || 11435);
const OLLAMA = 'http://127.0.0.1:11434';
const MODEL = process.env.LLM_MODEL || 'qwen2.5:7b';

if (key.length < 32) {
  console.error('Add OLLAMA_TUNNEL_KEY to .env.local first: a random value of at least 32 characters (see docs/demo.md).');
  process.exit(1);
}
try {
  const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(3000) });
  const names = (await r.json()).models?.map((m) => m.name) || [];
  if (!names.includes(MODEL)) console.warn(`Ollama is running but ${MODEL} is not downloaded.`);
} catch {
  console.error('Ollama is not running. Open Ollama from the Start menu, then try again.');
  process.exit(1);
}

// The installed file first: a fresh install is not on PATH until a new terminal is opened.
const installed = [process.env.CLOUDFLARED, 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe'];
const exe = installed.find((c) => c && existsSync(c)) || 'cloudflared';

const gate = createGate({ key, target: OLLAMA });
gate.listen(PORT, '127.0.0.1', () => {
  console.log(`Gate ready on http://127.0.0.1:${PORT} (key required). Starting the Cloudflare tunnel…`);
  const tunnel = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let url = '';
  let shown = false;
  // The address is printed first; it works only once Cloudflare has registered the connection.
  const watch = (buf) => {
    const text = buf.toString();
    url ||= /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text)?.[0] || '';
    for (const line of text.split('\n')) if (/\bERR\b/.test(line)) console.error(line.trim());
    if (!url || shown || !/Registered tunnel connection/.test(text)) return;
    shown = true;
    console.log(`\nTunnel ready: ${url}  (a new address can take a minute to work)\n`);
    console.log('Set these on Vercel (Production), then redeploy:');
    console.log(`  LLM_BASE_URL = ${url}/v1`);
    console.log(`  LLM_MODEL    = ${MODEL}`);
    console.log('  LLM_API_KEY  = the value of OLLAMA_TUNNEL_KEY in .env.local');
    console.log('\nKeep this window open. Press Ctrl+C to stop sharing the model.');
  };
  tunnel.stdout.on('data', watch);
  tunnel.stderr.on('data', watch);
  tunnel.on('error', () => {
    console.error('cloudflared was not found. Install it with: winget install --id Cloudflare.cloudflared');
    process.exit(1);
  });
  tunnel.on('exit', (code) => { console.log(`The tunnel stopped (${code}).`); gate.close(); process.exit(code || 0); });
  const stop = () => { tunnel.kill(); gate.close(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
