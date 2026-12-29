const CHART_WINDOW_MS = 600_000;
const MEMPOOL_PORT = 3006;
const NA = 'N/A';

const HEALTH = {
  connecting: ['Connecting', 'gray'],
  ok: ['Online', 'green'],
  warning: ['Warning', 'orange'],
  hot: ['Hot', 'red'],
  stale: ['Stale data', 'yellow'],
  offline: ['Offline', 'red'],
};

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Icons: 16x16 stroked outlines.
const ICONS = {
  bolt: '<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" fill="currentColor"/>',
  leaf: '<path d="M2.5 3.5c6-1.5 11 1 10.500 6.500-3.500 3-9 1.500-10.500-6.500zM6 7l7.500 6"/>',
  coin: '<circle cx="8" cy="8" r="6"/><path d="M10 6c-.5-1-3.800-1.300-3.800.4S10 7.800 10 9.600 6.500 11.200 6 10M8 4v8"/>',
  trophy: '<path d="M5 2.500h6v4a3 3 0 0 1-6 0zM5 3.500H2.500c0 2.500 1 3.500 2.800 3.500M11 3.500h2.500c0 2.500-1 3.500-2.800 3.500M8 9.500v3M5.500 13.500h5"/>',
  dice: '<rect x="2.500" y="2.500" width="11" height="11" rx="2.500"/><path d="M5.700 5.700h.01M10.300 5.700h.01M8 8h.01M5.700 10.300h.01M10.300 10.300h.01" stroke-width="2"/>',
  hourglass: '<path d="M4 2h8M4 14h8M5 2c0 4 6 4 6 6.500V14M11 2c0 4-6 4-6 6.500V14"/>',
  cube: '<path d="m8 1.500 5.500 3v7L8 14.500l-5.500-3v-7zM2.500 4.500 8 7.500l5.500-3M8 7.500v7"/>',
  gauge: '<circle cx="8" cy="8" r="6"/><path d="m8 9 2.500-3.500M4.500 9h.01M11.500 9h.01"/>',
  thermo: '<path d="M6.500 9V3a1.500 1.500 0 0 1 3 0v6a3 3 0 1 1-3 0zM8 6v5"/>',
  check: '<circle cx="8" cy="8" r="6"/><path d="m5.500 8.200 1.800 1.800 3.300-4"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.500V8L5.500 9"/>',
  fan: '<circle cx="8" cy="8" r="1.200"/><path d="M8 6.800C6 4 7 1.800 9 2s2 3-1 4.800zM9.200 8c2.800-2 5-1 4.800 1s-3 2-4.800-1zM8 9.200c2 2.800 1 5-1 4.800s-2-3 1-4.800zM6.800 8C4 10 1.800 9 2 7s3-2 4.800 1z"/>',
  warn: '<path d="M8 2 1.500 13.500h13zM8 6.500v3.500M8 11.900h.01"/>',
  out: '<path d="M9 2.500h4.500V7M13.500 2.500 7.500 8.500M11.500 9.500v4h-9v-9h4"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.600-3.700M13.300 1.800v3h-3"/>',
  gear: '<circle cx="8" cy="8" r="2.200"/><path d="M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M3.400 12.600l1.400-1.400M11.200 4.800l1.400-1.400"/>',
  back: '<path d="M10 3 5 8l5 5"/>',
  minus: '<circle cx="8" cy="8" r="6"/><path d="M5.500 8h5"/>',
  plus: '<circle cx="8" cy="8" r="6"/><path d="M5.500 8h5M8 5.500v5"/>',
};
const icon = (name) => `<svg class="i" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
const PICKAXE = '<svg class="pick" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path d="M3 17.500 12 7.500" stroke-width="2.300"/><path d="M6.500 3.200c5-.8 10.500 4 10.200 9.800C15 8.500 11 4.800 6.500 3.200z" fill="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>';

// Formatting
const num = (v, digits = 1) => (v === null || v === undefined ? NA
  : v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const percent = (v) => `${num(v * 100, 2)}%`;

function diff(v) {
  if (v === null || v === undefined) return NA;
  const units = ['', 'k', 'M', 'G', 'T', 'P', 'E'];
  let u = 0;
  let x = v;
  while (x >= 1000 && u < units.length - 1) { x /= 1000; u += 1; }
  return u === 0 ? num(x, 0) : `${num(x, 2)} ${units[u]}`;
}

function uptime(s) {
  if (s === null) return NA;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

const odds = (p) => (p >= 0.001 ? percent(p) : `1 in ${diff(1 / p)}`);

function years(y) {
  if (y >= 1e6) return `${num(y / 1e6)}M years`;
  if (y >= 1000) return `${num(y / 1000)}k years`;
  return y >= 1 ? `${num(y)} years` : `${num(y * 365, 0)} days`;
}

function ago(t, now) {
  if (t === null) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `at ${new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** Monotone cubic path (Fritsch-Carlson), so curves never overshoot the data. */
function curve(pts) {
  const n = pts.length;
  const slope = [];
  for (let i = 0; i < n - 1; i += 1) slope.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  const tangent = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let path = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const third = (x1 - x0) / 3;
    path += `C${[x0 + third, y0 + tangent[i] * third, x1 - third, y1 - tangent[i + 1] * third, x1, y1]
      .map((v) => v.toFixed(2)).join(',')}`;
  }
  return path;
}

