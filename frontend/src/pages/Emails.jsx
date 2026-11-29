import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Mail, RotateCw, RefreshCw } from 'lucide-react';
import { api, errMsg } from '../api';
import { Button, Card, PageHeader, EmptyState, TableSkeleton, StatusBadge, Pagination, Th, Td } from '../components/ui';
import { formatDate, formatTime } from '../utils/format';

const TYPE_LABELS = {
  'user.registered': 'Welcome',
  'invoice.sent': 'Invoice sent',
  'invoice.paid': 'Payment confirmation',
  'invoice.overdue': 'Overdue reminder',
};

export default function Emails() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [retrying, setRetrying] = useState('');

  const load = useCallback(() => {
    api
      .get('/notifications', { params: { page, limit: 15 } })
      .then((r) => setData(r.data))
      .catch((err) => toast.error(errMsg(err)));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const retry = async (log) => {
    setRetrying(log._id);
    try {
      const { data: updated } = await api.post(`/notifications/${log._id}/retry`);
      updated.status === 'sent' ? toast.success('Email sent') : toast.error(`Still failing: ${updated.error}`);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setRetrying('');
    }
  };

  return (
    <>
      <PageHeader
        title="Email activity"
        subtitle="Every automatic email, sent by the notification service through RabbitMQ events."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>}
      />
      <Card>
        {!data ? (
          <TableSkeleton />
        ) : data.items.length === 0 ? (
          <EmptyState icon={Mail} title="No emails yet" text="Emails appear here when you register, send an invoice, mark one as paid, or when one becomes overdue." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead className="bg-gray-50/70">
                  <tr>
                    <Th>Type</Th>
                    <Th>To</Th>
                    <Th>Subject</Th>
                    <Th>Status</Th>
                    <Th>When</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.items.map((log) => (
                    <tr key={log._id}>
                      <Td className="whitespace-nowrap font-medium text-gray-900">{TYPE_LABELS[log.type] || log.type}</Td>
                      <Td>{log.to}</Td>
                      <Td className="max-w-xs truncate" title={log.subject}>{log.subject}</Td>
                      <Td>
                        <StatusBadge status={log.status} />
                        {log.status === 'failed' && <div className="mt-1 max-w-[200px] truncate text-xs text-red-600" title={log.error}>{log.error}</div>}
                        {log.attempts > 1 && <div className="text-xs text-gray-400">{log.attempts} attempts</div>}
                      </Td>
                      <Td className="whitespace-nowrap text-gray-500">{formatDate(log.createdAt)}, {formatTime(log.createdAt)}</Td>
                      <Td className="text-right">
                        {log.status !== 'sent' && (
                          <Button size="sm" variant="secondary" icon={RotateCw} loading={retrying === log._id} onClick={() => retry(log)}>
                            Retry
                          </Button>
                        )}
                      </Td>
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
