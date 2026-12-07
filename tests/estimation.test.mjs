// Estimation helpers: the remembered pricing mode and the prefilled combined group.
// Run: npm run test:estimation   (node:test; the app's ES modules are loaded with jiti)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, { alias: { '@': new URL('../src', import.meta.url).pathname } });
const { getPreferredPricingMode, setPreferredPricingMode, prefilledPricingGroup } = await jiti.import('../src/lib/estimation.js');

const memoryStorage = () => {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
};

beforeEach(() => { globalThis.localStorage = memoryStorage(); });

test('defaults to separate when nothing is stored', () => {
  assert.equal(getPreferredPricingMode(), 'separate');
});

test('remembers a valid mode', () => {
  setPreferredPricingMode('combined');
  assert.equal(getPreferredPricingMode(), 'combined');
  setPreferredPricingMode('separate');
  assert.equal(getPreferredPricingMode(), 'separate');
});

test('ignores invalid values', () => {
  setPreferredPricingMode('bogus');
  assert.equal(getPreferredPricingMode(), 'separate');
  globalThis.localStorage.setItem('estimation.pricingMode', 'weird');
  assert.equal(getPreferredPricingMode(), 'separate');
});

test('survives storage that throws', () => {
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.doesNotThrow(() => setPreferredPricingMode('combined'));
  assert.equal(getPreferredPricingMode(), 'separate');
});

test('survives missing storage (SSR)', () => {
  delete globalThis.localStorage;
  assert.equal(getPreferredPricingMode(), 'separate');
  assert.doesNotThrow(() => setPreferredPricingMode('combined'));
});

test('prefilled group holds every line at their combined price', () => {
  const members = [{ key: 'a', label: 'Panels', amount: 300000 }, { key: 'b', label: 'Inverter', amount: 200000.555 }];
  const group = prefilledPricingGroup({ id: 'pg1', price: 0, memberKeys: [], gstPercent: 18 }, members);
  assert.deepEqual(group.memberKeys, ['a', 'b']);
  assert.equal(group.price, 500000.56);
  assert.equal(group.name, 'Panels + Inverter');
  assert.equal(group.gstPercent, 18);
  assert.equal(group.id, 'pg1');
});