function chart({ title, unit, samples, column, color, digits, now }) {
  const rows = samples.filter((s) => s[column] !== null);
  const values = rows.map((s) => s[column]);
  let range = '';
  let body = '<div class="empty">collecting…</div>';
  if (rows.length > 1) {
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    range = `${num(lo, digits)}–${num(hi, digits)} ${unit}`;
    const pad = Math.max((hi - lo) * 0.25, Math.abs(hi) * 0.02, 0.01);
    const start = Math.max(now - CHART_WINDOW_MS, samples[0][0]);
    const x = (t) => ((t - start) / Math.max(now - start, 1000)) * 300;
    const y = (v) => 36 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 36;
    const pts = rows.map((s) => [x(s[0]), y(s[column])]);
    const line = curve(pts);
    body = `<svg viewBox="0 0 300 36" preserveAspectRatio="none" class="${color}" role="img" aria-label="${title}: ${range}">
      <path class="area" d="${line}L${pts.at(-1)[0].toFixed(2)},36L${pts[0][0].toFixed(2)},36Z"/><path class="line" d="${line}"/></svg>`;
  }
  return `<div class="chart"><header><span class="muted">${title}</span><span class="faint num">${range}</span></header>${body}</div>`;
}

const tile = (iconName, label, value, unit = '', foot = '', cls = '') => `<div class="tile">
  <div class="label">${icon(iconName)}${label}</div>
  <div class="value rounded ${cls}">${value}${unit && ` <small>${unit}</small>`}</div>${foot}</div>`;

function blockURL(block) {
  // Without a custom mempool, use the Umbrel's own, on whatever address this
  // page was opened with (local network or Tailscale).
  const base = state.config.mempool_url || `http://${location.hostname}:${MEMPOOL_PORT}`;
  return `${base}/block/${encodeURIComponent(block)}`;
}

function blockBanner(s) {
  const names = s.finders.map((f) => (f.count > 1 ? `${f.name} (${f.count})` : f.name)).join(', ');
  const links = s.finders.filter((f) => f.block !== null).map((f) => `<a href="${esc(blockURL(f.block))}" target="_blank" rel="noopener">${
    s.finders.length > 1 ? `View block by ${esc(f.name)}` : 'View block on mempool'} ${icon('out')}</a>`).join('');
  return `<div class="block"><span class="medal">${icon('trophy')}</span><div class="grow">
    <strong class="rounded">${s.blocksFound === 1 ? 'Block found!' : `${s.blocksFound} blocks found!`}</strong>
    <div class="muted">Found by ${esc(names)}</div>${links}</div></div>`;
}

