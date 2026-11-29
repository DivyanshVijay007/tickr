import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Trash2, Clock, Save } from 'lucide-react';
import { api, errMsg } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Input, Select, Textarea, PageHeader, EmptyState, Spinner } from '../components/ui';
import { formatMoney, formatDuration, formatDate, toDateInput } from '../utils/format';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export default function NewInvoice() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, currency } = useAuth();
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState(params.get('clientId') || '');
  const [groups, setGroups] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [extras, setExtras] = useState([]);
  const [taxRate, setTaxRate] = useState(user?.defaultTaxRate ?? 18);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [issueDate, setIssueDate] = useState(toDateInput(new Date()));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get('/clients')
      .then((r) => {
        setClients(r.data);
        if (!clientId && r.data.length) setClientId(r.data[0]._id);
      })
      .catch((err) => toast.error(errMsg(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load unbilled time whenever the client changes; select everything by default
  useEffect(() => {
    if (!clientId) return;
    setGroups(null);
    api
      .get('/invoices/unbilled', { params: { clientId } })
      .then((r) => {
        setGroups(r.data);
        setSelected(new Set(r.data.flatMap((g) => g.entries.map((e) => e._id))));
      })
      .catch((err) => {
        toast.error(errMsg(err));
        setGroups([]);
      });
  }, [clientId]);

  const client = clients.find((c) => c._id === clientId);

  // Live preview: one line per project (same rule as the server)
  const preview = useMemo(() => {
    const lines = [];
    for (const g of groups || []) {
      const minutes = g.entries.filter((e) => selected.has(e._id)).reduce((s, e) => s + e.durationMinutes, 0);
      if (minutes) {
        const hours = round2(minutes / 60);
        lines.push({ description: g.projectName, quantity: hours, rate: g.hourlyRate, amount: round2(hours * g.hourlyRate) });
      }
    }
    for (const x of extras) {
      if (x.description || Number(x.quantity) || Number(x.rate)) {
        lines.push({ description: x.description || '(no description)', quantity: Number(x.quantity) || 0, rate: Number(x.rate) || 0, amount: round2((Number(x.quantity) || 0) * (Number(x.rate) || 0)) });
      }
    }
    const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
    const disc = Math.min(Number(discount) || 0, subtotal);
    const tax = round2(((subtotal - disc) * (Number(taxRate) || 0)) / 100);
    return { lines, subtotal, discount: disc, tax, total: round2(subtotal - disc + tax) };
  }, [groups, selected, extras, discount, taxRate]);

  const toggleEntry = (id) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const toggleGroup = (g) => {
    const ids = g.entries.map((e) => e._id);
    const allOn = ids.every((id) => selected.has(id));
    const next = new Set(selected);
    ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
    setSelected(next);
  };

  const setExtra = (i, k, v) => setExtras(extras.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.post('/invoices', {
        clientId,
        timeEntryIds: [...selected],
        extraLineItems: extras.filter((x) => x.description.trim()).map((x) => ({ description: x.description, quantity: Number(x.quantity) || 0, rate: Number(x.rate) || 0 })),
        taxRate: Number(taxRate) || 0,
        discount: Number(discount) || 0,
        notes,
        issueDate: new Date(issueDate + 'T12:00').toISOString(),
      });
      toast.success(`Draft ${data.number} created - billed time is now locked`);
      navigate(`/invoices/${data._id}`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const hasLines = preview.lines.length > 0;

  return (
    <>
      <Link to="/invoices" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeft className="h-4 w-4" /> Invoices
      </Link>
      <PageHeader title="New invoice" subtitle="Pick a client, choose the hours to bill, add any extra items." />

      {clients.length === 0 ? (
        <Card>
          <EmptyState title="No clients yet" text="Add a client and log some time first." action={<Link to="/clients"><Button>Go to clients</Button></Link>} />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-3">
            <Card className="p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  {clients.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                      {c.company ? ` (${c.company})` : ''}
                    </option>
                  ))}
                </Select>
                <Input label="Issue date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} hint={client ? `Due ${client.paymentTermsDays} days after issue` : ''} />
              </div>
            </Card>

            <Card>
              <div className="border-b border-gray-100 px-5 py-4">
                <h2 className="font-semibold text-gray-900">Unbilled time</h2>
                <p className="text-xs text-gray-500">Selected entries are locked once the invoice is created, so they can never be billed twice.</p>
              </div>
              {!groups ? (
                <div className="flex justify-center py-10"><Spinner /></div>
              ) : groups.length === 0 ? (
                <EmptyState icon={Clock} title="No unbilled time for this client" text="You can still add manual line items below." />
              ) : (
                groups.map((g) => {
                  const ids = g.entries.map((e) => e._id);
                  const allOn = ids.every((id) => selected.has(id));
                  return (
                    <div key={g.projectId} className="border-b border-gray-100 last:border-0">
                      <label className="flex cursor-pointer items-center gap-3 bg-gray-50/80 px-5 py-2.5">
                        <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={allOn} onChange={() => toggleGroup(g)} />
                        <span className="flex-1 text-sm font-semibold text-gray-900">{g.projectName}</span>
                        <span className="tabular text-xs text-gray-500">
                          {formatDuration(g.totalMinutes)} · {formatMoney(g.hourlyRate, currency)}/h
                        </span>
                      </label>
                      <ul>
                        {g.entries.map((e) => (
                          <li key={e._id}>
                            <label className="flex cursor-pointer items-center gap-3 px-5 py-2 pl-12 text-sm hover:bg-gray-50">
                              <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={selected.has(e._id)} onChange={() => toggleEntry(e._id)} />
                              <span className="w-24 shrink-0 text-gray-500">{formatDate(e.startTime)}</span>
                              <span className="min-w-0 flex-1 truncate text-gray-700">{e.description || 'No description'}</span>
                              <span className="tabular font-medium text-gray-900">{formatDuration(e.durationMinutes)}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
                <div>
                  <h2 className="font-semibold text-gray-900">Extra line items</h2>
                  <p className="text-xs text-gray-500">Fixed fees, expenses, anything not tracked as time.</p>
                </div>
                <Button size="sm" variant="secondary" icon={Plus} onClick={() => setExtras([...extras, { description: '', quantity: 1, rate: 0 }])}>
                  Add item
                </Button>
              </div>
              {extras.length === 0 ? (
                <p className="px-5 py-4 text-sm text-gray-500">No extra items.</p>
              ) : (
                <div className="space-y-3 p-5">
                  {extras.map((x, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <Input className="flex-1" label={i === 0 ? 'Description' : undefined} value={x.description} onChange={(e) => setExtra(i, 'description', e.target.value)} />
                      <Input className="w-20" label={i === 0 ? 'Qty' : undefined} type="number" min={0} step="0.25" value={x.quantity} onChange={(e) => setExtra(i, 'quantity', e.target.value)} />
                      <Input className="w-28" label={i === 0 ? 'Rate' : undefined} type="number" min={0} step="0.01" value={x.rate} onChange={(e) => setExtra(i, 'rate', e.target.value)} />
                      <Button variant="ghost" icon={Trash2} onClick={() => setExtras(extras.filter((_, j) => j !== i))} aria-label="Remove item" />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* summary */}
          <div className="lg:col-span-2">
            <Card className="sticky top-20 p-5">
              <h2 className="font-semibold text-gray-900">Summary</h2>
              <ul className="mt-3 divide-y divide-gray-100 text-sm">
                {preview.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 text-gray-700">
                      <span className="block truncate">{l.description}</span>
                      <span className="text-xs text-gray-500">
                        {l.quantity} × {formatMoney(l.rate, currency)}
                      </span>
                    </span>
                    <span className="tabular font-medium text-gray-900">{formatMoney(l.amount, currency)}</span>
                  </li>
                ))}
                {!hasLines && <li className="py-3 text-gray-500">Nothing selected yet.</li>}
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Input label="Tax %" type="number" min={0} max={100} step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
                <Input label={`Discount (${currency})`} type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </div>
              <dl className="tabular mt-4 space-y-1.5 border-t border-gray-100 pt-4 text-sm">
                <div className="flex justify-between text-gray-600"><dt>Subtotal</dt><dd>{formatMoney(preview.subtotal, currency)}</dd></div>
                {preview.discount > 0 && <div className="flex justify-between text-gray-600"><dt>Discount</dt><dd>- {formatMoney(preview.discount, currency)}</dd></div>}
                <div className="flex justify-between text-gray-600"><dt>Tax ({Number(taxRate) || 0}%)</dt><dd>{formatMoney(preview.tax, currency)}</dd></div>
                <div className="flex justify-between pt-2 text-lg font-bold text-gray-900"><dt>Total</dt><dd>{formatMoney(preview.total, currency)}</dd></div>
              </dl>
              <Textarea className="mt-4" label="Notes (shown on invoice)" rows={2} placeholder="e.g. Bank details, thank-you note" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Button className="mt-4 w-full" size="lg" icon={Save} loading={saving} disabled={!hasLines || !clientId} onClick={save}>
                Save as draft
              </Button>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
