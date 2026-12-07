// Estimation (Dashboard → Estimation): a quick price estimate built from products, packages and services.
import { groupNameFromMembers, isCombinedPricing, resolvePricingGroups } from './pricingGroups.js';
import { defaultTaxRate } from './tax.js';

// new lines start at the company's usual tax rate (Settings → Company profile); kept for imports
export const DEFAULT_ESTIMATE_GST = 18;

const money2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const nonNegative = (v) => Math.max(0, Number(v) || 0);

let seq = 0;
/** A fresh line. `kind`: product | package | service | custom. Prices are before GST. */
export function newLine(kind, fields = {}) {
  seq += 1;
  return { kind, name: '', detail: '', hsn: '', unit: 'Nos', qty: 1, rate: 0, gstPercent: defaultTaxRate(), ...fields, key: fields.key || `l${Date.now().toString(36)}${seq}` };
}

export function estimatePricingMembers(lines = []) {
  return lines.filter((l) => l.key && l.name?.trim()).map((l) => ({
    key: l.key, label: l.name.trim(), amount: money2(nonNegative(l.qty) * nonNegative(l.rate)),
  }));
}

/**
 * Lines with their amounts, GST grouped by rate, and the totals. With `withGst` off nothing is taxed and the lines
 * add up as they are.
 */
export function estimateTotals(lines = [], withGst, pricing) {
  const groups = isCombinedPricing(pricing) ? resolvePricingGroups(pricing.pricingGroups, estimatePricingMembers(lines)) : [];
  const groupedKeys = new Set(groups.flatMap((g) => g.memberKeys));
  const groupLines = groups.map((g) => ({ key: g.id, kind: 'group', name: g.name, qty: 1, unit: 'Set', rate: g.price, gstPercent: g.gstPercent ?? DEFAULT_ESTIMATE_GST }));
  const rows = [...groupLines, ...lines.filter((l) => !groupedKeys.has(l.key))].map((l) => {
    const amount = money2(nonNegative(l.qty) * nonNegative(l.rate));
    const rate = withGst ? nonNegative(l.gstPercent) : 0;
    const gst = money2((amount * rate) / 100);
    return { ...l, amount, gstRate: rate, gst, total: money2(amount + gst) };
  });
  const subtotal = money2(rows.reduce((a, r) => a + r.amount, 0));
  const byRate = new Map();
  for (const r of rows) {
    if (!withGst || !(r.gstRate > 0)) continue;
    const g = byRate.get(r.gstRate) || { rate: r.gstRate, taxable: 0, gst: 0 };
    g.taxable = money2(g.taxable + r.amount);
    g.gst = money2(g.gst + r.gst);
    byRate.set(r.gstRate, g);
  }
  const gstGroups = [...byRate.values()].sort((a, b) => a.rate - b.rate);
  const gstTotal = money2(gstGroups.reduce((a, g) => a + g.gst, 0));
  return { rows, groups, groupedKeys, subtotal, gstGroups, gstTotal, total: money2(subtotal + gstTotal) };
}

// The pricing mode the user last picked; new estimates start with it.
const PRICING_MODE_KEY = 'estimation.pricingMode';
const PRICING_MODES = ['separate', 'combined'];

export function getPreferredPricingMode() {
  try {
    const value = globalThis.localStorage?.getItem(PRICING_MODE_KEY);
    return PRICING_MODES.includes(value) ? value : 'separate';
  } catch {
    return 'separate';
  }
}

export function setPreferredPricingMode(mode) {
  if (!PRICING_MODES.includes(mode)) return;
  try {
    globalThis.localStorage?.setItem(PRICING_MODE_KEY, mode);
  } catch {
    // storage unavailable (private mode, quota); the preference is simply not kept
  }
}

/** A first combined group holding every named line, priced at what those lines cost separately. */
export function prefilledPricingGroup(group, members = []) {
  const memberKeys = members.map((m) => m.key);
  return {
    ...group,
    memberKeys,
    name: groupNameFromMembers(memberKeys, members),
    price: money2(members.reduce((a, m) => a + (Number(m.amount) || 0), 0)),
  };
}