function summaryCard({ summary: s, fleetHistory, config }, now) {
  const tint = s.online === 0 ? 'red' : s.online < s.total ? 'orange' : 'green';
  let blocks = '';
  if (!(s.blocksFound > 0)) {
    blocks = `<div class="muted">${icon('cube')} ${s.blocksFound === null ? `Blocks: ${NA}` : 'No block found yet'}</div>`;
  }
  return `<section class="card t-${tint}">
    ${s.blocksFound > 0 ? blockBanner(s) : ''}
    <div class="row"><div class="grow"><div class="muted">Total hashrate</div>
      <div class="total rounded">${num(s.hashrateTHs, 2)} <small>TH/s</small></div></div>
      <div><div class="row num"><span class="dot ${s.online > 0 ? 'pulse' : ''}"></span><strong>${s.online}/${s.total} online</strong></div>
      ${s.counted > 0 && s.counted < s.total ? `<div class="small muted">totals from ${s.counted}</div>` : ''}</div></div>
    ${chart({ title: 'Fleet hashrate', unit: 'TH/s', samples: fleetHistory, column: 1, color: 'orange', digits: 2, now })}
    <div class="tiles">
      ${tile('bolt', 'Power', num(s.powerW), 'W')}
      ${tile('leaf', 'Efficiency', num(s.efficiency), 'J/TH')}
      ${tile('coin', 'Cost/month', s.monthlyCost === null ? NA : esc(`${config.currency} ${num(s.monthlyCost, 2)}`.trim()))}
      ${tile('trophy', 'Best diff', diff(s.bestDiff))}
      ${tile('dice', 'Odds/day', s.odds ? odds(s.odds.perDay) : NA)}
      ${tile('hourglass', 'Avg. time', s.odds ? years(s.odds.expectedYears) : NA)}
    </div>
    <div>${blocks}${s.odds ? `<div class="small faint">Solo block odds: month ${odds(s.odds.perMonth)} · year ${odds(s.odds.perYear)}</div>` : ''}</div>
  </section>`;
}

function domainAlert(m) {
  const multi = m.asicCount > 1;
  const names = m.deadDomains.map((d) => (multi ? `ASIC ${d.asic + 1} dom. ${d.domain + 1}` : d.domain + 1)).join(', ');
  const title = `${multi ? '' : m.deadDomains.length > 1 ? 'Domains ' : 'Domain '}${names} stopped`;
  return `<div class="alert">${icon('warn')}<div><strong>${title}</strong>
    <div class="small muted">0 GH/s for over 1 min. Try unplugging the miner.</div></div></div>`;
}

const tempClass = (v, warn, hot) => (v >= hot ? 'c-red' : v >= warn ? 'c-orange' : '');

function minerBody(m, now) {
  const i = m.info;
  const expected = i.hashRate !== null && i.expectedHashrate > 0 ? `${num((i.hashRate / i.expectedHashrate) * 100, 0)}% of expected` : '';
  const footer = [i.asicModel, i.version, i.frequency !== null && `${num(i.frequency, 0)} MHz`, i.wifiRSSI !== null && `Wi-Fi ${num(i.wifiRSSI, 0)} dBm`]
    .filter(Boolean).map(esc).join(' · ');
  return `${m.deadDomains.length ? domainAlert(m) : ''}
    <div class="tiles ${['offline', 'stale'].includes(m.health) ? 'dimmed' : ''}">
      ${tile('gauge', 'Hashrate', num(i.hashrateTHs, 2), 'TH/s', `<div class="small muted">${expected}</div>`)}
      ${tile('thermo', 'ASIC temp.', num(i.temp), '°C', `<div class="vrm rounded ${tempClass(i.vrTemp, 80, 90) || 'muted'}">VRM ${num(i.vrTemp, 0)} °C</div>`, tempClass(i.temp, 65, 70))}
      ${tile('bolt', 'Power', num(i.power), 'W', `<div class="small muted">${num(i.efficiency)} J/TH</div>`)}
    </div>
    <div class="charts">
      ${chart({ title: 'Hashrate', unit: 'TH/s', samples: m.history, column: 1, color: 'blue', digits: 2, now })}
      ${chart({ title: 'Temperature', unit: '°C', samples: m.history, column: 2, color: 'orange', digits: 0, now })}
    </div>
    <div class="details num">
      <div class="${i.rejectRate >= 0.02 ? 'c-orange' : ''}">${icon('check')}<span>${num(i.sharesAccepted, 0)} shares · ${num(i.sharesRejected, 0)} rej.${i.rejectRate === null ? '' : ` (${percent(i.rejectRate)})`}</span></div>
      <div>${icon('clock')}<span>Uptime ${uptime(i.uptimeSeconds)}</span></div>
      <div>${icon('trophy')}<span>${diff(i.bestDiff)} · session ${diff(i.bestSessionDiff)}</span></div>
      <div>${icon('fan')}<span>${num(i.fanSpeed, 0)}%${i.fanRPM === null ? '' : ` · ${num(i.fanRPM, 0)} rpm`}</span></div>
    </div>
    <div class="row small"><span class="grow ${m.error ? 'c-red' : 'faint'}">${m.error ? `Error: ${esc(m.error)} · last data ${ago(m.lastOK, now)}` : footer}</span>
      <a href="${esc(m.url)}" target="_blank" rel="noopener">${icon('out')} AxeOS</a></div>`;
}

