import {
  CHART_WINDOW_MS, MEMPOOL_PORT, coinbaseBlock, deadDomains, fleetSummary, health, parseInfo, trackDomains,
} from './core.mjs';

const BLOCK_LOOKUP_INTERVAL_MS = 60_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const LOCAL_MEMPOOL = `http://host.docker.internal:${MEMPOOL_PORT}`;

async function getJSON(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Cap the size so a faulty or hostile device cannot exhaust the memory.
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_RESPONSE_BYTES) throw new Error('resposta grande demais');
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (typeof body !== 'object' || body === null) throw new SyntaxError('not an object');
  return body;
}

function shortError(e) {
  if (e.name === 'TimeoutError') return 'timeout';
  if (e instanceof SyntaxError) return 'JSON inválido';
  switch (e.cause?.code) {
    case 'ECONNREFUSED': return 'conexão recusada';
    case 'ENOTFOUND': case 'EAI_AGAIN': return 'host não encontrado';
    case 'EHOSTUNREACH': case 'ENETUNREACH': case 'ECONNRESET': return 'sem rede';
    default: return String(e.cause?.message || e.message).slice(0, 60);
  }
}

const newState = (miner) => ({
  miner, info: null, error: null, lastOK: null, attempt: null,
  history: [], streaks: {}, heightBeforeFind: null, block: null, lastBlockLookup: 0,
});

/** Polls every miner in parallel and keeps the samples shown in the charts. */
export class Monitor {
  #timer = null;
  #run = 0;

  constructor(config) {
    this.states = [];
    this.fleetHistory = [];
    this.lastPoll = null;
    this.apply(config);
  }

  apply(config) {
    const previous = new Map(this.states.map((s) => [s.miner.url, s]));
    this.config = config;
    this.states = config.miners.map((miner) => ({ ...(previous.get(miner.url) ?? newState(miner)), miner }));
    return this.refresh();
  }

  /** Polls now and restarts the timer. Polls still in flight are discarded. */
  async refresh() {
    clearTimeout(this.#timer);
    const run = ++this.#run;
    if (this.states.length > 0) await this.#poll(run);
    if (run !== this.#run) return;
    this.#timer = setTimeout(() => this.refresh(), this.config.refresh_seconds * 1000);
  }

  stop() {
    this.#run += 1;
    clearTimeout(this.#timer);
  }

  async #poll(run) {
    const timeoutMs = this.config.timeout_seconds * 1000;
    const results = await Promise.allSettled(
      this.states.map(async (s) => parseInfo(await getJSON(`${s.miner.url}/api/system/info`, timeoutMs))),
    );
    if (run !== this.#run) return;

    const now = Date.now();
    const recent = (sample) => sample[0] >= now - CHART_WINDOW_MS;
    let total = 0;
    let anyOnline = false;
    results.forEach((result, idx) => {
      const s = this.states[idx];
      s.attempt = now;
      if (result.status === 'fulfilled') {
        const info = result.value;
        Object.assign(s, { info, error: null, lastOK: now, streaks: trackDomains(s.streaks, info, now) });
        this.#trackBlock(s, now);
        s.history.push([now, info.hashrateTHs, info.temp]);
        total += info.hashrateTHs ?? 0;
        anyOnline = true;
      } else {
        s.error = shortError(result.reason);
      }
      s.history = s.history.filter(recent);
    });
    if (anyOnline) this.fleetHistory.push([now, total]);
    this.fleetHistory = this.fleetHistory.filter(recent);
    this.lastPoll = now;
  }

  /**
   * Remembers the job height before blockFound flips, then asks mempool for the
   * coinbase paying the miner's address to get the exact block hash.
   */
  #trackBlock(s, now) {
    if (!(s.info.blockFound > 0)) {
      Object.assign(s, { heightBeforeFind: s.info.blockHeight, block: null, lastBlockLookup: 0 });
      return;
    }
    if (!s.block && s.heightBeforeFind !== null) s.block = { hash: null, height: s.heightBeforeFind };
    if (s.block?.hash || !s.info.payoutAddress || now - s.lastBlockLookup < BLOCK_LOOKUP_INTERVAL_MS) return;
    s.lastBlockLookup = now;
    const base = this.config.mempool_url || LOCAL_MEMPOOL;
    getJSON(`${base}/api/address/${encodeURIComponent(s.info.payoutAddress)}/txs`, 8000)
      .then((txs) => {
        const found = coinbaseBlock(txs);
        if (found && s.info.blockFound > 0) s.block = found;
      })
      .catch((e) => console.error(`block lookup failed: ${shortError(e)}`));
  }

  snapshot() {
    const now = Date.now();
    const { refresh_seconds: refresh, timeout_seconds: timeout, tariff_brl_kwh: tariff } = this.config;
    const staleAfterMs = (2 * refresh + timeout) * 1000;
    return {
      now,
      lastPoll: this.lastPoll,
      config: this.config,
      summary: fleetSummary(this.states, tariff),
      fleetHistory: this.fleetHistory,
      miners: this.states.map((s) => {
        const { payoutAddress, asicDomains = [], ...info } = s.info ?? {};
        return {
          name: s.miner.name,
          url: s.miner.url,
          health: health(s, now, staleAfterMs),
          info: s.info ? info : null,
          asicCount: asicDomains.length,
          deadDomains: deadDomains(s.streaks),
          error: s.error,
          lastOK: s.lastOK,
          history: s.history,
        };
      }),
    };
  }
}
