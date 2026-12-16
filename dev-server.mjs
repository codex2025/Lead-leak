// Local development server: serves public/ and routes /api/scan to the same handler Vercel runs.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from './api/scan.js';
import compareHandler from './api/compare.js';
import agentHandler from './api/agent.js';
import previewHandler from './api/preview.js';
import configHandler from './api/config.js';
import { llmJson, llmModel, llmLocal } from './lib/llm.js';
import { createHandler as createDiscover } from './api/discover.js';
import { existsSync, readFileSync } from 'node:fs';

if (existsSync(new URL('./.env.local', import.meta.url))) process.loadEnvFile(new URL('./.env.local', import.meta.url));
// npm run demo (--local-ai): the agent uses a model on this computer through Ollama.
if (process.argv.includes('--local-ai')) {
  process.env.LLM_BASE_URL = 'http://127.0.0.1:11434/v1';
  process.env.LLM_MODEL ||= 'qwen2.5:7b';
  delete process.env.LLM_API_KEY;
}
// For development without a search key: --sample-search=results.json (an array of {link, title}).
const sample = process.argv.find((a) => a.startsWith('--sample-search='))?.split('=')[1];
const discoverHandler = createDiscover(sample ? async () => JSON.parse(readFileSync(sample, 'utf8')) : undefined);

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const port = Number(process.env.PORT || 5180);

// Send the same security headers as production, so anything the CSP would block shows up locally.
const headers = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).headers[0].headers;

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  // The page preview sets its own, stricter policy (as in vercel.json).
  if (pathname !== '/api/preview') for (const { key, value } of headers) res.setHeader(key, value);
  if (pathname === '/api/preview') return previewHandler(req, res);
  if (pathname === '/api/scan') return handler(req, res);
  if (pathname === '/api/compare') return compareHandler(req, res);
  if (pathname === '/api/discover') return discoverHandler(req, res);
  if (pathname === '/api/agent') return agentHandler(req, res);
  if (pathname === '/api/config') return configHandler(req, res);
  // Clean addresses, as Vercel serves them: /app -> app.html.
  const clean = pathname === '/' ? 'index.html' : path.extname(pathname) ? pathname : `${pathname}.html`;
  const file = path.join(root, clean);
  if (!file.startsWith(root)) { res.statusCode = 403; return res.end(); }
  try {
    const body = await readFile(file);
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`LeadLeak on http://localhost:${port}`);
  if (llmLocal()) {
    console.log(`Loading ${llmModel()} ...`);
    llmJson('Reply with JSON.', '{"ready":true}')
      .then(() => console.log('The local model is ready.'))
      .catch((e) => console.log(`The local model is not answering (${e.message}). Is Ollama running?`));
    // Ollama unloads an idle model after five minutes; a small question keeps it ready during a demo.
    setInterval(() => llmJson('Reply with JSON.', '{"ready":true}').catch(() => {}), 4 * 60_000).unref();
  }
});
