'use client';

import { Plus, Trash2 } from 'lucide-react';
import { claimedMemberKeys, emptyPricingGroup, groupNameFromMembers } from '@/lib/pricingGroups';
import { taxName } from '@/lib/tax';
import { NumField } from '../kit';
import { cx } from '../ui';

/**
 * Combined pricing: one or more named groups of products with a single sell price each.
 * Separate mode leaves every product priced on its own (this editor is hidden).
 */
export default function ProductPricing({ mode = 'separate', groups, members, money, readOnly, onChange, documentLabel = 'proposal', itemLabel = 'products', groupTaxRate, showGroupTax = false, compact = false, showHelp = false }) {
  const list = Array.isArray(groups) ? groups : [];
  const newGroup = () => ({ ...emptyPricingGroup(), ...(groupTaxRate != null ? { gstPercent: groupTaxRate } : {}) });
  return (
    <div className={compact ? undefined : 'rounded-xl border border-slate-200 bg-white p-4'}>
      {!compact && <div className="mb-1.5 text-sm font-medium text-slate-700">{itemLabel === 'products' ? 'Product pricing' : 'Item pricing'}</div>}
      <div role="group" aria-label="Pricing method" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1">
        {[['separate', 'Separate'], ['combined', 'Combined']].map(([value, label]) => (
          <button
            key={value}
            type="button"
            disabled={readOnly}
            aria-pressed={mode === value}
            onClick={() => {
              if (mode === value) return;
              onChange({ productPricingMode: value, ...(value === 'combined' && !list.length ? { pricingGroups: [newGroup()] } : {}) });
            }}
            className={cx('rounded-md font-semibold transition', compact ? 'h-8 text-sm' : 'h-10 text-[15px]', mode === value
              ? 'bg-brand text-brand-fg shadow-sm'
              : 'text-slate-700 hover:bg-white/70 hover:text-slate-900')}
          >
            {label}
          </button>
        ))}
      </div>
      {(!compact || showHelp) && <p className="mt-2 text-sm text-slate-600">
        {mode === 'combined'
          ? `Group ${itemLabel} and set one sell price per group for the ${documentLabel}.`
          : `Each line keeps its own unit price on the ${documentLabel}.`}
      </p>}
      {mode === 'combined' && (
        <div className="mt-3">
          <PricingGroups members={members} list={list} money={money} readOnly={readOnly} onChange={(pricingGroups) => onChange({ pricingGroups })} newGroup={newGroup} itemLabel={itemLabel} groupTaxRate={groupTaxRate} showGroupTax={showGroupTax} stacked={showHelp} />
        </div>
      )}
    </div>
  );
}

function PricingGroups({ members, list, money, readOnly, onChange, newGroup, itemLabel, groupTaxRate, showGroupTax, stacked = false }) {
  const patchGroup = (id, patch) => onChange(list.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const removeGroup = (id) => onChange(list.filter((g) => g.id !== id));
  const addGroup = () => onChange([...list, newGroup()]);

  const toggleMember = (group, key) => {
    const taken = claimedMemberKeys(list, group.id);
    if (!group.memberKeys.includes(key) && taken.has(key)) return;
    const memberKeys = group.memberKeys.includes(key)
      ? group.memberKeys.filter((k) => k !== key)
      : [...group.memberKeys, key];
    // name is always the joined product names
    patchGroup(group.id, { memberKeys, name: groupNameFromMembers(memberKeys, members) });
  };

  if (!members.length) {
    return <p className="text-sm text-slate-500">Add {itemLabel} first, then group them here.</p>;
  }

  return (
    <div className="space-y-3">
      {list.map((g) => {
        const taken = claimedMemberKeys(list, g.id);
        const selected = members.filter((m) => g.memberKeys.includes(m.key));
        const catalogSum = selected.reduce((a, m) => a + m.amount, 0);
        const autoName = groupNameFromMembers(g.memberKeys, members);
        return (
          <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className={stacked ? cx('grid items-end gap-2', showGroupTax ? 'grid-cols-[minmax(0,1fr)_4.5rem_auto]' : 'grid-cols-[minmax(0,1fr)_auto]') : 'flex flex-wrap items-start gap-2'}>
              <div className={stacked ? 'col-span-full min-w-0' : 'min-w-0 flex-1'}>
                <div className="text-xs font-medium text-slate-600">Group name</div>
                <div className={cx('mt-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold text-slate-900', stacked && 'break-words')}>
                  {autoName}
                </div>
              </div>
              <label className={cx('text-xs font-medium text-slate-600', stacked ? 'min-w-0' : 'w-36')}>
                Group price
                <NumField
                  min={0}
                  step="any"
                  disabled={readOnly}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold"
                  value={g.price ?? 0}
                  onValue={(v) => patchGroup(g.id, { price: v, name: autoName })}
                />
              </label>
              {showGroupTax && (
                <label className={cx('text-xs font-medium text-slate-600', stacked ? 'min-w-0' : 'w-20')}>
                  {taxName()} %
                  <NumField min={0} max={100} step="any" disabled={readOnly} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={g.gstPercent ?? groupTaxRate} onValue={(gstPercent) => patchGroup(g.id, { gstPercent })} />
                </label>
              )}
              {!readOnly && (
                <button type="button" title="Remove group" onClick={() => removeGroup(g.id)} className={cx(!stacked && 'mt-5', 'grid h-9 w-9 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600')}>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {catalogSum > 0 && (
              <p className="mt-1 text-[12px] text-slate-500">Separate prices total {money(catalogSum)}</p>
            )}
            <div className="mt-3 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{itemLabel} in this group</div>
              {members.map((m) => {
                const on = g.memberKeys.includes(m.key);
                const blocked = !on && taken.has(m.key);
                return (
                  <label
                    key={m.key}
                    className={cx(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-sm',
                      on ? 'border-brand bg-brand-soft/40' : blocked ? 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-50' : 'border-slate-200 hover:bg-slate-50',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--brand,#2563eb)]"
                      disabled={readOnly || blocked}
                      checked={on}
                      onChange={() => toggleMember(g, m.key)}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{m.label}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">{money(m.amount)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
      {!readOnly && (
        <button type="button" onClick={addGroup} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <Plus className="h-4 w-4" /> Add group
        </button>
      )}
      {!list.length && (
        <p className="text-sm text-amber-800">Add at least one group and pick {itemLabel}, or switch back to Separate pricing.</p>
      )}
    </div>
  );
}
