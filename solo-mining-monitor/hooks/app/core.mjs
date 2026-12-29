// Pure logic: parsing AxeOS data, health rules and fleet totals.

export const CHART_WINDOW_MS = 600_000;
export const MEMPOOL_PORT = 3006;

export const THRESHOLDS = {
  asicWarn: 65, asicHot: 70,
  vrmWarn: 80, vrmHot: 90,
  rejectWarn: 0.02,
};

// A dead ASIC voltage domain reads 0 GH/s and costs about 25% of hashrate.
// Zeros right after boot are normal, so the alert waits for 3 min of uptime
// and then for at least 6 zero samples spanning a minute.
export const DOMAIN_WATCH = { zeroBelow: 1, minUptimeS: 180, minSamples: 6, minDurationMs: 60_000 };

const SUFFIX = { k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18 };

/** Parses a difficulty sent as text, such as "128.42M". */
export function parseDiff(raw) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*([kKMGTPE])?\s*$/.exec(raw);
  if (!m) return null;
  return m[2] ? Math.round(Number(m[1]) * SUFFIX[m[2]]) : Number(m[1]);
}

/** Fields of GET /api/system/info that the monitor uses. Missing ones are null. */
export function parseInfo(json) {
  const num = (key) => {
    const v = json[key];
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'boolean') return Number(v);
    return typeof v === 'string' ? parseDiff(v) : null;
  };
  const int = (key) => { const v = num(key); return v === null ? null : Math.trunc(v); };
  const str = (key) => (typeof json[key] === 'string' && json[key] ? json[key] : null);

  const hashRate = num('hashRate');
  const power = num('power');
  const accepted = int('sharesAccepted');
  const rejected = int('sharesRejected');
  const hashrateTHs = hashRate === null ? null : hashRate / 1000;
  const asics = json.hashrateMonitor?.asics;

  return {
    asicModel: str('ASICModel'),
    version: str('version') ?? str('axeOSVersion'),
    hashRate,
    hashrateTHs,
    expectedHashrate: num('expectedHashrate'),
    power,
    efficiency: power !== null && hashrateTHs > 0 ? power / hashrateTHs : null,
    temp: num('temp'),
    vrTemp: num('vrTemp'),
    fanRPM: num('fanrpm'),
    fanSpeed: num('fanspeed'),
    frequency: num('frequency'),
    wifiRSSI: num('wifiRSSI'),
    networkDiff: num('networkDifficulty'),
    bestDiff: num('bestDiff'),
    bestSessionDiff: num('bestSessionDiff'),
    sharesAccepted: accepted,
    sharesRejected: rejected,
    rejectRate: accepted !== null && rejected !== null && accepted + rejected > 0
      ? rejected / (accepted + rejected) : null,
    uptimeSeconds: int('uptimeSeconds'),
    blockFound: int('blockFound'),
    blockHeight: int('blockHeight'),
    payoutAddress: str('stratumUser')?.split('.')[0] || null,
    overheat: (int('overheat_mode') ?? 0) !== 0,
    asicDomains: Array.isArray(asics)
      ? asics.map((a) => (Array.isArray(a?.domains) ? a.domains.filter((d) => typeof d === 'number') : []))
      : [],
  };
}

/** Returns the zero streaks after a new good reading, keyed "asic:domain". */
export function trackDomains(streaks, info, now) {
  const next = {};
  if ((info.uptimeSeconds ?? 0) < DOMAIN_WATCH.minUptimeS) return next;
  info.asicDomains.forEach((domains, asic) => domains.forEach((ghs, domain) => {
    if (ghs >= DOMAIN_WATCH.zeroBelow) return;
    const key = `${asic}:${domain}`;
    const since = streaks[key]?.since ?? now;
    const samples = (streaks[key]?.samples ?? 0) + 1;
    next[key] = {
      asic, domain, since, samples,
      confirmed: samples >= DOMAIN_WATCH.minSamples && now - since >= DOMAIN_WATCH.minDurationMs,
    };
  }));
  return next;
}

export const deadDomains = (streaks) => Object.values(streaks)
  .filter((s) => s.confirmed)
  .sort((a, b) => a.asic - b.asic || a.domain - b.domain)
  .map(({ asic, domain }) => ({ asic, domain }));

export const isOnline = (s) => s.error === null && s.info !== null;

export function health(s, now, staleAfterMs) {
  if (s.attempt === null) return 'connecting';
  if (!isOnline(s)) return 'offline';
  if (now - s.lastOK > staleAfterMs) return 'stale';
  const { overheat, temp, vrTemp, rejectRate } = s.info;
  if (overheat || temp >= THRESHOLDS.asicHot || vrTemp >= THRESHOLDS.vrmHot) return 'hot';
  if (deadDomains(s.streaks).length > 0) return 'warning';
  if (temp >= THRESHOLDS.asicWarn || vrTemp >= THRESHOLDS.vrmWarn || rejectRate >= THRESHOLDS.rejectWarn) return 'warning';
  return 'ok';
}

