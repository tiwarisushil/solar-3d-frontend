'use client';

// Every proposal's project with what has been spent on it against its budget. Add an expense to any of them from
// here, or open one to see and correct its expenses.
import { Download, Plus, Search, Target, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/energy';
import { exportAllProjectsSummary } from '@/lib/expenseExport';
import { useSession } from '@/lib/session';
import { useCan } from '@/lib/useCan';
import { usePaginatedResource } from '@/lib/useResource';
import { Alert, Button, Card, EmptyState, Input, LoadingBlock, PageHeader, StatCard, Table, TablePagination, Td, Th, Tr, capName, cx, formatDate, toast } from '../kit';
import ExpenseForm from './ExpenseForm';
import { BudgetMeter, ExpenseTabs } from './shared';

const PAGE_SIZE = 10;

export default function Expenses({ basePath = '/dashboard/expenses' }) {
  const currency = useSession((s) => s.company?.currency) || 'INR';
  const money = (v) => formatMoney(v, currency, { decimals: 2 });
  const may = useCan();
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState(null);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [exporting, setExporting] = useState(false);
  const search = query.trim();
  const listPath = search ? `/api/expenses?${new URLSearchParams({ q: search })}` : '/api/expenses';
  const { items: rows, loading, error, reload, total, page, setPage, totalPages, meta } = usePaginatedResource(listPath, { limit: PAGE_SIZE });
  const { totalSpent = 0, totalBudget = 0, budgetedCount = 0, proposalBudgetCount = 0, overBudgetCount = 0 } = meta;

  const addExpense = async () => {
    setLoadingProjects(true);
    try {
      const { items } = await api('/api/expenses');
      setProjects(items);
    } catch (e) {
      toast.error(e.message || 'Could not load projects');
    } finally {
      setLoadingProjects(false);
    }
  };

  const downloadSummary = async () => {
    setExporting(true);
    try {
      const { items } = await api('/api/expenses');
      await exportAllProjectsSummary(items);
    } catch (e) {
      toast.error(e.message || 'Could not create the sheet');
    }
    setExporting(false);
  };

  return (
    <>
      <PageHeader title="Expenses" description="What each project has cost against its budget. Add an expense to any project, or open one to set its budget and see its entries.">
        {(total > 0 || search) && <Button icon={Download} loading={exporting} onClick={downloadSummary}>Export Excel</Button>}
        {may('expenses', 'create') && <Button variant="primary" icon={Plus} loading={loadingProjects} onClick={addExpense}>Add expense</Button>}
      </PageHeader>
      <ExpenseTabs basePath={basePath} current="projects" />
      {error && <Alert className="mb-6">{error}</Alert>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={search ? 'Spent (matching projects)' : 'Total spent'} value={money(totalSpent)} icon={WalletCards} />
        <StatCard label="Projects" value={total} />
        <StatCard label="Budgeted" value={money(totalBudget)} icon={Target} hint={budgetedCount ? `${budgetedCount} project${budgetedCount === 1 ? '' : 's'} · ${proposalBudgetCount} at the proposal price` : 'No budgets yet'} />
        <StatCard label="Over budget" value={overBudgetCount} hint={budgetedCount ? `of ${budgetedCount} budgeted` : undefined} />
      </div>
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input aria-label="Search projects" placeholder="Search by proposal, client or address" value={query} onValue={setQuery} className="pl-9" />
          </div>
        </div>
        {loading ? <LoadingBlock /> : !rows.length ? (
          <EmptyState icon={WalletCards} title={page > 1 ? 'No projects on this page' : search ? 'No projects match' : 'No projects yet'} description={page > 1 ? undefined : search ? 'Try a different search.' : 'Booked proposals appear here, ready for their expenses.'}>
            {page > 1 && <Button onClick={() => setPage(1)}>Back to first page</Button>}
          </EmptyState>
        ) : (
          <Table>
            <thead><tr><Th>Project</Th><Th>Entries</Th><Th>Last expense</Th><Th className="text-right">Spent</Th><Th className="text-right">Budget</Th><Th className="text-right">Profit / loss</Th><Th>Budget used</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link href={`${basePath}/${r.id}`} className="block max-w-[320px] truncate font-medium text-slate-900 hover:text-brand">{capName(r.name)}</Link>
                    <div className="max-w-[320px] truncate text-xs text-slate-500">{[r.client?.name, r.address].filter(Boolean).join(' · ')}</div>
                  </Td>
                  <Td className="tabular-nums text-slate-600">{r.count}</Td>
                  <Td className="whitespace-nowrap text-slate-500">{r.lastExpenseOn ? formatDate(r.lastExpenseOn) : '—'}</Td>
                  <Td className="text-right font-medium text-slate-900 tabular-nums">{money(r.spent)}</Td>
                  <Td className="text-right text-slate-600 tabular-nums">
                    {r.budget !== null ? money(r.budget) : '—'}
                    {r.budgetSource === 'proposal' && <div className="text-[11px] text-slate-400" title="No budget set yet, so the proposal's price is used. Open the project to set one.">proposal price</div>}
                  </Td>
                  <Td className={cx('text-right font-medium tabular-nums', r.profit < 0 ? 'text-red-700' : 'text-slate-900')}>{r.profit !== null ? `${r.profit < 0 ? '−' : ''}${money(Math.abs(r.profit))}` : '—'}</Td>
                  <Td><BudgetMeter spent={r.spent} budget={r.budget} compact /></Td>
                  {/* <Td><div className="flex justify-end"><Link href={`${basePath}/${r.id}`} className={buttonClass({ size: 'sm' })}><ExternalLink className="h-3.5 w-3.5" /> Open</Link></div></Td> */}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {!loading && rows.length > 0 && <TablePagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} />}
      </Card>
      {projects && <ExpenseForm projects={projects} onClose={() => setProjects(null)} onSaved={() => { setProjects(null); reload(); }} />}
    </>
  );
}
