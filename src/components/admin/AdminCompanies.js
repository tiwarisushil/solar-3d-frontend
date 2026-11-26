'use client';

// Super admin: add companies and control their access, plan, limits and features.
import { Ban, Building, Building2, CheckCircle2, GitBranch, KeyRound, LogIn, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api, assetUrl } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useResource, usePaginatedResource } from '@/lib/useResource';
import { adminCompanyCreateSchema, adminCompanyUpdateSchema, newPassword, useValidation } from '@/lib/validation';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, FormField, FormModal, Input, NameInput, PhoneInput, LoadingBlock, LogoChip, PageHeader, PasswordInput, RowMenu, Select, Table, TablePagination, Tabs, Td, Textarea, Th, Toggle, Tr, formatDate, timeAgo, toast } from '../kit';

const PAGE_SIZE = 10;
import { PlanBadge, StatusBadge } from './shared';

const BLANK = { hasBranches: false, branchName: '', branchOwnerName: '', branchOwnerEmail: '', branchOwnerPassword: '', name: '', contactName: '', loginEmail: '', password: '', phone: '', alternatePhone: '', address: '', website: '', taxId: '', pan: '', planId: '', status: 'active', notes: '', limits: { maxConcurrentLogins: 2, maxBranches: 3, maxClients: 100, maxDesigns: 100 }, features: { pdfBranding: true, excelImport: true } };

// always has a letter and a digit, as the password rules require
const randomPassword = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const chars = letters + digits;
  const pick = (set, n) => set[n % set.length];
  const r = crypto.getRandomValues(new Uint32Array(12));
  const out = Array.from(r, (n) => pick(chars, n));
  out[0] = pick(letters, r[0]);
  out[1] = pick(digits, r[1]);
  return out.join('');
};

