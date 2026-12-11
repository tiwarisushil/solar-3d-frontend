'use client';

// Every installation the company is running: progress, the current step and who holds it.
import { ExternalLink, HardHat, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { withDateRange } from '@/lib/listDates';
import { stepPriority } from '@/lib/steps';
import { useResource, usePaginatedResource } from '@/lib/useResource';
import { useCan } from '@/lib/useCan';
import { Alert, Badge, Button, Card, DateRangeFilter, EmptyState, FilterNotice, FormField, FormModal, Input, LoadingBlock, PageHeader, Select, Table, TablePagination, Td, Th, Tr, buttonClass, capName, timeAgo } from '../kit';
import InstallationViewSwitch from '../installations/InstallationViewSwitch';
import { Progress, ProjectStatusBadge, currentStep } from '../installations/shared';

const PAGE_SIZE = 10;

/** Pick a design that has no installation yet; its steps come from the company's template. */
function StartModal({ designs, designId, steps, basePath, workflowPath, onClose }) {
  const router = useRouter();
  const [design, setDesign] = useState(designId || designs[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const project = await api('/api/projects', { method: 'POST', body: { design } });
      router.push(`${basePath}/${project.id}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  if (!steps.length) {
    return (
      <FormModal open onClose={onClose} size="sm" title="Set up your steps first" submitLabel="Set up steps" onSubmit={() => router.push(workflowPath)}>
        <p className="text-sm text-slate-600">Define the steps your company follows for an installation — inspection, procurement, mounting… Every new installation starts with them.</p>
      </FormModal>
    );
  }
  return (
    <FormModal open onClose={onClose} size="sm" title="Start an installation" description="For a proposal the client has accepted." submitLabel="Start installation" busy={busy} error={error} onSubmit={submit}>
      <FormField label="Proposal">
        <Select required value={design} onValue={setDesign}>
          {designs.map((d) => <option key={d.id} value={d.id}>{d.name} — {d.client?.name}</option>)}
        </Select>
      </FormField>
      <div>
        <div className="mb-1.5 text-[13px] font-medium text-slate-700">Steps it will start with</div>
        <ol className="list-decimal space-y-1 rounded-lg border border-slate-200 bg-slate-50/70 py-2.5 pr-3 pl-8 text-[13px] text-slate-600">
          {steps.map((s) => <li key={s.id}>{s.name}{s.role ? <span className="text-slate-400"> · {s.role}</span> : null}</li>)}
        </ol>
        <p className="mt-1.5 text-xs text-slate-500">You can add, remove and reassign steps for this installation afterwards. <Link href={workflowPath} className="font-medium text-brand hover:underline">Edit template</Link></p>
      </div>
    </FormModal>
  );
}

/** The ready-made lists the dashboard links to (`?show=`); the server applies them (backend listPresets.js). */
const SHOWS = {
  stuck: 'installations with a task stuck for over a week',
  unassigned: 'installations with a task nobody is assigned to',
  finished_month: 'installations finished this month',
};

export default function Installations({ basePath = '/dashboard/installations', workflowPath = '/dashboard/workflow' }) {
  const may = useCan();
  const router = useRouter();
  const params = useSearchParams();
  const [updatedFrom, setUpdatedFrom] = useState('');
  const [updatedTo, setUpdatedTo] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(() => (['active', 'completed'].includes(params.get('status')) ? params.get('status') : 'all')); // ?status= from a dashboard link
  const [step, setStep] = useState('');
  const show = SHOWS[params.get('show')] ? params.get('show') : '';
  const filters = new URLSearchParams({ stepNames: '1' });
  if (show) filters.set('show', show);
  if (query.trim()) filters.set('q', query.trim());
  if (status !== 'all') filters.set('status', status);
  if (step) filters.set('step', step);
  const listPath = withDateRange(`/api/projects?${filters}`, updatedFrom, updatedTo);
  const { items: rows, loading, error, total, page, setPage, totalPages, meta } = usePaginatedResource(listPath, { limit: PAGE_SIZE });
  // booked proposals without an installation, worked out by the server (lists are paged, so the page can't know)
  const designs = useResource('/api/designs?installable=1&limit=200');
  const steps = useResource('/api/projects/steps');
  const [starting, setStarting] = useState(null);

  // /dashboard/installations?start=<designId> — from the Designs table
  useEffect(() => {
    const id = params.get('start');
    if (id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStarting({ designId: id });
      router.replace(basePath);
    }
  }, [params, router, basePath]);

  const stepNames = [...new Set([...(steps.data || []).map((s) => s.name), ...(meta.stepNames || []), step].filter(Boolean))];

  const free = useMemo(() => designs.data?.items || [], [designs.data]);

  const filtered = Boolean(show || query.trim() || status !== 'all' || step || (updatedFrom && updatedTo));
  const ready = !designs.loading && !steps.loading;
  const startButton = <Button variant="primary" icon={Plus} disabled={!free.length} title={free.length ? undefined : 'Every proposal already has an installation'} onClick={() => setStarting({})}>Start installation</Button>;

  return (
    <>
      <PageHeader title="Installations" description="Accepted proposals on their way to a working system — step by step.">
        <div className="flex flex-wrap items-center gap-2">
          <InstallationViewSwitch view="list" basePath={basePath} />
          {ready && may('tasks', 'create') && startButton}
        </div>
      </PageHeader>
      {(error || designs.error) && <Alert className="mb-6">{error || designs.error}</Alert>}
      {show && <FilterNotice className="mb-4" label={SHOWS[show]} count={loading ? null : `${total} installation${total === 1 ? '' : 's'}`} onClear={() => router.replace(basePath)} />}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-6 py-4 xl:flex-nowrap">
          <DateRangeFilter
            className="shrink-0"
            from={updatedFrom}
            to={updatedTo}
            onChange={({ from, to }) => {
              setUpdatedFrom(from);
              setUpdatedTo(to);
            }}
          />
          <div className="relative min-w-[12rem] flex-1 basis-[200px]">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input aria-label="Search installations" placeholder="Search by proposal, client, address or agent" value={query} onValue={setQuery} className="pl-9" />
          </div>
          <Select aria-label="Filter by status" value={status} onValue={setStatus} className="w-40 shrink-0">
            <option value="all">All</option>
            <option value="active">In progress</option>
            <option value="completed">Completed</option>
          </Select>
          <Select aria-label="Filter by current step" value={step} onValue={setStep} className="w-48 shrink-0">
            <option value="">Any step</option>
            {stepNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </div>
        {loading ? <LoadingBlock /> : !rows.length ? (
          <EmptyState icon={HardHat} title={page > 1 ? 'No installations on this page' : filtered ? 'No installations match' : 'No installations yet'} description={page > 1 ? undefined : filtered ? 'Try a different search, status, step or date range.' : 'When a client accepts a proposal, start its installation and assign each step to your team.'}>
            {page > 1 ? <Button onClick={() => setPage(1)}>Back to first page</Button> : !filtered && ready && may('tasks', 'create') && startButton}
          </EmptyState>
        ) : (
          <Table>
            <thead><tr><Th>Installation</Th><Th>Status</Th><Th>Progress</Th><Th>Current step</Th><Th>Updated</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const step = currentStep(p);
                return (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`${basePath}/${p.id}`} className="block max-w-[260px] truncate font-medium text-slate-900 hover:text-brand">{capName(p.design?.name) || 'Installation'}</Link>
                      <div className="max-w-[260px] truncate text-xs text-slate-500">{capName(p.client?.name)}</div>
                    </Td>
                    <Td><ProjectStatusBadge status={p.status} /></Td>
                    <Td><Progress project={p} className="w-36" /></Td>
                    <Td>
                      {step ? (
                        <>
                          <div className="flex max-w-[240px] items-center gap-2 text-slate-900"><span className="truncate">{step.name}</span><Badge tone={stepPriority(step).tone}>{stepPriority(step).label}</Badge></div>
                          <div className="text-xs text-slate-500">
                            {step.assignee?.name || (step.role ? <span className="text-amber-700">{step.role} · unassigned</span> : <span className="text-amber-700">Unassigned</span>)}
                          </div>
                        </>
                      ) : <span className="text-slate-400">—</span>}
                    </Td>
                    <Td className="whitespace-nowrap text-slate-500">{timeAgo(p.updatedAt)}</Td>
                    <Td><div className="flex justify-end"><Link href={`${basePath}/${p.id}`} className={buttonClass({ size: 'sm' })}><ExternalLink className="h-3.5 w-3.5" /> Open</Link></div></Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {!loading && rows.length > 0 && <TablePagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} />}
      </Card>

      {starting && ready && <StartModal designs={free} designId={free.some((d) => d.id === starting.designId) ? starting.designId : undefined} steps={steps.data || []} basePath={basePath} workflowPath={workflowPath} onClose={() => setStarting(null)} />}
    </>
  );
}
