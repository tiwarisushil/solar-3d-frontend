'use client';

// Every pole (column) of one base with its own height, measured from the roof it stands on. A base
// over two levels (main roof + stair room) has short poles on the upper level and long ones below.
import { cx } from '../ui';

const FT = 3.281;
const cut = (h) => Math.ceil(h * 20) / 20; // cut to 50 mm, like the cut list

/** Metres / feet switch for the pole heights. */
export function UnitSwitch({ value, onChange }) {
  return (
    <div role="group" aria-label="Unit" className="inline-grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
      {[['m', 'Meter'], ['ft', 'Feet']].map(([k, label]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={cx('h-7 rounded-md px-3 text-sm font-medium transition', value === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** `unit`: 'm' or 'ft' shows only that one; left out, both. */
export default function PoleHeights({ table: t, sections, className, unit }) {
  const name = new Map((sections || []).map((s) => [s.id, s.name || (s.deck ? 'Raised roof' : 'Roof')]));
  const perLine = t.joins?.length || 0;
  const lines = Array.from({ length: Math.floor(t.legs.length / 2) }, (_, j) => ({
    front: t.legs[2 * j],
    back: t.legs[2 * j + 1],
    mids: (t.midLegs || []).slice(j * perLine, (j + 1) * perLine),
  }));
  const all = [...t.legs, ...(t.midLegs || [])];
  const levels = new Set(all.map((l) => l.on));
  const total = all.reduce((a, l) => a + cut(l.h), 0);
  const cell = (l) => (l ? (
    <>
      {unit === 'ft'
        ? <b className="tabular-nums text-slate-900">{(l.h * FT).toFixed(1)} ft</b>
        : <b className="tabular-nums text-slate-900">{cut(l.h).toFixed(2)} m</b>}
      {!unit && <span className="ml-1 tabular-nums text-slate-500">{(l.h * FT).toFixed(1)} ft</span>}
      {levels.size > 1 && <span className="mt-0.5 block text-[10px] text-slate-500">on {name.get(l.on) || 'roof'}</span>}
    </>
  ) : '—');

  return (
    <div className={cx('space-y-2', className || 'text-xs')}>
      {levels.size > 1 && <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">This base spans {levels.size} roof levels, so its poles have different heights.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="py-1.5 pr-2 font-medium">Line</th>
              <th className="py-1.5 pr-2 font-medium">Front</th>
              {Array.from({ length: perLine }, (_, k) => <th key={k} className="py-1.5 pr-2 font-medium">Support {k + 1}</th>)}
              <th className="py-1.5 font-medium">Back</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((ln, j) => (
              <tr key={j}>
                <td className="py-1.5 pr-2 font-medium text-slate-700">{j + 1}</td>
                <td className="py-1.5 pr-2">{cell(ln.front)}</td>
                {Array.from({ length: perLine }, (_, k) => <td key={k} className="py-1.5 pr-2">{cell(ln.mids[k])}</td>)}
                <td className="py-1.5">{cell(ln.back)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        {all.length} columns · {unit === 'ft' ? `${(total * FT).toFixed(1)} ft` : unit === 'm' ? `${total.toFixed(2)} m` : `${total.toFixed(2)} m (${(total * FT).toFixed(1)} ft)`} in total. Line 1 is the left edge seen from the front. Heights are measured from the roof under each pole, rounded up to 5 cm for cutting.
      </p>
    </div>
  );
}