function CompanyForm({ company, onClose, onSaved }) {
  const plans = useResource('/api/admin/plans');
  const editing = Boolean(company?.id);
  const [form, setForm] = useState(() => (editing
    ? { ...BLANK, ...company, planId: company.planId || company.planDetail?.id || '', planName: (company.organizationName || company.name).slice(0, 80), priceMonthly: company.planDetail?.priceMonthly ?? 0, limits: { ...BLANK.limits, ...company.limits, ...(company.hasBranches && company.poolLogins != null ? { maxConcurrentLogins: company.poolLogins } : {}), maxBranches: company.maxBranches ?? 1, ...(company.maxClients != null ? { maxClients: company.maxClients } : {}), ...(company.maxDesigns != null ? { maxDesigns: company.maxDesigns } : {}) }, features: { ...BLANK.features, ...company.features } }
    : { ...BLANK, password: randomPassword(), branchOwnerPassword: randomPassword() }));
  const hasBranches = editing ? Boolean(company.hasBranches) : form.hasBranches;
  const [tab, setTab] = useState('profile');
  const [planTouched, setPlanTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const v = useValidation(editing ? adminCompanyUpdateSchema : adminCompanyCreateSchema, form);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const selectedPlan = (plans.data || []).find((p) => p.id === form.planId);
  const customPlan = editing || planTouched || selectedPlan?.kind === 'custom';

  const pickPlan = (planId, activateCustom = true) => {
    const p = (plans.data || []).find((x) => x.id === planId);
    if (activateCustom) setPlanTouched(true);
    setForm((f) => ({
      ...f,
      planId,
      planName: (editing ? company.organizationName || company.name : f.name || '').slice(0, 80),
      priceMonthly: p?.priceMonthly ?? f.priceMonthly ?? 0,
      limits: p && p.kind !== 'custom' ? { ...f.limits, maxConcurrentLogins: p.maxConcurrentLogins, ...(p.maxBranches != null ? { maxBranches: p.maxBranches } : {}), ...(p.maxClients != null ? { maxClients: p.maxClients } : {}), ...(p.maxDesigns != null ? { maxDesigns: p.maxDesigns } : {}) } : f.limits,
    }));
  };

  useEffect(() => {
    if (editing || form.planId || !plans.data?.length) return;
    const basic = plans.data.find((p) => p.code === 'basic') || plans.data[0];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (basic) pickPlan(basic.id, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans.data, editing]);

  const submit = async () => {
    const body = v.validate();
    if (!body) return setTab('profile');
    const payload = planTouched ? { ...body, customizePlan: true } : body;
    setBusy(true);
    setError('');
    try {
      const saved = editing ? await api(`/api/admin/companies/${company.id}`, { method: 'PATCH', body: payload }) : await api('/api/admin/companies', { method: 'POST', body: payload });
      onSaved(saved, editing ? null : {
        hasBranches: form.hasBranches,
        email: form.loginEmail,
        password: form.password,
        branchOwnerEmail: form.hasBranches ? form.branchOwnerEmail : '',
        branchOwnerPassword: form.hasBranches ? form.branchOwnerPassword : '',
      });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <FormModal open onClose={onClose} size="lg" title={editing ? `Edit ${company.name}` : 'Add a company'} description={editing ? undefined : 'Creates the company workspace and its sign-in.'} submitLabel={editing ? 'Save changes' : 'Create company'} busy={busy} error={error} onSubmit={submit} onInvalid={() => setTab('profile')} noValidate>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Company & sign-in' }, { id: 'access', label: 'Plan & limits' }, { id: 'features', label: 'Features' }]} />
      {/* keep every tab mounted so required fields still validate on submit */}
      <div className={tab === 'profile' ? 'grid gap-4 sm:grid-cols-2' : 'hidden'}>
        {editing ? (
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge tone={hasBranches ? 'blue' : 'slate'}>{hasBranches ? 'With branches' : 'Single company'}</Badge>
            {hasBranches && <span>The sign-in below is the owner of the branch {company.name}.</span>}
          </div>
        ) : (
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-sm font-medium text-slate-800">Will this company have branches?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { value: false, icon: Building, title: 'No — one company', text: 'One workspace and one sign-in. The owner runs everything, including masters.' },
                { value: true, icon: GitBranch, title: 'Yes — with branches', text: 'A company admin manages the masters and branches; each branch has its own owner with a different email.' },
              ].map((o) => {
                const on = form.hasBranches === o.value;
                const Icon = o.icon;
                return (
                  <button key={String(o.value)} type="button" aria-pressed={on} onClick={() => set({ hasBranches: o.value })}
                    className={`flex gap-3 rounded-xl border p-4 text-left transition-colors ${on ? 'border-brand bg-brand-soft/40 ring-1 ring-brand' : 'border-slate-200 hover:border-slate-300'}`}>
                    <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${on ? 'text-brand' : 'text-slate-400'}`} aria-hidden />
                    <span><span className="block text-sm font-semibold text-slate-900">{o.title}</span><span className="mt-0.5 block text-xs text-slate-500">{o.text}</span></span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <FormField label="Company name" className="sm:col-span-2" error={v.error('name')}><NameInput kind="business" maxLength={120} value={form.name} onValue={(x) => setForm((f) => ({ ...f, name: x, ...(!editing && (!planTouched || !f.planName) ? { planName: x.slice(0, 80) } : {}) }))} placeholder="Sunrise Solar Pvt Ltd" /></FormField>
        {editing && hasBranches && (
          <FormField label="Company admin email" hint="Signs in to the company dashboard: masters and every branch." error={v.error('adminEmail')} className="sm:col-span-2">
            <Input type="email" value={form.adminEmail || ''} onValue={(x) => set({ adminEmail: x })} />
          </FormField>
        )}
        <FormField label={editing ? (hasBranches ? 'Branch owner email' : 'Owner sign-in email') : hasBranches ? 'Company admin email' : 'Owner sign-in email'} hint={!editing && hasBranches ? 'Signs in to the company dashboard: masters and every branch.' : undefined} error={v.error('loginEmail')}><Input type="email" value={form.loginEmail} onValue={(x) => set({ loginEmail: x })} placeholder={hasBranches && !editing ? 'admin@company.com' : 'owner@company.com'} /></FormField>
        {editing ? <FormField label="Contact person" optional error={v.error('contactName')}><NameInput value={form.contactName} onValue={(x) => set({ contactName: x })} /></FormField> : (
          <FormField label="Temporary password" hint="Share it with the company; they can change it after signing in." error={v.error('password')}>
            <div className="flex gap-2"><PasswordInput defaultVisible value={form.password} onValue={(x) => set({ password: x })} className="min-w-0 flex-1 font-mono" /><Button onClick={() => set({ password: randomPassword() })}>Generate</Button></div>
          </FormField>
        )}
        {!editing && <FormField label="Contact person" optional error={v.error('contactName')}><NameInput value={form.contactName} onValue={(x) => set({ contactName: x })} /></FormField>}
        <FormField label="Phone" optional error={v.error('phone')}><PhoneInput maxLength={20} value={form.phone} onValue={(x) => set({ phone: x })} /></FormField>
        <FormField label="Alternate phone" optional error={v.error('alternatePhone')}><PhoneInput maxLength={20} value={form.alternatePhone || ''} onValue={(x) => set({ alternatePhone: x })} /></FormField>
        <FormField label="Website" optional error={v.error('website')}><Input value={form.website} onValue={(x) => set({ website: x })} placeholder="www.company.com" /></FormField>
        <FormField label="GSTIN" optional error={v.error('taxId')}><Input maxLength={15} value={form.taxId} onValue={(x) => set({ taxId: x.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></FormField>
        <FormField label="PAN" optional error={v.error('pan')}><Input maxLength={10} value={form.pan || ''} onValue={(x) => set({ pan: x.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></FormField>
        <FormField label="Address" optional className="sm:col-span-2" error={v.error('address')}><Textarea rows={2} maxLength={400} value={form.address} onValue={(x) => set({ address: x })} /></FormField>
        {!editing && hasBranches && (
          <fieldset className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold text-slate-900">First branch</legend>
            <FormField label="Branch name" optional hint={`Defaults to “${form.name || 'Company'} — Main”.`} error={v.error('branchName')}><Input maxLength={120} value={form.branchName} onValue={(x) => set({ branchName: x })} placeholder="Pune HQ" /></FormField>
            <FormField label="Branch owner name" optional error={v.error('branchOwnerName')}><NameInput value={form.branchOwnerName} onValue={(x) => set({ branchOwnerName: x })} /></FormField>
            <FormField label="Branch owner email" hint="Their own sign-in — must differ from the company admin." error={v.error('branchOwnerEmail')}><Input type="email" value={form.branchOwnerEmail} onValue={(x) => set({ branchOwnerEmail: x })} placeholder="pune@company.com" /></FormField>
            <FormField label="Branch owner password" error={v.error('branchOwnerPassword')}>
              <div className="flex gap-2"><PasswordInput defaultVisible value={form.branchOwnerPassword} onValue={(x) => set({ branchOwnerPassword: x })} className="min-w-0 flex-1 font-mono" /><Button onClick={() => set({ branchOwnerPassword: randomPassword() })}>Generate</Button></div>
            </FormField>
          </fieldset>
        )}
      </div>
      <div className={tab === 'access' ? 'grid gap-4 sm:grid-cols-2' : 'hidden'}>
        <FormField label={editing ? 'Base plan' : 'Plan'} hint="Selecting a plan or changing its limits enables a custom name and price for this company.">
          <Select required value={form.planId} onValue={pickPlan}>
            <option value="">Choose a plan</option>
            {editing && selectedPlan?.kind === 'custom' && <option value={selectedPlan.id}>{selectedPlan.name} · ₹{selectedPlan.priceMonthly}/mo</option>}
            {(plans.data || []).filter((p) => p.active && p.kind === 'fixed').map((p) => <option key={p.id} value={p.id}>{p.name} · ₹{p.priceMonthly}/mo</option>)}
          </Select>
        </FormField>
        <FormField label="Status" hint="Suspended companies cannot sign in."><Select value={form.status} onValue={(v) => set({ status: v })}><option value="active">Active</option><option value="suspended">Suspended</option></Select></FormField>
        <>
          <FormField label="Custom plan name" hint={planTouched ? 'Defaults to the company name.' : 'Select a base plan or change a limit to edit this field.'} error={v.error('planName')}>
            <Input required disabled={!planTouched} maxLength={80} value={form.planName || ''} onValue={(x) => set({ planName: x })} />
          </FormField>
          <FormField label="Monthly price" hint={planTouched ? 'Defaults to the selected plan price.' : 'Select a base plan or change a limit to edit this field.'} error={v.error('priceMonthly')}>
            <Input required disabled={!planTouched} type="number" min={0} step="0.01" value={form.priceMonthly ?? ''} onValue={(x) => set({ priceMonthly: x })} />
          </FormField>
        </>
        <FormField label={hasBranches ? 'Concurrent sign-ins (whole company)' : 'Concurrent sign-ins'} hint={hasBranches ? 'Shared out between branches by the company admin; can’t be lower than what the branches already hold.' : customPlan ? 'Active devices (company + agents) for this custom plan.' : 'Active devices (company + agents). Copied from the plan.'}>
          <Input type="number" min={1} step="1" value={form.limits.maxConcurrentLogins} onValue={(x) => { setPlanTouched(true); set({ limits: { ...form.limits, maxConcurrentLogins: x } }); }} />
        </FormField>
        {hasBranches && (
          <FormField label="Maximum branches" hint="How many branch locations this company can create in the app.">
            <Input type="number" min={1} step="1" value={form.limits.maxBranches ?? 1} onValue={(x) => { setPlanTouched(true); set({ limits: { ...form.limits, maxBranches: x } }); }} />
          </FormField>
        )}
        <FormField label="Max clients (across all branches)" hint="One combined total for the whole company, not per branch.">
          <Input type="number" min={1} step="1" value={form.limits.maxClients ?? ''} onValue={(x) => { setPlanTouched(true); set({ limits: { ...form.limits, maxClients: x } }); }} />
        </FormField>
        <FormField label="Max designs (across all branches)" hint="One combined total of proposals for the whole company, not per branch.">
          <Input type="number" min={1} step="1" value={form.limits.maxDesigns ?? ''} onValue={(x) => { setPlanTouched(true); set({ limits: { ...form.limits, maxDesigns: x } }); }} />
        </FormField>
        <FormField label="Internal notes" optional hint="Only visible to super admins." className="sm:col-span-2"><Textarea value={form.notes} onValue={(v) => set({ notes: v })} maxLength={1000} /></FormField>
      </div>
      <div className={tab === 'features' ? 'space-y-5' : 'hidden'}>
        <Toggle label="Branded PDF proposals" description="Company logo, colours, e-signature and QR code on generated PDFs." checked={form.features.pdfBranding} onChange={(v) => set({ features: { ...form.features, pdfBranding: v } })} />
        <Toggle label="Excel import for solar panels" description="Bulk upload the panel catalog from .xlsx or .csv." checked={form.features.excelImport} onChange={(v) => set({ features: { ...form.features, excelImport: v } })} />
      </div>
    </FormModal>
  );
}

function PasswordModal({ company, onClose }) {
  const [password, setPassword] = useState(randomPassword);
  const [who, setWho] = useState('owner'); // with branches: this branch's owner, or the company admin
  const target = who === 'admin' ? company.adminEmail : company.loginEmail;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pwError = newPassword.safeParse(password).error?.issues[0]?.message;
  const [tried, setTried] = useState(false);
  const submit = async () => {
    setTried(true);
    if (pwError) return;
    setBusy(true);
    try {
      await api(`/api/admin/companies/${company.id}/password`, { method: 'POST', body: { password, who } });
      toast.success(`Password reset for ${target}`);
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <FormModal open onClose={onClose} size="sm" title="Reset password" description={`${company.name} · ${target}`} submitLabel="Reset password" busy={busy} error={error} onSubmit={submit} noValidate>
      {company.hasBranches && company.adminEmail && (
        <FormField label="Whose password">
          <Select value={who} onValue={setWho}>
            <option value="owner">Branch owner · {company.loginEmail}</option>
            <option value="admin">Company admin · {company.adminEmail}</option>
          </Select>
        </FormField>
      )}
      <FormField label="New password" hint="Copy it now — it is not shown again." error={tried ? pwError : undefined}>
        <div className="flex gap-2"><PasswordInput defaultVisible value={password} onValue={setPassword} className="min-w-0 flex-1 font-mono" /><Button onClick={() => setPassword(randomPassword())}>Generate</Button></div>
      </FormField>
    </FormModal>
  );
}

function groupAdminCompanyRows(companies) {
  const orgMap = new Map();
  const standalone = [];

  for (const c of companies) {
    const orgId = c.organization ? String(c.organization) : '';
    if (c.hasBranches && orgId) {
      if (!orgMap.has(orgId)) {
        orgMap.set(orgId, {
          type: 'organization',
          orgId,
          name: c.organizationName || c.name,
          adminEmail: c.adminEmail || '',
          branches: [],
        });
      }
      const g = orgMap.get(orgId);
      if (!g.adminEmail && c.adminEmail) g.adminEmail = c.adminEmail;
      g.branches.push(c);
    } else {
      standalone.push({ type: 'single', company: c });
    }
  }

  const orgRows = [...orgMap.values()].map((g) => {
    g.branches.sort((a, b) => a.name.localeCompare(b.name));
    const createdAt = g.branches.reduce((latest, b) => (latest && new Date(latest) > new Date(b.createdAt) ? latest : b.createdAt), null);
    return { ...g, createdAt };
  });

  const rows = [
    ...orgRows,
    ...standalone.map((s) => ({ ...s, createdAt: s.company.createdAt })),
  ];
  rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return rows;
}

function orgTotals(branches) {
  return branches.reduce(
    (acc, b) => ({
      clients: acc.clients + (b.counts?.clients ?? 0),
      designs: acc.designs + (b.counts?.designs ?? 0),
    }),
    { clients: 0, designs: 0 },
  );
}

function latestLogin(branches) {
  let best = null;
  for (const b of branches) {
    if (!b.lastLoginAt) continue;
    const t = new Date(b.lastLoginAt);
    if (!best || t > best) best = t;
  }
  return best;
}

function OrgCompanyRow({ group, onOpen, onEdit, onPassword, onStatus, onDelete }) {
  const primary = group.branches[0];
  const totals = orgTotals(group.branches);
  const lastLogin = latestLogin(group.branches);
  const logoBranch = group.branches.find((b) => b.logo) || primary;
  const status = group.branches.some((b) => b.status === 'suspended') ? 'suspended' : primary.status;
  const orgActive = group.branches.some((b) => b.status === 'active');

  const menuItems = [
    ...(group.adminEmail ? [{
      key: 'open-company',
      icon: Building2,
      label: 'Open company dashboard',
      disabled: !orgActive,
      onClick: () => onOpen(primary, 'admin'),
    }] : []),
    ...group.branches.map((b) => ({
      key: `open-${b.id}`,
      icon: GitBranch,
      label: group.branches.length > 1 ? `Open ${b.name}` : 'Open branch dashboard',
      disabled: b.status !== 'active',
      onClick: () => onOpen(b, 'owner'),
    })),
    { key: 'edit', icon: Pencil, label: 'Edit company', onClick: () => onEdit(primary) },
    { key: 'password', icon: KeyRound, label: 'Reset password', onClick: () => onPassword(primary) },
    primary.status === 'active'
      ? { key: 'suspend', icon: Ban, label: 'Suspend company', tone: 'danger', onClick: () => onStatus(primary, 'suspended') }
      : { key: 'activate', icon: CheckCircle2, label: 'Activate company', onClick: () => onStatus(primary, 'active') },
    { key: 'delete', icon: Trash2, label: group.branches.length > 1 ? 'Delete branch…' : 'Delete company', tone: 'danger', onClick: () => onDelete(primary) },
  ];

  return (
    <Tr>
      <Td>
        <div className="flex items-start gap-3">
          <LogoChip name={group.name} src={assetUrl(logoBranch?.logo)} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="max-w-[240px] truncate font-medium text-slate-900">{group.name}</span>
              <Badge tone="blue">{group.branches.length} branch{group.branches.length === 1 ? '' : 'es'}</Badge>
            </div>
            {group.adminEmail && (
              <div className="mt-0.5 max-w-[280px] truncate text-xs text-slate-500" title="Company admin">
                Admin · {group.adminEmail}
              </div>
            )}
            {group.branches.length === 1 && (
              <div className="mt-0.5 max-w-[280px] truncate text-xs text-slate-500">{primary.loginEmail}</div>
            )}
          </div>
        </div>
      </Td>
      <Td>
        <PlanBadge plan={primary.plan} planDetail={primary.planDetail} max={14} />
        {primary.maxClients != null && (
          <div className="mt-1 text-[11px] text-slate-500">
            Caps: {primary.maxBranches} br · {primary.maxClients} clients · {primary.maxDesigns} designs
          </div>
        )}
      </Td>
      <Td><StatusBadge status={status} /></Td>
      <Td className="text-[13px] leading-snug whitespace-nowrap text-slate-500">
        <div><span className="text-slate-800 tabular-nums">{totals.clients}</span> {totals.clients === 1 ? 'client' : 'clients'}</div>
        <div><span className="text-slate-800 tabular-nums">{totals.designs}</span> {totals.designs === 1 ? 'proposal' : 'proposals'}</div>
      </Td>
      <Td className="whitespace-nowrap text-slate-500">{timeAgo(lastLogin)}</Td>
      <Td className="whitespace-nowrap text-slate-500">{formatDate(group.createdAt)}</Td>
      <Td>
        <div className="flex justify-end">
          <RowMenu label={`Actions for ${group.name}`} items={menuItems} />
        </div>
      </Td>
    </Tr>
  );
}

function SingleCompanyRow({ company: c, onOpen, onEdit, onPassword, onStatus, onDelete }) {
  return (
    <Tr>
      <Td>
        <div className="flex items-center gap-3">
          <LogoChip name={c.name} src={assetUrl(c.logo)} />
          <div className="min-w-0">
            <div className="max-w-[220px] truncate font-medium text-slate-900">{c.name}</div>
            <div className="max-w-[220px] truncate text-xs text-slate-500">{c.loginEmail}</div>
          </div>
        </div>
      </Td>
      <Td>
        <PlanBadge plan={c.plan} planDetail={c.planDetail} max={14} />
        {c.maxClients != null && (
          <div className="mt-1 text-[11px] text-slate-500">
            Caps: {c.maxBranches} br · {c.maxClients} clients · {c.maxDesigns} designs
          </div>
        )}
      </Td>
      <Td><StatusBadge status={c.status} /></Td>
      <Td className="text-[13px] leading-snug whitespace-nowrap text-slate-500">
        <div><span className="text-slate-800 tabular-nums">{c.counts.clients}</span> {c.counts.clients === 1 ? 'client' : 'clients'}</div>
        <div><span className="text-slate-800 tabular-nums">{c.counts.designs}</span> {c.counts.designs === 1 ? 'proposal' : 'proposals'}</div>
      </Td>
      <Td className="whitespace-nowrap text-slate-500">{timeAgo(c.lastLoginAt)}</Td>
      <Td className="whitespace-nowrap text-slate-500">{formatDate(c.createdAt)}</Td>
      <Td>
        <div className="flex justify-end">
          <RowMenu
            label={`Actions for ${c.name}`}
            items={[
              { key: 'open', icon: LogIn, label: 'Open branch dashboard', disabled: c.status !== 'active', onClick: () => onOpen(c, 'owner') },
              { key: 'edit', icon: Pencil, label: 'Edit company', onClick: () => onEdit(c) },
              { key: 'password', icon: KeyRound, label: 'Reset password', onClick: () => onPassword(c) },
              c.status === 'active'
                ? { key: 'suspend', icon: Ban, label: 'Suspend company', tone: 'danger', onClick: () => onStatus(c, 'suspended') }
                : { key: 'activate', icon: CheckCircle2, label: 'Activate company', onClick: () => onStatus(c, 'active') },
              { key: 'delete', icon: Trash2, label: 'Delete company', tone: 'danger', onClick: () => onDelete(c) },
            ]}
          />
        </div>
      </Td>
    </Tr>
  );
}

export default function AdminCompanies() {
  const router = useRouter();
  const params = useSearchParams();
  const impersonate = useSession((s) => s.impersonate);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [status, setStatus] = useState('all');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  // search and status are applied by the server, one page at a time
  const listPath = useMemo(() => {
    const qs = new URLSearchParams({ ...(debouncedQuery && { q: debouncedQuery }), ...(status !== 'all' && { status }) }).toString();
    return `/api/admin/companies${qs ? `?${qs}` : ''}`;
  }, [debouncedQuery, status]);
  const { items: data, setItems: setData, loading, error, total, page, setPage, totalPages } = usePaginatedResource(listPath, { limit: PAGE_SIZE });
  const [modal, setModal] = useState(null); // {type, company}
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (params.get('new')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setModal({ type: 'form' });
      router.replace('/admin/companies');
    }
  }, [params, router]);

  // the current page of companies, grouped by organization (branches of one organization sit together)
  const rows = useMemo(() => groupAdminCompanyRows(data || []), [data]);

  const close = () => { setModal(null); setModalError(''); };
  const upsert = (c) => setData((list) => (list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list]));

  const setCompanyStatus = async (c, next) => {
    try {
      upsert(await api(`/api/admin/companies/${c.id}`, { method: 'PATCH', body: { status: next } }));
      toast.success(next === 'active' ? `${c.name} is active again` : `${c.name} has been suspended`);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const openWorkspace = async (c, who = 'owner') => {
    try {
      await impersonate(c.id, { who });
      router.push(who === 'admin' ? '/org' : '/dashboard');
    } catch (e) {
      toast.error(e.message);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/companies/${modal.company.id}`, { method: 'DELETE' });
      setData((list) => list.filter((x) => x.id !== modal.company.id));
      toast.success('Company deleted');
      close();
    } catch (e) {
      setModalError(e.message);
    }
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Companies" description="Solar companies with a workspace on the platform.">
        <Button variant="primary" icon={Plus} onClick={() => setModal({ type: 'form' })}>Add company</Button>
      </PageHeader>
      {error && <Alert className="mb-6">{error}</Alert>}
      {created && (
        <Alert tone="success" className="mb-6">
          <b>{created.name}</b> is ready. Share these sign-in details:{' '}
          {created.hasBranches ? (
            <>company admin <span className="font-mono">{created.email}</span> / <span className="font-mono">{created.password}</span>; branch owner <span className="font-mono">{created.branchOwnerEmail}</span> / <span className="font-mono">{created.branchOwnerPassword}</span></>
          ) : (
            <><span className="font-mono">{created.email}</span> / <span className="font-mono">{created.password}</span></>
          )}
          <button type="button" className="ml-2 font-semibold underline" onClick={() => setCreated(null)}>Dismiss</button>
        </Alert>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input aria-label="Search companies" placeholder="Search by name, email or phone" value={query} onValue={setQuery} className="pl-9" />
          </div>
          <Select aria-label="Filter by status" value={status} onValue={setStatus} className="w-40"><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></Select>
        </div>
        {loading ? <LoadingBlock /> : !rows.length ? (
          <EmptyState icon={Building2} title={total ? 'No companies match' : 'No companies yet'} description={total ? 'Try a different search or filter.' : 'Add a company to give it a workspace and sign-in.'}>
            {!total && <Button variant="primary" icon={Plus} onClick={() => setModal({ type: 'form' })}>Add company</Button>}
          </EmptyState>
        ) : (
          <Table>
            <thead><tr><Th>Company</Th><Th>Plan</Th><Th>Status</Th><Th>Usage</Th><Th>Last sign-in</Th><Th>Added</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((row) => (
                row.type === 'organization' ? (
                  <OrgCompanyRow
                    key={row.orgId}
                    group={row}
                    onOpen={openWorkspace}
                    onEdit={(c) => setModal({ type: 'form', company: c })}
                    onPassword={(c) => setModal({ type: 'password', company: c })}
                    onStatus={setCompanyStatus}
                    onDelete={(c) => setModal({ type: 'delete', company: c })}
                  />
                ) : (
                  <SingleCompanyRow
                    key={row.company.id}
                    company={row.company}
                    onOpen={openWorkspace}
                    onEdit={(c) => setModal({ type: 'form', company: c })}
                    onPassword={(c) => setModal({ type: 'password', company: c })}
                    onStatus={setCompanyStatus}
                    onDelete={(c) => setModal({ type: 'delete', company: c })}
                  />
                )
              ))}
            </tbody>
          </Table>
        )}
        <TablePagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} className="border-t border-slate-100" />
      </Card>

      {modal?.type === 'form' && (
        <CompanyForm
          company={modal.company}
          onClose={close}
          onSaved={(c, credentials) => {
            upsert(c);
            if (credentials) setCreated({ name: c.name, ...credentials });
            else toast.success('Company updated');
            close();
          }}
        />
      )}
      {modal?.type === 'password' && <PasswordModal company={modal.company} onClose={close} />}
      <ConfirmDialog open={modal?.type === 'delete'} onClose={close} onConfirm={remove} busy={busy} error={modalError} title="Delete this company?" confirmLabel="Delete company">
        <b className="text-slate-900">{modal?.company?.name}</b> and everything in its workspace — {modal?.company?.counts.clients} clients, {modal?.company?.counts.designs} designs, its catalog and branding — will be permanently deleted. To block access without losing data, suspend it instead.
      </ConfirmDialog>
    </>
  );
}
