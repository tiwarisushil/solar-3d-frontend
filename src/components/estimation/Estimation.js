'use client';

// Estimation: pick products, packages and services (or type your own lines), choose with or without GST, and
// save the estimate or download a PDF built in the browser.
import { ArrowLeft, Check, ChevronDown, Circle, Download, Eye, FileOutput, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/energy';
import { estimatePricingMembers, estimateTotals, getPreferredPricingMode, newLine, prefilledPricingGroup, setPreferredPricingMode } from '@/lib/estimation';
import { useSession } from '@/lib/session';
import { useCan } from '@/lib/useCan';
import { useResource } from '@/lib/useResource';
import { Alert, Button, Card, CardHeader, FormField, IconButton, Input, LoadingBlock, NumField, Select, Textarea, Toggle, cx, openPdfViewer, toast } from '../kit';
import { defaultTaxRate, taxName } from '@/lib/tax';
import { emptyPricingGroup } from '@/lib/pricingGroups';
import ProductPricing from '../steps/PricingGroups';
import ConvertEstimateDialog from './ConvertEstimateDialog';

const today = () => new Date().toISOString().slice(0, 10);
const KIND = { packages: 'package', products: 'product', services: 'service' };
const cell = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-base text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand-muted/60 sm:text-sm';
const itemColumns = 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_4rem_6.5rem_7rem_2rem]';

/** `/dashboard/estimation/new` starts an estimate; `/dashboard/estimation/<id>` opens a saved one. */
export default function Estimation({ id }) {
  const saved = useResource(id && id !== 'new' ? `/api/estimates/${id}` : null);
  if (id && id !== 'new') {
    if (saved.loading) return <LoadingBlock />;
    if (saved.error || !saved.data) return <Alert tone="error">{saved.error || 'Estimate not found'}</Alert>;
  }
  return <Editor key={saved.data?.id || 'new'} initial={saved.data} />;
}

