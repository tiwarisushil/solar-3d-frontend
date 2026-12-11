'use client';

// Saved estimates: search, open, convert to a 2D proposal, delete, or start a new one.
import { Calculator, Download, Eye, FileOutput, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/energy';
import { useCan } from '@/lib/useCan';
import { usePaginatedResource } from '@/lib/useResource';
import { fmtPdfDate } from '@/lib/billingPdfShared';
import { useSession } from '@/lib/session';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Input, LoadingBlock, PageHeader, TablePagination, closePdfViewer, openPdfViewer, openPdfViewerLoading, toast } from '../kit';
import { taxName } from '@/lib/tax';
import ConvertEstimateDialog from './ConvertEstimateDialog';

const PAGE_SIZE = 10;

export default function EstimateList() {
  const may = useCan();
  const company = useSession((s) => s.company);
  const currency = company?.currency || 'INR';
  const [pdfBusy, setPdfBusy] = useState(''); // id of the estimate whose PDF is being made
  const [q, setQ] = useState('');
  const [removing, setRemoving] = useState(null);
  const [converting, setConverting] = useState(null);
  const [busy, setBusy] = useState(false);

  const search = q.trim();
  const listPath = search ? `/api/estimates?${new URLSearchParams({ q: search })}` : '/api/estimates';
  const { items: rows, loading, error, total, page, setPage, totalPages, reload } = usePaginatedResource(listPath, { limit: PAGE_SIZE });

  /** The list leaves out the lines, so fetch the estimate, then draw its PDF here in the browser. `view` shows it in the PDF viewer modal. */
  const makePdf = async (e, view) => {
    if (view) openPdfViewerLoading(`Estimate — ${e.client?.name || 'client'}`);
    setPdfBusy(e.id);
    try {
      const full = await api(`/api/estimates/${e.id}`);
      const { buildEstimatePdfBlob } = await import('@/lib/estimationPdf');
      const { blob, filename } = await buildEstimatePdfBlob({ estimate: full, company, currency });
      if (view) {
        openPdfViewer({ title: `Estimate — ${e.client?.name || 'client'}`, blob, downloadName: filename });
      } else {
        const { downloadBlob } = await import('@/lib/invoicePdf');
        downloadBlob(blob, filename);
      }
    } catch (err) {
      if (view) closePdfViewer();
      console.error(err);
      toast.error('Sorry, the PDF could not be created. Please try again.');
    }
    setPdfBusy('');
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/api/estimates/${removing.id}`, { method: 'DELETE' });
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else await reload();
      toast.success('Estimate deleted');
      setRemoving(null);
    } catch (e) {
      toast.error(e.message || 'Could not delete the estimate');
    }
    setBusy(false);
  };

  const newButton = may('proposals', 'create') && <Link href="/dashboard/estimation/new"><Button variant="primary" icon={Plus}>New estimate</Button></Link>;

  return (
    <div className="space-y-6">
      <PageHeader title="Estimation" description="Quick price estimates for clients, from packages, products and services — with or without tax.">{newButton}</PageHeader>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input aria-label="Search estimates" placeholder="Search by client or phone…" value={q} onValue={setQ} className="pl-9" />
          </div>
        </div>
        {loading ? <LoadingBlock /> : !rows.length ? (
          <EmptyState
            icon={Calculator}
            title={page > 1 ? 'No estimates on this page' : search ? 'No estimates match' : 'No estimates yet'}
            description={page > 1 ? undefined : search ? 'Try a different search.' : 'Create one by picking products, packages and services for a client.'}
          >
            {page > 1 ? <Button onClick={() => setPage(1)}>Back to first page</Button> : !search && newButton}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-6">
                <Link href={`/dashboard/estimation/${e.id}`} className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{e.client?.name || 'Client'}</div>
                  <div className="truncate text-xs text-slate-500">{fmtPdfDate(e.date || e.createdAt)}{e.createdByName ? ` · ${e.createdByName}` : ''}{e.client?.phone ? ` · ${e.client.phone}` : ''}</div>
                </Link>
                {e.design?.id && <Link href={`/proposal/${e.design.id}`} title={`Open the proposal made from this estimate${e.design.name ? `: ${e.design.name}` : ''}`}><Badge tone="green">Proposal made</Badge></Link>}
                <Badge tone={e.withGst ? 'blue' : 'slate'}>{e.withGst ? `With ${taxName()}` : `No ${taxName()}`}</Badge>
                <div className="w-28 text-right text-sm font-semibold tabular-nums text-slate-900">{formatMoney(e.total, currency, { decimals: 2 })}</div>
                <div className="flex shrink-0 items-center">
                  <IconButton icon={Eye} label={`View PDF for ${e.client?.name}`} title="View PDF" loading={pdfBusy === e.id} disabled={Boolean(pdfBusy)} onClick={() => makePdf(e, true)} className="h-9 w-9" />
                  <IconButton icon={Download} label={`Download PDF for ${e.client?.name}`} title="Download PDF" loading={pdfBusy === e.id} disabled={Boolean(pdfBusy)} onClick={() => makePdf(e, false)} className="h-9 w-9" />
                </div>
                {may('proposals', 'create') && <IconButton icon={FileOutput} label={`Convert the estimate for ${e.client?.name} to a proposal`} title="Convert to proposal" onClick={() => setConverting(e)} className="h-9 w-9" />}
                {may('proposals', 'delete') && (
                  <button type="button" aria-label={`Delete estimate for ${e.client?.name}`} onClick={() => setRemoving(e)} className="grid h-9 w-9 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!loading && rows.length > 0 && <TablePagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} />}
      </Card>
      {converting && <ConvertEstimateDialog estimate={converting} onClose={() => setConverting(null)} />}
      <ConfirmDialog open={Boolean(removing)} title="Delete this estimate?" confirmLabel="Delete" busy={busy} onConfirm={remove} onClose={() => setRemoving(null)}>
        The estimate for {removing?.client?.name || 'this client'} will be removed for good.
      </ConfirmDialog>
    </div>
  );
}
