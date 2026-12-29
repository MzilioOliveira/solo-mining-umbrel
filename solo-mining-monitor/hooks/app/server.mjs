import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname } from 'node:path';
import { DEFAULT_CONFIG, validateConfig } from './core.mjs';
import { Monitor } from './monitor.mjs';

const PORT = Number(process.env.PORT ?? 3000);
const CONFIG_PATH = process.env.CONFIG_PATH ?? './config.json';
const MAX_BODY = 64 * 1024;

const FILES = {
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/favicon.png': ['favicon.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
};

const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
};

const readPublic = (name) => readFile(new URL(`public/${name}`, import.meta.url));

/**
 * The page with the touch icon embedded. iOS fetches a linked icon outside of
 * Safari, where the certificate the user accepted for the Umbrel does not
 * count, so over HTTPS the home screen would show a letter instead.
 */
async function loadPage() {
  const [html, icon] = await Promise.all([readPublic('index.html'), readPublic('apple-touch-icon.png')]);
  return html.toString('utf8').replace('href="apple-touch-icon.png"', `href="data:image/png;base64,${icon.toString('base64')}"`);
}

async function loadConfig() {
  let text;
  try {
    text = await readFile(CONFIG_PATH, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return DEFAULT_CONFIG;
    throw e;
  }
  return validateConfig(JSON.parse(text));
}

async function saveConfig(config) {
  await mkdir(dirname(CONFIG_PATH), { recursive: true });
  await writeFile(`${CONFIG_PATH}.tmp`, `${JSON.stringify(config, null, 2)}\n`);
  await rename(`${CONFIG_PATH}.tmp`, CONFIG_PATH);
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// A broken config file must not keep the settings screen from opening.
let configError = null;
const monitor = new Monitor(await loadConfig().catch((e) => {
  configError = e instanceof SyntaxError ? 'config.json is not valid JSON' : e.message;
  console.error(`config: ${configError}`);
  return DEFAULT_CONFIG;
}));
const state = () => ({ ...monitor.snapshot(), configError });

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method === 'GET') {
    if (pathname === '/api/state') return send(res, 200, state());
    if (pathname === '/') return send(res, 200, await loadPage(), 'text/html; charset=utf-8');
    if (!Object.hasOwn(FILES, pathname)) return send(res, 404, { error: 'not found' });
    const [name, type] = FILES[pathname];
    return send(res, 200, await readPublic(name), type);
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  // A JSON content type cannot be sent cross-site without a CORS preflight,
  // which this server never approves, so other sites cannot change settings.
  if (!req.headers['content-type']?.startsWith('application/json')) {
    return send(res, 415, { error: 'send application/json' });
  }
  if (pathname === '/api/refresh') {
    await monitor.refresh();
    return send(res, 200, state());
  }
  if (pathname === '/api/config') {
    let config;
    try {
      config = validateConfig(await readBody(req));
    } catch (e) {
      return send(res, 400, { error: e instanceof SyntaxError ? 'invalid JSON' : e.message });
    }
    await saveConfig(config);
    configError = null;
    await monitor.apply(config);
    return send(res, 200, state());
  }
  return send(res, 404, { error: 'not found' });
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'internal error' });
    else res.destroy();
  });
});
server.listen(PORT, process.env.HOST, () => console.log(`listening on ${PORT}`));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    monitor.stop();
    server.close();
    server.closeAllConnections();
  });
}
