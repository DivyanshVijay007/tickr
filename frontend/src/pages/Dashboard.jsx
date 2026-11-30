import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { format, subDays, startOfDay, endOfDay, parse } from 'date-fns';
import { Wallet, CheckCircle2, Hourglass, AlertTriangle, Plus, Clock, FileText, Activity as ActivityIcon } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { api, errMsg } from '../api';
import { useAuth } from '../context/AuthContext';
import { useTimer } from '../context/TimerContext';
import { Card, PageHeader, Button, Skeleton, StatusBadge, EmptyState, Th, Td } from '../components/ui';
import { formatMoney, formatMoneyShort, formatDuration, formatDate } from '../utils/format';

// Categorical chart colours, always used in this fixed order
const SERIES_1 = '#2a78d6';
const SERIES_2 = '#eb6834';
const AXIS = { fontSize: 12, fill: '#6b7280' };
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

function StatCard({ label, value, sub, icon: Icon, tone }) {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  };
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{label}</p>
          <p className="tabular mt-2 text-xl font-bold tracking-tight text-gray-900 xl:text-2xl">{value}</p>
          <p className="mt-1 text-xs text-gray-500">{sub}</p>
        </div>
        <div className={`rounded-lg p-2.5 ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

function ChartTooltip({ active, payload, label, valueFormatter, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold text-gray-900">{labelFormatter ? labelFormatter(label) : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-gray-600">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="tabular ml-auto pl-3 font-semibold text-gray-900">{valueFormatter(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { currency, user } = useAuth();
  const { version } = useTimer();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  // Activity feed (Kafka -> activity-service). Only exists in the Docker setup;
  // on the live site the endpoint is absent, so the card is simply hidden.
  const [activity, setActivity] = useState(null);

  useEffect(() => {
    const to = endOfDay(new Date());
    const from = startOfDay(subDays(to, 6));
    Promise.all([
      api.get('/dashboard/summary'),
      api.get('/dashboard/revenue', { params: { months: 6 } }),
      api.get('/dashboard/recent'),
      api.get('/time/summary', { params: { from: from.toISOString(), to: to.toISOString(), tz } }),
    ])
      .then(([s, r, rec, t]) => {
        // fill the 7 days so days without time still show
        const perDay = Array.from({ length: 7 }, (_, i) => {
          const key = format(subDays(to, 6 - i), 'yyyy-MM-dd');
          return { date: key, hours: +((t.data.perDay.find((d) => d.date === key)?.minutes || 0) / 60).toFixed(2) };
        });
        setData({ summary: s.data, revenue: r.data, recent: rec.data, time: t.data, perDay });
      })
      .catch((err) => toast.error(errMsg(err, 'Could not load the dashboard')));
  }, [version]);

  useEffect(() => {
    api
      .get('/activity', { params: { limit: 8 } })
      .then((r) => setActivity(r.data))
      .catch(() => setActivity(null));
  }, [version]);

  if (!data) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="mt-6 h-80" />
      </>
    );
  }

  const { summary, revenue, recent, time, perDay } = data;
  const money = (n) => formatMoney(n, currency);

  return (
    <>
      <PageHeader
        title={`Hi, ${user?.name?.split(' ')[0] || 'there'} 👋`}
        subtitle="Here's how your freelance business is doing."
        actions={
          <>
            <Button variant="secondary" icon={Clock} onClick={() => navigate('/time')}>
              Log time
            </Button>
            <Button icon={Plus} onClick={() => navigate('/invoices/new')}>
              New invoice
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total invoiced" value={money(summary.totalInvoiced)} sub={`${summary.counts.sent + summary.counts.paid + summary.counts.overdue} invoices sent`} icon={Wallet} tone="indigo" />
        <StatCard label="Paid" value={money(summary.totalPaid)} sub={`${summary.counts.paid} paid invoices`} icon={CheckCircle2} tone="green" />
        <StatCard label="Outstanding" value={money(summary.outstanding)} sub={`${summary.counts.sent} awaiting payment`} icon={Hourglass} tone="amber" />
        <StatCard label="Overdue" value={money(summary.overdueAmount)} sub={`${summary.counts.overdue} overdue invoices`} icon={AlertTriangle} tone="red" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold text-gray-900">Revenue - last 6 months</h2>
          <p className="text-xs text-gray-500">Invoiced by issue date, paid by payment date</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenue} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef0f4" />
                <XAxis dataKey="month" tickFormatter={(m) => format(parse(m, 'yyyy-MM', new Date()), 'MMM')} tick={AXIS} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatMoneyShort(v, currency)} tick={AXIS} axisLine={false} tickLine={false} width={64} />
                <Tooltip
                  cursor={{ fill: '#f3f4f6' }}
                  content={<ChartTooltip valueFormatter={money} labelFormatter={(m) => format(parse(m, 'yyyy-MM', new Date()), 'MMMM yyyy')} />}
                />
                <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#374151' }} />
                <Bar dataKey="invoiced" name="Invoiced" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="paid" name="Paid" fill={SERIES_2} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="flex flex-col p-5">
          <h2 className="font-semibold text-gray-900">Hours this week</h2>
          <p className="tabular mt-1 text-2xl font-bold text-gray-900">{formatDuration(time.totalMinutes)}</p>
          <div className="mt-2 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perDay} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d + 'T00:00'), 'EEEEE')} tick={AXIS} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f3f4f6' }}
                  content={<ChartTooltip valueFormatter={(h) => formatDuration(h * 60)} labelFormatter={(d) => format(new Date(d + 'T00:00'), 'EEE, dd MMM')} />}
                />
                <Bar dataKey="hours" name="Hours" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-auto rounded-lg bg-indigo-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">Ready to bill</p>
            <p className="tabular mt-1 text-lg font-bold text-gray-900">{money(time.unbilledAmount)}</p>
            <p className="text-xs text-gray-600">{formatDuration(time.unbilledMinutes)} of unbilled time</p>
            <Button size="sm" className="mt-3" icon={FileText} disabled={!time.unbilledMinutes} onClick={() => navigate('/invoices/new')}>
              Create invoice
            </Button>
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 className="font-semibold text-gray-900">Recent invoices</h2>
          <Link to="/invoices" className="text-sm font-medium text-indigo-600 hover:underline">
            View all
          </Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState icon={FileText} title="No invoices yet" text="Log some time, then turn it into your first invoice." action={<Button onClick={() => navigate('/invoices/new')}>Create invoice</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead className="bg-gray-50/70">
                <tr>
                  <Th>Number</Th>
                  <Th>Client</Th>
                  <Th>Issued</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Total</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recent.map((inv) => (
                  <tr key={inv._id} className="cursor-pointer hover:bg-gray-50" onClick={() => navigate(`/invoices/${inv._id}`)}>
                    <Td className="font-medium text-gray-900">{inv.number}</Td>
                    <Td>{inv.clientSnapshot?.name}</Td>
                    <Td>{formatDate(inv.issueDate)}</Td>
                    <Td>
                      <StatusBadge status={inv.status} />
                    </Td>
                    <Td className="tabular text-right font-medium text-gray-900">{formatMoney(inv.total, inv.currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {activity && <ActivityFeed items={activity} />}
    </>
  );
}

const ACTIVITY_DOT = {
  'invoice.paid': 'bg-emerald-500',
  'invoice.overdue': 'bg-red-500',
  'invoice.sent': 'bg-indigo-500',
  'invoice.created': 'bg-gray-400',
  'invoice.deleted': 'bg-gray-300',
  'user.registered': 'bg-amber-500',
};

function ActivityFeed({ items }) {
  return (
    <Card className="mt-6">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 font-semibold text-gray-900">
          <ActivityIcon className="h-4 w-4 text-indigo-600" /> Activity
        </h2>
        <span className="text-xs text-gray-500">Streamed from Kafka</span>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-gray-500">No activity yet. Create or send an invoice and it will show up here.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {items.map((a) => (
            <li key={a._id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${ACTIVITY_DOT[a.type] || 'bg-gray-400'}`} />
              <span className="flex-1 text-gray-800">{a.title}</span>
              <span className="shrink-0 text-xs text-gray-500">{formatDistanceToNow(new Date(a.occurredAt), { addSuffix: true })}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