/**
 * Odds of finding a block solo. A block needs on average
 * networkDifficulty × 2^32 hashes, so the chance within t seconds is
 * 1 − exp(−H·t / (D × 2^32)).
 */
export function blockOdds(hashrateTHs, networkDiff) {
  if (!(hashrateTHs > 0) || !(networkDiff > 0)) return null;
  const perSec = (hashrateTHs * 1e12) / (networkDiff * 2 ** 32);
  const within = (sec) => -Math.expm1(-perSec * sec);
  return {
    perDay: within(86_400),
    perMonth: within(30 * 86_400),
    perYear: within(365 * 86_400),
    expectedYears: 1 / perSec / (365 * 86_400),
  };
}

/**
 * Hashrate, power, efficiency and cost cover only miners that are online and
 * report both hashrate and power. Best diff is the highest record, not a sum.
 */
export function fleetSummary(states, tariff) {
  const sum = {
    total: states.length, online: 0, counted: 0,
    hashrateTHs: null, powerW: null, efficiency: null, monthlyCost: null,
    bestDiff: null, networkDiff: null, odds: null, blocksFound: null, finders: [],
  };
  let th = 0;
  let watts = 0;
  for (const s of states) {
    const i = s.info;
    if (!i) continue;
    if (i.bestDiff !== null) sum.bestDiff = Math.max(sum.bestDiff ?? 0, i.bestDiff);
    if (i.blockFound !== null) {
      sum.blocksFound = (sum.blocksFound ?? 0) + i.blockFound;
      if (i.blockFound > 0) {
        sum.finders.push({ name: s.miner.name, count: i.blockFound, block: s.block?.hash ?? s.block?.height ?? null });
      }
    }
    if (!isOnline(s)) continue;
    sum.online += 1;
    if (i.networkDiff !== null) sum.networkDiff = Math.max(sum.networkDiff ?? 0, i.networkDiff);
    if (!(i.hashrateTHs >= 0) || !(i.power >= 0) || i.hashrateTHs === null || i.power === null) continue;
    sum.counted += 1;
    th += i.hashrateTHs;
    watts += i.power;
  }
  if (sum.counted === 0) return sum;
  sum.hashrateTHs = th;
  sum.powerW = watts;
  sum.monthlyCost = (watts / 1000) * 24 * 30 * tariff;
  if (th > 0) sum.efficiency = watts / th;
  sum.odds = blockOdds(th, sum.networkDiff);
  return sum;
}

/** Newest confirmed coinbase transaction: in solo mining, the block found. */
export function coinbaseBlock(txs) {
  for (const tx of Array.isArray(txs) ? txs : []) {
    if (tx?.vin?.[0]?.is_coinbase === true && tx.status?.block_hash) {
      return { hash: tx.status.block_hash, height: tx.status.block_height ?? null };
    }
  }
  return null;
}

export const DEFAULT_CONFIG = {
  miners: [], refresh_seconds: 5, timeout_seconds: 3, tariff_kwh: 0.15, currency: '$', mempool_url: '',
};

function httpURL(raw, what) {
  let text = String(raw ?? '').trim();
  if (!text.includes('://')) text = `http://${text}`;
  let url;
  try { url = new URL(text); } catch { throw new Error(`${what}: invalid address`); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${what}: invalid address`);
  }
  return url.origin;
}

function inRange(value, fallback, min, max, what) {
  const n = value === undefined ? fallback : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) {
    throw new Error(`${what} must be between ${min} and ${max}`);
  }
  return n;
}

/** Fills defaults, normalizes URLs and throws a readable error if invalid. */
export function validateConfig(raw) {
  if (typeof raw !== 'object' || raw === null || !Array.isArray(raw.miners)) throw new Error('invalid configuration');
  if (raw.miners.length > 50) throw new Error('at most 50 miners');
  const miners = raw.miners.map((m, i) => {
    if (!String(m?.url ?? '').trim()) throw new Error(`miner ${i + 1} has no IP`);
    const url = httpURL(m.url, `miner ${i + 1}`);
    return { name: String(m.name ?? '').trim().slice(0, 60) || new URL(url).host, url };
  });
  if (new Set(miners.map((m) => m.url)).size !== miners.length) throw new Error('two miners have the same IP');
  // Version 1.0 stored the price as tariff_brl_kwh, always in Brazilian reais.
  const legacyCurrency = raw.tariff_brl_kwh === undefined ? DEFAULT_CONFIG.currency : 'R$';
  return {
    miners,
    refresh_seconds: inRange(raw.refresh_seconds, 5, 2, 120, 'refresh interval'),
    timeout_seconds: inRange(raw.timeout_seconds, 3, 1, 30, 'timeout'),
    tariff_kwh: inRange(raw.tariff_kwh ?? raw.tariff_brl_kwh, DEFAULT_CONFIG.tariff_kwh, 0, 100_000, 'electricity price'),
    currency: String(raw.currency ?? legacyCurrency).trim().slice(0, 5),
    mempool_url: String(raw.mempool_url ?? '').trim() ? httpURL(raw.mempool_url, 'mempool') : '',
  };
}
