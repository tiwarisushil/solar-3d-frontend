import assert from 'node:assert/strict';
import test from 'node:test';
import { buildItems } from '../src/lib/estimateToQuote.js';
import { pricingFromQuote, quoteProductLines } from '../src/lib/pricing.js';

const quote = {
  pricingMode: 'custom',
  productPricingMode: 'combined',
  materials: {
    panels: { productId: 'p1', name: '575 W panel', category: 'Solar panels', qty: 4, price: 100 },
    inverter: { productId: 'p2', name: '3 kW inverter', category: 'Inverter', qty: 1, price: 200 },
  },
  extraItems: [{ name: 'Mounting kit', qty: 1, price: 100 }, { name: 'Spare cable', qty: 2, price: 25 }],
  pricingGroups: [{ id: 'group', price: 425, memberKeys: ['material:panels', 'extra:0'] }],
  gstPercent: 18,
  floorCost: 50,
  installationCharges: [{ name: 'Installation', price: 75 }],
  discount: 10,
  discountIsPercent: true,
};
quote.items = buildItems(quote);

test('combined pricing charges the group once and applies discount and tax to the new subtotal', () => {
  const saved = JSON.parse(JSON.stringify(quote));
  const products = quoteProductLines(saved).map(({ name, amount }) => [name, amount]);
  assert.deepEqual(products, [['Solar panels + Mounting kit', 425], ['Inverter', 200], ['Spare cable', 50]]);
  const pricing = pricingFromQuote(saved);
  assert.equal(pricing.subtotal, 720);
  assert.equal(pricing.gstTotal, 129.6);
  assert.equal(pricing.total, 849.6);
  assert.equal(pricingFromQuote({ ...saved, withGst: false }).total, 720);
});

test('separate pricing remains the default and empty groups never add a charge', () => {
  const legacy = { ...quote, productPricingMode: undefined, discount: 0, withGst: false };
  assert.equal(pricingFromQuote(legacy).total, 875);
  const staleGroup = { id: 'stale', price: 800, memberKeys: ['material:removed'] };
  assert.equal(pricingFromQuote({ ...legacy, productPricingMode: 'combined', pricingGroups: [staleGroup] }).total, 875);
});

test('package pricing ignores saved custom groups', () => {
  const pkg = { ...quote, pricingMode: 'package', packageId: 'pkg', packagePrice: 1000 };
  pkg.items = buildItems(pkg);
  assert.deepEqual(pricingFromQuote(pkg), pricingFromQuote({ ...pkg, productPricingMode: 'separate' }));
});