function minerCard(m, now) {
  const [label, tint] = HEALTH[m.health];
  let body = `<div class="muted">Connecting…</div>`;
  if (m.info) body = minerBody(m, now);
  else if (m.error) body = `<div class="muted">${icon('warn')} No response: ${esc(m.error)}</div>`;
  return `<section class="card t-${tint}">
    <div class="row"><span class="dot ${m.health === 'ok' ? 'pulse' : ''}"></span>
      <div class="grow"><div class="name">${esc(m.name)}</div><div class="small muted num">${esc(new URL(m.url).host)}</div></div>
      ${m.info?.overheat ? '<strong class="small c-red">Overheating</strong>' : ''}
      <span class="badge">${label}</span></div>${body}</section>`;
}

/** Applies new HTML in place, keeping nodes so animations and focus survive. */
function patch(node, html) {
  const next = node.cloneNode(false);
  next.innerHTML = html;
  morph(node, next);
}
function morph(from, to) {
  const a = [...from.childNodes];
  const b = [...to.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) from.append(n);
    else if (o.nodeName !== n.nodeName) o.replaceWith(n);
    else if (n.nodeType !== Node.ELEMENT_NODE) { if (o.data !== n.data) o.data = n.data; } else {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    }
  });
  a.slice(b.length).forEach((n) => n.remove());
}

let state = null;
let clockSkew = 0; // server clock minus browser clock
let lost = false; // the monitor itself stopped answering
let busy = false;
let timer = null;

const dashboard = $('#dashboard');
const settings = $('#settings');