function Editor({ initial }) {
  const router = useRouter();
  const company = useSession((s) => s.company);
  const currency = company?.currency || 'INR';
  const money = (v) => formatMoney(v, currency, { decimals: 2 });

  const clients = useResource('/api/clients?limit=500');
  const products = useResource('/api/products');
  const packages = useResource('/api/packages');
  const charges = useResource('/api/installation-charges');
  const categories = useResource('/api/categories');

  const [savedId, setSavedId] = useState(initial?.id || '');
  const [clientMode, setClientMode] = useState(initial && !initial.client?.clientId ? 'manual' : 'existing'); // existing | manual
  const [clientId, setClientId] = useState(initial?.client?.clientId || '');
  const [manual, setManual] = useState({ name: initial?.client?.clientId ? '' : initial?.client?.name || '', phone: initial?.client?.clientId ? '' : initial?.client?.phone || '', address: initial?.client?.clientId ? '' : initial?.client?.address || '' });
  const [date, setDate] = useState(initial?.date || today);
  const [withGst, setWithGst] = useState(initial ? initial.withGst !== false : true);
  const [lines, setLines] = useState(() => (initial?.lines || []).map((l) => newLine(l.kind, l)));
  const [pricing, setPricing] = useState(() => ({ productPricingMode: initial?.productPricingMode || 'separate', pricingGroups: initial?.pricingGroups || [] }));
  const [notes, setNotes] = useState(initial?.notes || '');
  const [pdfAction, setPdfAction] = useState('');
  const pdfRequest = useRef(null);
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  const [editingLine, setEditingLine] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const autoGrouped = useRef(Boolean(initial));
  const may = useCan();
  useEffect(() => () => pdfRequest.current?.abort(), []);

  // New estimates start with the pricing mode the user picked last time (read after mount: localStorage is client-only).
  useEffect(() => {
    if (initial) return;
    const mode = getPreferredPricingMode();
    if (mode !== 'separate') setPricing((value) => ({ ...value, productPricingMode: mode }));
  }, [initial]);

  // No saved clients: go straight to typing one in.
  const noClients = !clients.loading && !clients.error && clients.data && !(clients.data.items || []).length;
  useEffect(() => {
    if (noClients && !initial) setClientMode('manual');
  }, [noClients, initial]);

  const clientList = useMemo(() => clients.data?.items || [], [clients.data]);
  const client = useMemo(() => {
    if (clientMode === 'manual') return manual;
    const c = clientList.find((x) => x.id === clientId);
    if (c) return { clientId: c.id, name: c.name, phone: c.phone, email: c.email, address: c.address };
    return initial?.client?.clientId === clientId ? initial.client : { name: '' }; // a saved client the list has not loaded (yet)
  }, [clientMode, manual, clientList, clientId, initial]);

  const totals = useMemo(() => estimateTotals(lines, withGst, pricing), [lines, withGst, pricing]);
  const pricingMembers = useMemo(() => estimatePricingMembers(lines), [lines]);
  const lineTotals = useMemo(() => new Map(totals.rows.filter((row) => row.kind !== 'group').map((row) => [row.key, row])), [totals.rows]);
  const groupOf = useMemo(() => new Map(totals.groups.flatMap((g) => g.memberKeys.map((k) => [k, g.name]))), [totals.groups]);
  const combined = pricing.productPricingMode === 'combined';

  /** A group with no items picked yet becomes one group of every item at today's price, instead of an empty ₹0 group. */
  const isBlankGroups = (groups) => !groups?.length || (groups.length === 1 && !groups[0].memberKeys?.length && !(Number(groups[0].price) > 0));
  const updatePricing = (patch) => {
    if (patch.productPricingMode) setPreferredPricingMode(patch.productPricingMode);
    setPricing((value) => {
      const next = { ...value, ...patch };
      if (patch.productPricingMode === 'combined' && pricingMembers.length && isBlankGroups(next.pricingGroups) && next.pricingGroups?.length) {
        autoGrouped.current = true;
        next.pricingGroups = [prefilledPricingGroup(next.pricingGroups[0], pricingMembers)];
      }
      return next;
    });
  };
  // Combined was remembered from last time: build the first group once items exist.
  useEffect(() => {
    if (!combined || autoGrouped.current || !pricingMembers.length || pricing.pricingGroups.length) return;
    autoGrouped.current = true;
    setPricing((value) => ({ ...value, pricingGroups: [prefilledPricingGroup({ ...emptyPricingGroup(), gstPercent: defaultTaxRate() }, pricingMembers)] }));
  }, [combined, pricingMembers, pricing.pricingGroups.length]);

  const productName = useMemo(() => new Map((products.data || []).map((p) => [p.id, p.name])), [products.data]);

  const setLine = (key, patch) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const removeLine = (key) => setLines((l) => l.filter((x) => x.key !== key));
  const addCustomLine = (name = '') => {
    const line = newLine('custom', name ? { name } : {});
    setLines((current) => [...current, line]);
    setEditingLine(line.key);
  };
  /** Adds the catalog entry, or one more of it when it is already in the estimate. */
  const addEntry = (kind, refId, fields) => setLines((l) => (refId && l.some((x) => x.kind === kind && x.refId === refId) ? l.map((x) => (x.kind === kind && x.refId === refId ? { ...x, qty: (Number(x.qty) || 0) + 1 } : x)) : [...l, newLine(kind, { refId, ...fields })]));

  const fieldsFor = {
    packages: (p) => ({ name: p.name, detail: [p.kw ? `${p.kw} kW` : '', p.description, (p.items || []).length && `Includes: ${(p.items || []).map((i) => `${i.qty} × ${productName.get(String(i.productId?.id || i.productId)) || 'item'}`).join(', ')}`].filter(Boolean).join(' · '), unit: 'Set', rate: Number(p.price) || 0 }),
    products: (p) => ({ name: p.name, detail: [p.brand, p.model].filter(Boolean).join(' '), hsn: p.hsnCode || '', unit: p.unit || 'Nos', rate: Number(p.price) || 0, gstPercent: p.gstPercent ?? defaultTaxRate() }),
    services: (s) => ({ name: s.name, detail: s.description || '', hsn: s.sac || '', unit: 'Job', rate: Number(s.defaultPrice) || 0, gstPercent: s.gstPercent ?? defaultTaxRate() }),
  };

  const canExport = Boolean(client.name?.trim()) && lines.length > 0;
  const estimate = { client, date, withGst, lines, notes, ...pricing };
  const save = async () => {
    setSaving(true);
    try {
      const doc = savedId ? await api(`/api/estimates/${savedId}`, { method: 'PUT', body: estimate }) : await api('/api/estimates', { method: 'POST', body: estimate });
      toast.success('Estimate saved');
      if (!savedId) {
        setSavedId(doc.id);
        router.replace(`/dashboard/estimation/${doc.id}`);
      }
      setSaving(false);
      return true;
    } catch (e) {
      toast.error(e.message || 'Could not save the estimate');
    }
    setSaving(false);
    return false;
  };
  /** The proposal is made from the saved estimate, so what is on screen is saved first. */
  const convert = async () => {
    if (await save()) setConverting(true);
  };
  const exportPdf = async (action) => {
    if (pdfRequest.current) return;
    const request = new AbortController();
    pdfRequest.current = request;
    setPdfAction(action);
    try {
      const { buildEstimatePdfBlob } = await import('@/lib/estimationPdf');
      const { blob, filename } = await buildEstimatePdfBlob({ estimate, company, currency });
      if (request.signal.aborted) return;
      if (action === 'preview') {
        openPdfViewer({ title: `Estimate — ${client.name}`, blob, downloadName: filename });
      } else {
        const { downloadBlob } = await import('@/lib/invoicePdf');
        if (!request.signal.aborted) downloadBlob(blob, filename);
      }
    } catch (e) {
      if (!request.signal.aborted) {
        console.error(e);
        toast.error('The estimate PDF could not be created. Please try again.');
      }
    } finally {
      pdfRequest.current = null;
      if (!request.signal.aborted) setPdfAction('');
    }
  };

  const hasClient = Boolean(client.name?.trim());
  const hasItems = lines.length > 0;
  const blockedReason = !hasClient && !hasItems ? 'Choose a client and add at least one item first' : !hasClient ? 'Choose or enter a client first' : !hasItems ? 'Add at least one item first' : undefined;
  const pdfButtons = (
    <>
      <Button variant="secondary" icon={Eye} loading={pdfAction === 'preview'} disabled={!canExport || Boolean(pdfAction)} title={blockedReason} onClick={() => exportPdf('preview')} className="flex-1 justify-center">Preview PDF</Button>
      <IconButton icon={Download} label="Download PDF" title={blockedReason || 'Download PDF'} loading={pdfAction === 'download'} disabled={!canExport || Boolean(pdfAction)} onClick={() => exportPdf('download')} className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white" />
    </>
  );
  const saveLabel = savedId ? 'Save changes' : 'Save estimate';

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-28 lg:pb-8">
      <header>
        <Link href="/dashboard/estimation" className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" />All estimates
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{savedId ? 'Edit estimate' : 'New estimate'}</h1>
        <p className="mt-1 text-sm text-slate-500">Fill in the steps below. The total updates as you go.</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <Step n={1} title="Client" description="Who is this estimate for?" done={hasClient}>
            <div className="space-y-3 px-4 pb-4 sm:px-6">
              <Segmented
                label="Client type"
                value={clientMode}
                onChange={setClientMode}
                options={[['existing', 'Existing client'], ['manual', 'New client']]}
              />
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                {clientMode === 'existing' ? (
                  <FormField label="Client" hint={clients.error || (clients.loading ? 'Loading clients…' : '')}>
                    <Select value={clientId} onValue={setClientId}>
                      <option value="">Select a client…</option>
                      {clientList.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ''}</option>)}
                    </Select>
                  </FormField>
                ) : (
                  <FormField label="Client name" hint={noClients ? 'No saved clients yet, so enter the details here.' : ''}>
                    <Input maxLength={120} value={manual.name} placeholder="e.g. Ramesh Kumar" onValue={(name) => setManual((value) => ({ ...value, name }))} />
                  </FormField>
                )}
                <FormField label="Estimate date"><Input type="date" value={date} onValue={setDate} /></FormField>
                {clientMode === 'manual' && (
                  <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
                    <FormField label="Phone" optional><Input maxLength={40} value={manual.phone} onValue={(phone) => setManual((value) => ({ ...value, phone }))} /></FormField>
                    <FormField label="Address" optional><Input maxLength={400} value={manual.address} onValue={(address) => setManual((value) => ({ ...value, address }))} /></FormField>
                  </div>
                )}
              </div>
            </div>
          </Step>

          <Step n={2} title="Items" description="Search your packages, products and services, or add your own line." done={hasItems}>
            <ItemSearch categories={categories.data} sources={{ packages, products, services: charges }} fieldsFor={fieldsFor} lines={lines} money={money} onAdd={addEntry} onAddCustom={addCustomLine} onQty={(key, qty) => (qty > 0 ? setLine(key, { qty }) : removeLine(key))} />
            {hasItems ? (
              <>
                <div aria-hidden className={cx('hidden gap-3 bg-slate-50/80 px-6 py-2 text-xs font-medium text-slate-500 sm:grid', itemColumns)}>
                  <span>Item</span><span className="text-center">Qty</span><span className="text-right">Unit price</span><span className="text-right">Amount</span><span />
                </div>
                <ul className="divide-y divide-slate-100">
                  {lines.map((line) => {
                    const row = lineTotals.get(line.key);
                    const group = groupOf.get(line.key);
                    return (
                      <EstimateLine
                        key={line.key}
                        line={line}
                        amount={group ? 'In group price' : money(withGst ? row?.total : row?.amount)}
                        amountTitle={group ? `Priced together in “${group}” (step 3)` : withGst ? `Includes ${taxName()}` : undefined}
                        withGst={withGst}
                        editing={editingLine === line.key}
                        onEdit={() => setEditingLine(editingLine === line.key ? '' : line.key)}
                        onChange={(patch) => setLine(line.key, patch)}
                        onRemove={() => removeLine(line.key)}
                      />
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="mx-4 mb-1 rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500 sm:mx-6">
                No items yet. Pick from the list above to add them here.
              </p>
            )}
            <div className="px-4 py-3 sm:px-6">
              <Button variant="ghost" size="sm" icon={Plus} onClick={() => addCustomLine()}>Add item not in catalog</Button>
            </div>
          </Step>

          <Step n={3} title={`Pricing & ${taxName()}`} description="Choose whether tax is added, and optionally sell items at one combined price.">
            <div className="space-y-4 px-4 pb-4 sm:px-6">
              <Toggle checked={withGst} onChange={setWithGst} label={`Add ${taxName()}`} description={`Adds ${taxName()} to each item at its rate`} />
              <div className="rounded-lg border border-slate-200">
                <button
                  type="button"
                  aria-expanded={showAdvanced || combined}
                  onClick={() => setShowAdvanced((v) => !v)}
                  disabled={combined}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm font-medium text-slate-700 disabled:cursor-default"
                >
                  <span>
                    Advanced: combine items into one price
                    <span className="block text-xs font-normal text-slate-500">Show one package price on the PDF instead of a price for every item.</span>
                  </span>
                  {!combined && <ChevronDown className={cx('h-4 w-4 shrink-0 text-slate-400 transition-transform', showAdvanced && 'rotate-180')} aria-hidden />}
                </button>
                {(showAdvanced || combined) && (
                  <div className="border-t border-slate-100 p-3">
                    <ProductPricing
                      compact
                      showHelp
                      mode={pricing.productPricingMode}
                      groups={pricing.pricingGroups}
                      members={pricingMembers}
                      money={money}
                      documentLabel="estimate"
                      itemLabel="items"
                      groupTaxRate={defaultTaxRate()}
                      showGroupTax={withGst}
                      onChange={updatePricing}
                    />
                  </div>
                )}
              </div>
            </div>
          </Step>

          <Step n={4} title="Notes" description="Shown at the bottom of the PDF." optional>
            <div className="px-4 pb-4 sm:px-6">
              <Textarea aria-label="Estimate notes" rows={3} maxLength={1000} value={notes} onValue={setNotes} placeholder="e.g. Valid for 15 days. Subsidy not included." />
            </div>
          </Step>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-4">
          <Card>
            <CardHeader title="Summary" className="px-4 sm:px-5" />
            <div className="space-y-4 p-4 sm:p-5">
              <dl className="space-y-2 text-sm tabular-nums">
                <div className="flex justify-between gap-3"><dt className="text-slate-500">Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
                {withGst && <div className="flex justify-between gap-3"><dt className="text-slate-500">{taxName()}</dt><dd>{money(totals.gstTotal)}</dd></div>}
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-slate-200 pt-3 font-semibold text-slate-900">
                  <dt>Total</dt><dd className="text-xl tracking-tight">{money(totals.total)}</dd>
                </div>
              </dl>
              {(totals.groups.length > 0 || totals.gstGroups.length > 1) && (
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm text-slate-600 [&::-webkit-details-marker]:hidden">
                    Price breakdown <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <dl className="mt-2 space-y-1.5 text-xs text-slate-600 tabular-nums">
                    {totals.rows.filter((row) => row.kind === 'group').map((row) => (
                      <div key={row.key} className="flex justify-between gap-3"><dt className="min-w-0 break-words">{row.name}</dt><dd className="shrink-0">{money(row.amount)}</dd></div>
                    ))}
                    {totals.gstGroups.map((g) => (
                      <div key={g.rate} className="flex justify-between gap-3"><dt>{taxName()} at {g.rate}%</dt><dd>{money(g.gst)}</dd></div>
                    ))}
                  </dl>
                </details>
              )}
              {!canExport && (
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="mb-1.5 font-medium text-slate-700">Ready to save?</p>
                  <ul className="space-y-1">
                    <ChecklistItem done={hasClient}>Client (step 1)</ChecklistItem>
                    <ChecklistItem done={hasItems}>At least one item (step 2)</ChecklistItem>
                  </ul>
                </div>
              )}
              <div className="space-y-2">
                <Button variant="primary" icon={Save} loading={saving} disabled={!canExport} title={blockedReason} onClick={save} className="w-full justify-center">{saveLabel}</Button>
                <div className="flex gap-2">{pdfButtons}</div>
                {savedId && may('proposals', 'create') && (
                  <Button variant="secondary" icon={FileOutput} disabled={!canExport || saving} title={blockedReason} onClick={convert} className="w-full justify-center">Convert to proposal</Button>
                )}
              </div>
            </div>
          </Card>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden">
        <div className="min-w-0">
          <div className="text-xs text-slate-500">{canExport ? 'Total' : blockedReason}</div>
          <div className="truncate text-lg font-semibold tabular-nums text-slate-900">{money(totals.total)}</div>
        </div>
        <Button variant="primary" icon={Save} loading={saving} disabled={!canExport} title={blockedReason} onClick={save}>{saveLabel}</Button>
      </div>

      {converting && <ConvertEstimateDialog estimate={{ id: savedId, client, design: initial?.design }} onClose={() => setConverting(false)} />}
    </div>
  );
}

function Step({ n, title, description, done, optional, children }) {
  return (
    <Card>
      <section aria-labelledby={`step-${n}`}>
        <div className="flex items-start gap-3 px-4 pt-4 pb-3 sm:px-6">
          <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-semibold', done ? 'bg-emerald-100 text-emerald-700' : 'bg-brand-soft text-brand-ink')} aria-hidden>
            {done ? <Check className="h-4 w-4" /> : n}
          </span>
          <div className="min-w-0">
            <h2 id={`step-${n}`} className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <span className="sr-only">Step {n}: </span>{title}
              {optional && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">Optional</span>}
              {done && <span className="sr-only">(done)</span>}
            </h2>
            <p className="text-sm text-slate-500">{description}</p>
          </div>
        </div>
        {children}
      </section>
    </Card>
  );
}

function Segmented({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="inline-grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cx('h-8 rounded-md px-3 text-sm font-medium transition', value === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900')}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function ChecklistItem({ done, children }) {
  return (
    <li className={cx('flex items-center gap-2', done ? 'text-emerald-700' : 'text-slate-600')}>
      {done ? <Check className="h-4 w-4" aria-hidden /> : <Circle className="h-4 w-4 text-slate-300" aria-hidden />}
      {children}<span className="sr-only">{done ? ' (done)' : ' (missing)'}</span>
    </li>
  );
}

function EstimateLine({ line, amount, amountTitle, withGst, editing, onEdit, onChange, onRemove }) {
  const name = line.name.trim() || 'Untitled item';
  const editButton = useRef(null);
  return (
    <li className="px-4 py-3 sm:px-6">
      <div className={cx('grid items-center gap-2 sm:gap-3', itemColumns)}>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <div className={cx('truncate text-sm font-medium', line.name.trim() ? 'text-slate-900' : 'text-amber-700')} title={line.name.trim() ? name : 'Give this item a name (pencil button)'}>{name}</div>
          {line.detail && <div className="mt-0.5 truncate text-xs text-slate-500" title={line.detail}>{line.detail}</div>}
        </div>
        <label className="min-w-0">
          <span className="text-xs text-slate-500 sm:sr-only">Qty</span>
          <NumField aria-label={`Quantity for ${name}`} min={0} step="any" value={line.qty} onValue={(qty) => onChange({ qty })} className={cx(cell, 'text-center')} />
        </label>
        <label className="min-w-0">
          <span className="text-xs text-slate-500 sm:sr-only">Unit price</span>
          <NumField aria-label={`Unit price for ${name}`} min={0} step="any" value={line.rate} onValue={(rate) => onChange({ rate })} className={cx(cell, 'text-right')} />
        </label>
        <div className="self-end pb-2 text-right text-sm font-medium text-slate-900 tabular-nums sm:self-auto sm:pb-0" title={amountTitle}>{amount}</div>
        <IconButton ref={editButton} icon={Pencil} label={`Edit ${name}`} aria-expanded={editing} aria-controls={editing ? `details-${line.key}` : undefined} onClick={onEdit} className={cx('col-start-3 row-start-1 h-8 w-8 justify-self-end sm:col-start-auto sm:row-start-auto', editing && 'bg-brand-soft text-brand-ink')} />
      </div>
      {editing && (
        <div id={`details-${line.key}`} className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <FormField label="Item name"><Input autoFocus maxLength={140} value={line.name} onValue={(name) => onChange({ name })} /></FormField>
          <FormField label="Details" optional><Input maxLength={400} value={line.detail} onValue={(detail) => onChange({ detail })} /></FormField>
          {!line.refId && (line.kind === 'custom' || line.kind === 'service') && (
            <FormField label="Item type">
              <Select value={line.kind} onValue={(kind) => onChange({ kind, unit: kind === 'service' ? 'Job' : 'Nos' })}>
                <option value="custom">Custom item</option>
                <option value="service">Service</option>
              </Select>
            </FormField>
          )}
          {withGst && <FormField label={`${taxName()} (%)`}><NumField min={0} max={100} step="any" value={line.gstPercent} onValue={(gstPercent) => onChange({ gstPercent })} className={cell} /></FormField>}
          <div className="flex justify-between gap-2 sm:col-span-2">
            <Button variant="dangerGhost" size="sm" icon={Trash2} onClick={onRemove}>Remove item</Button>
            <Button variant="secondary" size="sm" onClick={() => { onEdit(); editButton.current?.focus(); }}>Done</Button>
          </div>
        </div>
      )}
    </li>
  );
}

const CATALOG_TABS = [['packages', 'Packages'], ['products', 'Products'], ['services', 'Services']];

/**
 * The whole catalog, always visible: one tab each for packages, products and services, a search box that filters the
 * open tab, and Add / − qty + on every row. A search with no match can be added as a custom item.
 */
function ItemSearch({ sources, categories, fieldsFor, lines, money, onAdd, onAddCustom, onQty }) {
  const firstWithItems = CATALOG_TABS.find(([t]) => (sources[t].data || []).length)?.[0];
  const [picked, setPicked] = useState('');
  const tab = picked || firstWithItems || 'packages';
  const [query, setQuery] = useState('');

  const categoryNames = new Map((categories || []).map((category) => [category.id, category.name]));
  const keywords = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filter = (t) => (sources[t].data || []).filter((entry) => {
    const category = categoryNames.get(entry.category?.id || entry.category);
    const terms = [entry.name, entry.brand, entry.model, entry.hsnCode, entry.description, category].filter(Boolean).join(' ').toLowerCase();
    return keywords.every((keyword) => terms.includes(keyword));
  });
  const counts = Object.fromEntries(CATALOG_TABS.map(([t]) => [t, filter(t).length]));
  const rows = filter(tab);
  const source = sources[tab];
  const customName = query.trim();

  return (
    <div className="mx-4 mb-3 overflow-hidden rounded-lg border border-slate-200 sm:mx-6">
      <div role="tablist" aria-label="Catalog" className="grid grid-cols-3 border-b border-slate-200 bg-slate-50">
        {CATALOG_TABS.map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-controls="estimate-catalog-panel"
            onClick={() => setPicked(t)}
            className={cx('-mb-px border-b-2 px-2 py-2.5 text-sm font-medium transition', tab === t ? 'border-brand bg-white text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}
          >
            {label} <span className={cx('ml-1 rounded-full px-1.5 text-xs', tab === t ? 'bg-brand-soft text-brand-ink' : 'bg-slate-200/70 text-slate-500')}>{counts[t]}</span>
          </button>
        ))}
      </div>

      <div id="estimate-catalog-panel" role="tabpanel">
        <div className="relative border-b border-slate-100 p-2">
          <Search className="pointer-events-none absolute top-1/2 left-5 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input
            type="search"
            aria-label={`Search ${tab}`}
            placeholder={`Search ${tab} by name, brand, category…`}
            autoComplete="off"
            value={query}
            onValue={setQuery}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (rows.length === 1) onAdd(KIND[tab], rows[0].id, fieldsFor[tab](rows[0]));
            }}
            className="pl-9"
          />
        </div>

        <ul aria-label={`${tab} list`} className="max-h-[min(22rem,50dvh)] divide-y divide-slate-100 overflow-y-auto">
          {rows.map((entry) => {
            const line = lines.find((l) => l.kind === KIND[tab] && l.refId === entry.id);
            const qty = Number(line?.qty) || 0;
            const price = tab === 'services' ? entry.defaultPrice : entry.price;
            const category = categoryNames.get(entry.category?.id || entry.category);
            const sub = [category, tab === 'products' && [entry.brand, entry.model].filter(Boolean).join(' '), tab === 'packages' && entry.kw && `${entry.kw} kW`].filter(Boolean).join(' · ');
            return (
              <li key={entry.id} className={cx('flex items-center gap-3 px-3 py-2.5', qty > 0 && 'bg-emerald-50/50')}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900" title={entry.name}>{entry.name}</div>
                  {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
                </div>
                <div className="shrink-0 text-right text-sm tabular-nums text-slate-700">{money(price || 0)}</div>
                {qty > 0 ? (
                  <div className="flex shrink-0 items-center rounded-lg border border-emerald-200 bg-white" role="group" aria-label={`Quantity of ${entry.name}`}>
                    <button type="button" aria-label={`One less ${entry.name}`} onClick={() => onQty(line.key, qty - 1)} className="grid h-8 w-8 place-items-center text-slate-600 hover:text-slate-900">−</button>
                    <span className="min-w-6 text-center text-sm font-semibold tabular-nums text-emerald-700" aria-live="polite">{qty}</span>
                    <button type="button" aria-label={`One more ${entry.name}`} onClick={() => onQty(line.key, qty + 1)} className="grid h-8 w-8 place-items-center text-slate-600 hover:text-slate-900">+</button>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" icon={Plus} aria-label={`Add ${entry.name}`} onClick={() => onAdd(KIND[tab], entry.id, fieldsFor[tab](entry))} className="w-[6.5rem] justify-center">Add</Button>
                )}
              </li>
            );
          })}
        </ul>

        {!rows.length && (
          <p className="px-3 py-5 text-center text-sm text-slate-500" role="status">
            {source.loading ? 'Loading…' : source.error ? `${CATALOG_TABS.find(([t]) => t === tab)[1]} could not load.` : query ? `No ${tab} match “${customName}”.` : `No ${tab} in your catalog yet.`}
          </p>
        )}
        {customName && (
          <div className="border-t border-slate-100 px-3 py-2">
            <Button variant="ghost" size="sm" icon={Plus} onClick={() => { onAddCustom(customName); setQuery(''); }}>
              Add “{customName}” as a custom item
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
