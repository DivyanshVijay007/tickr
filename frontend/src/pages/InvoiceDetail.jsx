import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Send, CheckCircle2, Download, Pencil, Trash2, Link2, Plus, X, Save, Lock, Circle } from 'lucide-react';
import { api, errMsg, downloadInvoicePdf } from '../api';
import { Button, Card, Input, Textarea, StatusBadge, Skeleton, Modal } from '../components/ui';
import { formatMoney, formatDate, toDateInput } from '../utils/format';

function Timeline({ invoice }) {
  const steps = [
    { label: 'Created (draft)', date: invoice.createdAt, done: true },
    { label: 'Sent to client', date: invoice.sentAt, done: !!invoice.sentAt },
    ...(invoice.overdueAt ? [{ label: 'Marked overdue', date: invoice.overdueAt, done: true, red: true }] : []),
    { label: 'Paid', date: invoice.paidAt, done: !!invoice.paidAt, green: true },
  ];
  return (
    <ol className="space-y-3">
      {steps.map((s) => (
        <li key={s.label} className="flex items-start gap-3 text-sm">
          {s.done ? (
            <CheckCircle2 className={`mt-0.5 h-4 w-4 ${s.red ? 'text-red-500' : s.green ? 'text-emerald-500' : 'text-indigo-500'}`} />
          ) : (
            <Circle className="mt-0.5 h-4 w-4 text-gray-300" />
          )}
          <div>
            <div className={s.done ? 'font-medium text-gray-900' : 'text-gray-400'}>{s.label}</div>
            {s.date && <div className="text-xs text-gray-500">{formatDate(s.date)}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function EditForm({ invoice, onCancel, onSaved }) {
  const [form, setForm] = useState({
    lineItems: invoice.lineItems.map((li) => ({ ...li })),
    taxRate: invoice.taxRate,
    discount: invoice.discount,
    notes: invoice.notes,
    issueDate: toDateInput(invoice.issueDate),
    dueDate: toDateInput(invoice.dueDate),
  });
  const [saving, setSaving] = useState(false);
  const setItem = (i, k, v) => setForm({ ...form, lineItems: form.lineItems.map((li, j) => (j === i ? { ...li, [k]: v } : li)) });

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.put(`/invoices/${invoice._id}`, {
        ...form,
        lineItems: form.lineItems.map((li) => ({ ...li, quantity: Number(li.quantity), rate: Number(li.rate) })),
        taxRate: Number(form.taxRate),
        discount: Number(form.discount),
        issueDate: new Date(form.issueDate + 'T12:00').toISOString(),
        dueDate: new Date(form.dueDate + 'T12:00').toISOString(),
      });
      toast.success('Draft updated');
      onSaved(data);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold text-gray-900">Edit draft</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Issue date" type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
        <Input label="Due date" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
      </div>
      <div className="mt-4 space-y-2">
        {form.lineItems.map((li, i) => (
          <div key={i} className="flex items-end gap-2">
            <Input className="flex-1" label={i === 0 ? 'Description' : undefined} value={li.description} onChange={(e) => setItem(i, 'description', e.target.value)} />
            <Input className="w-20" label={i === 0 ? 'Hours' : undefined} type="number" min={0} step="0.01" value={li.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} />
            <Input className="w-28" label={i === 0 ? 'Rate' : undefined} type="number" min={0} step="0.01" value={li.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} />
            <Button
              variant="ghost"
              icon={X}
              title={li.timeEntryIds?.length ? 'Remove - its time entries become unbilled again' : 'Remove'}
              onClick={() => setForm({ ...form, lineItems: form.lineItems.filter((_, j) => j !== i) })}
            />
          </div>
        ))}
        <Button size="sm" variant="secondary" icon={Plus} onClick={() => setForm({ ...form, lineItems: [...form.lineItems, { description: '', quantity: 1, rate: 0, timeEntryIds: [] }] })}>
          Add item
        </Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Input label="Tax %" type="number" min={0} max={100} value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
        <Input label="Discount" type="number" min={0} value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
      </div>
      <Textarea className="mt-3" label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button icon={Save} loading={saving} disabled={!form.lineItems.length} onClick={save}>Save changes</Button>
      </div>
    </Card>
  );
}

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [paidAt, setPaidAt] = useState(toDateInput(new Date()));

  const load = useCallback(() => {
    api
      .get(`/invoices/${id}`)
      .then((r) => setInvoice(r.data))
      .catch((err) => {
        toast.error(errMsg(err));
        navigate('/invoices');
      });
  }, [id, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (name, fn, success) => {
    setBusy(name);
    try {
      await fn();
      toast.success(success);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy('');
    }
  };

  if (!invoice) return <Skeleton className="h-96" />;

  const s = invoice.status;
  const sender = invoice.senderSnapshot || {};
  const client = invoice.clientSnapshot || {};

  const send = () =>
    act('send', async () => setInvoice((await api.post(`/invoices/${id}/send`)).data), `Invoice sent to ${client.email}`);
  const markPaid = () =>
    act(
      'paid',
      async () => {
        setInvoice((await api.post(`/invoices/${id}/mark-paid`, { paidAt: new Date(paidAt + 'T12:00').toISOString() })).data);
        setPayOpen(false);
      },
      'Marked as paid - confirmation emailed to the client',
    );
  const remove = () => {
    if (!window.confirm('Delete this draft? Its time entries will become unbilled again.')) return;
    act('delete', async () => { await api.delete(`/invoices/${id}`); navigate('/invoices'); }, 'Draft deleted');
  };
  const pdf = () => act('pdf', () => downloadInvoicePdf(invoice._id, invoice.number), 'PDF downloaded');
  const copyLink = async () => {
    await navigator.clipboard.writeText(invoice.publicPdfUrl);
    toast.success('Public PDF link copied');
  };

  return (
    <>
      <Link to="/invoices" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeft className="h-4 w-4" /> Invoices
      </Link>

      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">{invoice.number}</h1>
          <StatusBadge status={s} />
        </div>
        <div className="flex flex-wrap gap-2">
          {s === 'draft' && !editing && (
            <>
              <Button variant="secondary" icon={Trash2} loading={busy === 'delete'} onClick={remove}>Delete</Button>
              <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
            </>
          )}
          <Button variant="secondary" icon={Download} loading={busy === 'pdf'} onClick={pdf}>PDF</Button>
          {invoice.publicPdfUrl && <Button variant="secondary" icon={Link2} onClick={copyLink}>Copy client link</Button>}
          {s === 'draft' && !editing && <Button icon={Send} loading={busy === 'send'} onClick={send}>Send to client</Button>}
          {(s === 'sent' || s === 'overdue') && <Button variant="success" icon={CheckCircle2} onClick={() => setPayOpen(true)}>Mark as paid</Button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {editing ? (
            <EditForm invoice={invoice} onCancel={() => setEditing(false)} onSaved={(inv) => { setInvoice(inv); setEditing(false); }} />
          ) : (
            <Card className="overflow-hidden">
              <div className="h-1.5 bg-indigo-600" />
              <div className="p-6 sm:p-8">
                <div className="flex flex-col justify-between gap-6 sm:flex-row">
                  <div>
                    <div className="text-lg font-bold text-gray-900">{sender.businessName || sender.name}</div>
                    <div className="mt-1 whitespace-pre-line text-sm text-gray-500">
                      {[sender.address, sender.email, sender.phone, sender.taxId && `Tax ID: ${sender.taxId}`].filter(Boolean).join('\n')}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-2xl font-extrabold tracking-tight text-indigo-600">INVOICE</div>
                    <div className="text-sm text-gray-600">{invoice.number}</div>
                  </div>
                </div>

                <div className="mt-8 flex flex-col justify-between gap-6 border-t border-gray-100 pt-6 sm:flex-row">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-gray-400">Bill to</div>
                    <div className="mt-1 font-semibold text-gray-900">{client.name}</div>
                    <div className="whitespace-pre-line text-sm text-gray-500">{[client.company, client.address, client.email].filter(Boolean).join('\n')}</div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:text-right">
                    <dt className="text-gray-500">Issue date</dt>
                    <dd className="font-medium">{formatDate(invoice.issueDate)}</dd>
                    <dt className="text-gray-500">Due date</dt>
                    <dd className={`font-medium ${s === 'overdue' ? 'text-red-600' : ''}`}>{formatDate(invoice.dueDate)}</dd>
                  </dl>
                </div>

                <div className="mt-8 overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b-2 border-gray-900/80 text-left text-xs uppercase tracking-wide text-gray-500">
                        <th className="py-2 pr-3 font-semibold">Description</th>
                        <th className="py-2 pr-3 text-right font-semibold">Hours</th>
                        <th className="py-2 pr-3 text-right font-semibold">Rate</th>
                        <th className="py-2 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {invoice.lineItems.map((li, i) => (
                        <tr key={i}>
                          <td className="py-3 pr-3 text-gray-800">
                            {li.description}
                            {li.timeEntryIds?.length > 0 && (
                              <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-gray-400" title="Time entries on this line are locked">
                                <Lock className="h-3 w-3" /> {li.timeEntryIds.length} entries
                              </span>
                            )}
                          </td>
                          <td className="tabular py-3 pr-3 text-right">{li.quantity.toFixed(2)}</td>
                          <td className="tabular py-3 pr-3 text-right">{formatMoney(li.rate, invoice.currency)}</td>
                          <td className="tabular py-3 text-right font-medium">{formatMoney(li.amount, invoice.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <dl className="tabular ml-auto mt-6 max-w-xs space-y-1.5 text-sm">
                  <div className="flex justify-between text-gray-600"><dt>Subtotal</dt><dd>{formatMoney(invoice.subtotal, invoice.currency)}</dd></div>
                  {invoice.discount > 0 && <div className="flex justify-between text-gray-600"><dt>Discount</dt><dd>- {formatMoney(invoice.discount, invoice.currency)}</dd></div>}
                  <div className="flex justify-between text-gray-600"><dt>Tax ({invoice.taxRate}%)</dt><dd>{formatMoney(invoice.taxAmount, invoice.currency)}</dd></div>
                  <div className="flex justify-between rounded-lg bg-indigo-50 px-3 py-2 text-base font-bold text-indigo-700"><dt>Total due</dt><dd>{formatMoney(invoice.total, invoice.currency)}</dd></div>
                </dl>

                {invoice.notes && (
                  <div className="mt-8 border-t border-gray-100 pt-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-gray-400">Notes</div>
                    <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{invoice.notes}</p>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold text-gray-900">Status</h2>
            <Timeline invoice={invoice} />
          </Card>
          <Card className="p-5 text-sm text-gray-600">
            <h2 className="mb-2 font-semibold text-gray-900">What happens next?</h2>
            {s === 'draft' && <p>This is a draft: you can still edit or delete it. Sending emails the client a link to the PDF and locks the invoice.</p>}
            {s === 'sent' && <p>Waiting for payment. If it isn't paid by {formatDate(invoice.dueDate)}, the daily check marks it overdue and emails the client a reminder.</p>}
            {s === 'overdue' && <p>This invoice is past due and a reminder was emailed to the client. Mark it as paid once you receive the money.</p>}
            {s === 'paid' && <p>All done. A payment confirmation was emailed to the client.</p>}
          </Card>
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Mark ${invoice.number} as paid`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="success" loading={busy === 'paid'} onClick={markPaid}>Confirm payment</Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-gray-600">
          Record a payment of <strong>{formatMoney(invoice.total, invoice.currency)}</strong>. The client will get a confirmation email.
        </p>
        <Input label="Payment date" type="date" max={toDateInput(new Date())} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
      </Modal>
    </>
  );
}