function render() {
  const now = Date.now() + clockSkew;
  let status = 'Connecting…';
  if (lost) status = '<span class="c-red">Cannot reach the Umbrel</span>';
  else if (state?.lastPoll) status = `Updated ${ago(state.lastPoll, now)}`;
  const notice = state?.configError ? `<section class="card t-orange c-orange">Configuration error: ${esc(state.configError)}</section>` : '';
  let content = '';
  if (state?.miners.length) {
    content = `${summaryCard(state, now)}<div id="miners">${state.miners.map((m) => minerCard(m, now)).join('')}</div>`;
  } else if (state) {
    content = '<section class="card"><h2>No miners yet</h2><div class="muted">Add the IP of each Bitaxe to get started.</div><button class="link" data-action="settings">Add miner</button></section>';
  }
  patch(dashboard, `<header class="row">${PICKAXE}<div class="grow"><h1>Solo Mining Monitor</h1><div class="small muted num">${status}</div></div>
    <button data-action="refresh" class="muted ${busy ? 'busy' : ''}" title="Refresh now" aria-label="Refresh now">${icon('refresh')}</button></header>
    ${notice}${content}
    <footer><button data-action="settings" class="muted">${icon('gear')} Settings</button></footer>`);
}

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  // An expired Umbrel session answers with its login page instead of JSON.
  if (res.redirected || res.status === 401 || (res.ok && !res.headers.get('content-type')?.includes('json'))) {
    location.reload();
    throw new Error('Umbrel session expired');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

function accept(next) {
  state = next;
  clockSkew = next.now - Date.now();
  lost = false;
}

async function update() {
  clearTimeout(timer);
  try { accept(await api('api/state')); } catch { lost = true; }
  render();
  if (!document.hidden) timer = setTimeout(update, (state?.config.refresh_seconds ?? 5) * 1000);
}

async function refreshNow() {
  busy = true;
  render();
  try { accept(await api('api/refresh', {})); } catch { lost = true; }
  busy = false;
  render();
}

// Settings
const minerRow = (name, address) => `<div class="row" data-row>
  <input name="name" value="${esc(name)}" placeholder="Name" aria-label="Name" maxlength="60">
  <input name="url" value="${esc(address)}" placeholder="IP" aria-label="IP or URL" autocapitalize="off" autocorrect="off" spellcheck="false">
  <button type="button" class="c-red" data-action="remove" title="Remove" aria-label="Remove">${icon('minus')}</button></div>`;

function openSettings() {
  if (!state) return;
  const c = state.config;
  const rows = c.miners.length ? c.miners.map((m) => minerRow(m.name, m.url.replace(/^http:\/\//, ''))) : [minerRow('Bitaxe 1', '')];
  settings.innerHTML = `<form class="card" novalidate>
    <div class="row"><button type="button" data-action="close" aria-label="Back">${icon('back')}</button><h1>Settings</h1></div>
    <h2>Miners</h2><div id="rows">${rows.join('')}</div>
    <button type="button" class="link" data-action="add">${icon('plus')} Add miner</button>
    <h2>Polling and cost</h2>
    <label class="field">Refresh interval (s)<input name="refresh" inputmode="numeric" value="${c.refresh_seconds}"></label>
    <label class="field">Timeout per miner (s)<input name="timeout" inputmode="numeric" value="${c.timeout_seconds}"></label>
    <label class="field">Electricity price per kWh<input name="tariff" inputmode="decimal" value="${c.tariff_kwh}"></label>
    <label class="field">Currency symbol<input name="currency" value="${esc(c.currency)}" maxlength="5"></label>
    <label class="field wide">Mempool address (optional)<input name="mempool" value="${esc(c.mempool_url)}" placeholder="This Umbrel, port ${MEMPOOL_PORT}" autocapitalize="off" spellcheck="false"></label>
    <div class="c-red" id="error" role="alert"></div>
    <div class="row"><span class="grow"></span><button type="button" data-action="close">Cancel</button><button class="primary">Save</button></div></form>`;
  dashboard.hidden = true;
  settings.hidden = false;
}

function closeSettings() {
  settings.hidden = true;
  dashboard.hidden = false;
}

async function saveSettings(form) {
  const number = (name) => Number(form.elements[name].value.trim().replace(',', '.') || NaN);
  const miners = [...form.querySelectorAll('[data-row]')]
    .map((row) => ({ name: $('[name=name]', row).value, url: $('[name=url]', row).value }))
    .filter((m) => m.url.trim());
  const button = $('.primary', form);
  button.disabled = true;
  try {
    accept(await api('api/config', {
      miners,
      refresh_seconds: number('refresh'),
      timeout_seconds: number('timeout'),
      tariff_kwh: number('tariff'),
      currency: form.elements.currency.value,
      mempool_url: form.elements.mempool.value,
    }));
    closeSettings();
    update();
  } catch (e) {
    $('#error', form).textContent = `Not saved: ${e.message}`;
  }
  button.disabled = false;
}

const actions = {
  refresh: refreshNow,
  settings: openSettings,
  close: closeSettings,
  add: () => $('#rows').insertAdjacentHTML('beforeend', minerRow(`Bitaxe ${$('#rows').children.length + 1}`, '')),
  remove: (button) => button.closest('[data-row]').remove(),
};
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (button) actions[button.dataset.action](button);
});
settings.addEventListener('submit', (e) => {
  e.preventDefault();
  saveSettings(e.target);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });

setInterval(() => { if (!document.hidden && !dashboard.hidden) render(); }, 1000);
update();
