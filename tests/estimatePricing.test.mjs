import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateTotals, newLine } from '../src/lib/estimation.js';
import { quoteFromEstimate } from '../src/lib/estimateToQuote.js';
import { pricingFromQuote } from '../src/lib/pricing.js';

const estimate = {
  productPricingMode: 'combined',
  withGst: true,
  lines: [
    { key: 'panel', kind: 'product', refId: 'p1', name: 'Panel', qty: 2, rate: 500, gstPercent: 12 },
    { key: 'mount', kind: 'service', name: 'Mounting', qty: 1, rate: 500, gstPercent: 18 },
    { key: 'cable', kind: 'product', refId: 'p2', name: 'Cable', qty: 2, rate: 200, gstPercent: 0 },
  ],
  pricingGroups: [{ id: 'a', price: 1200, gstPercent: 5, memberKeys: ['panel', 'mount'] }],
};

test('estimates charge grouped members once at the group tax rate', () => {
  const totals = estimateTotals(estimate.lines, estimate.withGst, estimate);
  assert.deepEqual(totals.rows.map((row) => row.name), ['Panel + Mounting', 'Cable']);
  assert.equal(totals.subtotal, 1600);
  assert.equal(totals.total, 1660);
  assert.equal(estimateTotals(estimate.lines, false, estimate).total, 1600);
  assert.equal(estimateTotals(estimate.lines, true).total, 2110);
  assert.equal(newLine('product', { key: '' }).key.length > 0, true);
  assert.equal(newLine('product', { key: 'saved' }).key, 'saved');
});

test('proposal conversion keeps pricing groups editable and preserves the estimate total', () => {
  const catalog = {
    products: [{ id: 'p1', category: 'panels', watts: 575 }, { id: 'p2', category: 'cables' }],
    categories: [{ id: 'panels', name: 'Solar modules', type: 'panels' }, { id: 'cables', name: 'Cable' }],
  };
  const quote = quoteFromEstimate(estimate, catalog);
  assert.equal(quote.productPricingMode, 'combined');
  assert.deepEqual(quote.pricingGroups[0].memberKeys, ['material:panels', 'extra:0']);
  assert.equal(quote.items[0].panel.watts, 575);
  assert.equal(pricingFromQuote(quote).total, 1660);
  assert.equal(pricingFromQuote({ ...quote, productPricingMode: 'separate' }).total, 2110);
});
