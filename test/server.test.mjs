import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const app = new URL('../solo-mining-monitor/hooks/app/', import.meta.url);

test('the page embeds the touch icon and its policy allows it', async (t) => {
  const port = 45917;
  const server = spawn(process.execPath, [new URL('server.mjs', app).pathname], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: port, CONFIG_PATH: '/nonexistent/config.json' },
  });
  t.after(() => server.kill());
  await once(server.stdout, 'data');

  const res = await fetch(`http://127.0.0.1:${port}/`);
  const icon = await readFile(new URL('public/apple-touch-icon.png', app), 'base64');
  assert.ok((await res.text()).includes(`<link rel="apple-touch-icon" sizes="180x180" href="data:image/png;base64,${icon}">`));
  assert.match(res.headers.get('content-security-policy'), /img-src 'self' data:/);
});
