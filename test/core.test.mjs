import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blockOdds, coinbaseBlock, deadDomains, fleetSummary, health, parseDiff, parseInfo, trackDomains, validateConfig,
} from '../solo-mining-monitor/hooks/app/core.mjs';

const raw = {
  hashRate: 1000, expectedHashrate: 1071, power: 20, temp: 50, vrTemp: 70, uptimeSeconds: 6000,
  sharesAccepted: 99, sharesRejected: 1, bestDiff: '128.42M', networkDifficulty: 126670117964737,
  blockFound: 0, overheat_mode: 0, stratumUser: 'bc1qexample.worker',
  hashrateMonitor: { asics: [{ domains: [250, 0, 250, 250] }] },
};
const stateOf = (over = {}, extra = {}) => ({
  miner: { name: 'A', url: 'http://10.0.0.1' }, info: parseInfo({ ...raw, ...over }),
  error: null, lastOK: 1000, attempt: 1000, streaks: {}, block: null, ...extra,
});

test('parses units, text difficulties and missing fields', () => {
  assert.equal(parseDiff('128.42M'), 128420000);
  assert.equal(parseDiff('abc'), null);
  const i = parseInfo(raw);
  assert.equal(i.hashrateTHs, 1);
  assert.equal(i.efficiency, 20);
  assert.equal(i.rejectRate, 0.01);
  assert.equal(i.payoutAddress, 'bc1qexample');
  assert.equal(parseInfo({}).temp, null);
});

test('health follows the thresholds', () => {
  const at = (over, extra, now = 1000) => health(stateOf(over, extra), now, 13000);
  assert.equal(at(), 'ok');
  assert.equal(at({ temp: 65 }), 'warning');
  assert.equal(at({ temp: 70 }), 'hot');
  assert.equal(at({ vrTemp: 80 }), 'warning');
  assert.equal(at({ vrTemp: 90 }), 'hot');
  assert.equal(at({ overheat_mode: 1 }), 'hot');
  assert.equal(at({ sharesAccepted: 98, sharesRejected: 2 }), 'warning');
  assert.equal(at({}, { error: 'timeout' }), 'offline');
  assert.equal(at({}, { attempt: null }), 'connecting');
  assert.equal(at({}, {}, 14001), 'stale');
});

test('a dead domain needs 6 samples, a minute, and 3 min of uptime', () => {
  const info = parseInfo(raw);
  let s = {};
  for (let k = 0; k < 12; k += 1) s = trackDomains(s, info, k * 5000);
  assert.deepEqual(deadDomains(s), []);
  s = trackDomains(s, info, 60000);
  assert.deepEqual(deadDomains(s), [{ asic: 0, domain: 1 }]);
  assert.deepEqual(trackDomains(s, parseInfo({ ...raw, uptimeSeconds: 100 }), 65000), {});
});

test('fleet totals skip offline miners but keep their records', () => {
  const sum = fleetSummary([stateOf(), stateOf({ bestDiff: 9e9, blockFound: 1 }, { error: 'timeout', block: { hash: 'ab', height: 1 } })], 1);
  assert.equal(sum.online, 1);
  assert.equal(sum.counted, 1);
  assert.equal(sum.hashrateTHs, 1);
  assert.ok(Math.abs(sum.monthlyCost - 14.4) < 1e-9);
  assert.equal(sum.bestDiff, 9e9);
  assert.deepEqual(sum.finders, [{ name: 'A', count: 1, block: 'ab' }]);
  assert.equal(fleetSummary([], 1).hashrateTHs, null);
  assert.equal(blockOdds(0, 1), null);
});

test('finds the newest coinbase', () => {
  const tx = (cb, hash) => ({ vin: [{ is_coinbase: cb }], status: { block_hash: hash, block_height: 5 } });
  assert.deepEqual(coinbaseBlock([tx(false, 'x'), tx(true, 'y')]), { hash: 'y', height: 5 });
  assert.equal(coinbaseBlock({}), null);
});

test('config is normalized and rejects bad input', () => {
  const c = validateConfig({ miners: [{ name: ' ', url: ' 192.168.1.5/ ' }] });
  assert.deepEqual(c.miners, [{ name: '192.168.1.5', url: 'http://192.168.1.5' }]);
  assert.equal(c.refresh_seconds, 5);
  assert.equal(c.currency, '$');
  const bad = (x) => assert.throws(() => validateConfig(x));
  bad(null);
  bad({ miners: [{ url: 'file:///etc/passwd' }] });
  bad({ miners: [{ url: 'javascript://x' }] });
  bad({ miners: [{ url: '1.1.1.1' }, { url: 'http://1.1.1.1/' }] });
  bad({ miners: [], refresh_seconds: 0 });
  bad({ miners: [], tariff_kwh: 'x' });
});

test('settings from version 1.0 keep their price in reais', () => {
  const c = validateConfig({ miners: [], tariff_brl_kwh: 1.04 });
  assert.equal(c.tariff_kwh, 1.04);
  assert.equal(c.currency, 'R$');
  assert.deepEqual(validateConfig(c), c);
});
