import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Search, FileText, AlarmClock } from 'lucide-react';
import { api, errMsg } from '../api';
import { Button, Card, PageHeader, EmptyState, TableSkeleton, StatusBadge, Pagination, Th, Td } from '../components/ui';
import { formatMoney, formatDate } from '../utils/format';

const TABS = [
  { key: '', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'sent', label: 'Sent' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
];

export default function Invoices() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(() => {
    api
      .get('/invoices', { params: { status: status || undefined, search: search || undefined, page, limit: 10 } })
      .then((r) => setData(r.data))
      .catch((err) => toast.error(errMsg(err)));
  }, [status, search, page]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const runOverdue = async () => {
    setChecking(true);
    try {
      const { data: r } = await api.post('/invoices/run-overdue-check');
      toast.success(r.marked ? `${r.marked} invoice(s) marked overdue - reminders sent` : 'No invoices are past their due date');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="Draft → Sent → Paid. Overdue is set automatically every day."
        actions={
          <>
            <Button variant="secondary" icon={AlarmClock} loading={checking} onClick={runOverdue} title="Runs the daily overdue job now">
              Run overdue check
            </Button>
            <Button icon={Plus} onClick={() => navigate('/invoices/new')}>
              New invoice
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-3 md:flex-row md:items-center md:justify-between">
          <div className="flex gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => { setStatus(t.key); setPage(1); }}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium cursor-pointer ${status === t.key ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative md:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              placeholder="Search number or client"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
        </div>

        {!data ? (
          <TableSkeleton />
        ) : data.items.length === 0 ? (
          <EmptyState icon={FileText} title="No invoices found" text={status || search ? 'Try another filter.' : 'Create your first invoice from unbilled time.'} action={!status && !search && <Button icon={Plus} onClick={() => navigate('/invoices/new')}>New invoice</Button>} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead className="bg-gray-50/70">
                  <tr>
                    <Th>Number</Th>
                    <Th>Client</Th>
                    <Th>Issued</Th>
                    <Th>Due</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.items.map((inv) => (
                    <tr key={inv._id} className="cursor-pointer hover:bg-gray-50" onClick={() => navigate(`/invoices/${inv._id}`)}>
                      <Td className="font-medium text-gray-900">{inv.number}</Td>
                      <Td>
                        <div>{inv.clientSnapshot?.name}</div>
                        {inv.clientSnapshot?.company && <div className="text-xs text-gray-500">{inv.clientSnapshot.company}</div>}
                      </Td>
                      <Td>{formatDate(inv.issueDate)}</Td>
                      <Td className={inv.status === 'overdue' ? 'font-medium text-red-600' : ''}>{formatDate(inv.dueDate)}</Td>
                      <Td><StatusBadge status={inv.status} /></Td>
                      <Td className="tabular text-right font-semibold text-gray-900">{formatMoney(inv.total, inv.currency)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
