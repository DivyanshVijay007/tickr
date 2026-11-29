import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Search, Users, Pencil, Archive, ArchiveRestore } from 'lucide-react';
import { api, errMsg, fieldErrors } from '../api';
import { Button, Card, Input, Textarea, Modal, PageHeader, EmptyState, TableSkeleton, Toggle, Th, Td } from '../components/ui';

const EMPTY = { name: '', email: '', company: '', address: '', phone: '', paymentTermsDays: 15, notes: '' };

export function ClientModal({ open, onClose, client, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setErrors({});
      setForm(client ? { ...EMPTY, ...client } : EMPTY);
    }
  }, [open, client]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const body = {
      name: form.name,
      email: form.email,
      company: form.company,
      address: form.address,
      phone: form.phone,
      paymentTermsDays: Number(form.paymentTermsDays),
      notes: form.notes,
    };
    try {
      const res = client ? await api.put(`/clients/${client._id}`, body) : await api.post('/clients', body);
      toast.success(client ? 'Client updated' : 'Client added');
      onSaved(res.data);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={client ? 'Edit client' : 'New client'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="client-form" loading={saving}>
            Save client
          </Button>
        </>
      }
    >
      <form id="client-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Input label="Contact name *" required value={form.name} error={errors.name} onChange={set('name')} />
        <Input label="Email *" type="email" required value={form.email} error={errors.email} onChange={set('email')} hint="Invoices are emailed here" />
        <Input label="Company" value={form.company} onChange={set('company')} />
        <Input label="Phone" value={form.phone} onChange={set('phone')} />
        <Textarea className="sm:col-span-2" label="Billing address" rows={2} value={form.address} onChange={set('address')} />
        <Input label="Payment terms (days)" type="number" min={0} max={365} value={form.paymentTermsDays} error={errors.paymentTermsDays} onChange={set('paymentTermsDays')} hint="Due date = issue date + this many days" />
        <Textarea className="sm:col-span-2" label="Notes" rows={2} value={form.notes} onChange={set('notes')} />
      </form>
    </Modal>
  );
}

export default function Clients() {
  const navigate = useNavigate();
  const [clients, setClients] = useState(null);
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [modal, setModal] = useState({ open: false, client: null });

  const load = useCallback(() => {
    api
      .get('/clients', { params: { search: search || undefined, archived } })
      .then((r) => setClients(r.data))
      .catch((err) => toast.error(errMsg(err)));
  }, [search, archived]);

  useEffect(() => {
    const t = setTimeout(load, 250); // debounce search typing
    return () => clearTimeout(t);
  }, [load]);

  const toggleArchive = async (c) => {
    try {
      await api.patch(`/clients/${c._id}/archive`);
      toast.success(c.archived ? 'Client restored' : 'Client archived');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <>
      <PageHeader title="Clients" subtitle="The people and companies you work for." actions={<Button icon={Plus} onClick={() => setModal({ open: true, client: null })}>New client</Button>} />

      <Card>
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              placeholder="Search by name, company or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Toggle checked={archived} onChange={setArchived} label="Show archived" />
        </div>

        {!clients ? (
          <TableSkeleton />
        ) : clients.length === 0 ? (
          <EmptyState
            icon={Users}
            title={archived ? 'No archived clients' : search ? 'No clients match your search' : 'No clients yet'}
            text={!archived && !search ? 'Add your first client to start tracking time for them.' : undefined}
            action={!archived && !search && <Button icon={Plus} onClick={() => setModal({ open: true, client: null })}>Add client</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead className="bg-gray-50/70">
                <tr>
                  <Th>Client</Th>
                  <Th>Email</Th>
                  <Th>Terms</Th>
                  <Th>Projects</Th>
                  <Th className="text-right">Unbilled</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {clients.map((c) => (
                  <tr key={c._id} className="cursor-pointer hover:bg-gray-50" onClick={() => navigate(`/clients/${c._id}`)}>
                    <Td>
                      <div className="font-medium text-gray-900">{c.name}</div>
                      {c.company && <div className="text-xs text-gray-500">{c.company}</div>}
                    </Td>
                    <Td>{c.email}</Td>
                    <Td>{c.paymentTermsDays} days</Td>
                    <Td>{c.projectCount}</Td>
                    <Td className="tabular text-right font-medium">{c.unbilledHours ? `${c.unbilledHours} h` : '-'}</Td>
                    <Td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setModal({ open: true, client: c })} title="Edit" />
                        <Button variant="ghost" size="sm" icon={c.archived ? ArchiveRestore : Archive} onClick={() => toggleArchive(c)} title={c.archived ? 'Restore' : 'Archive'} />
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ClientModal open={modal.open} client={modal.client} onClose={() => setModal({ open: false, client: null })} onSaved={load} />
    </>
  );
}
