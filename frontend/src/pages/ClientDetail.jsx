import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Pencil, Plus, FileText, Mail, Phone, MapPin } from 'lucide-react';
import { api, errMsg } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Card, PageHeader, Skeleton, StatusBadge, EmptyState, Th, Td } from '../components/ui';
import { ClientModal } from './Clients';
import { ProjectModal } from './Projects';
import { formatMoney, formatDate } from '../utils/format';

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currency } = useAuth();
  const [client, setClient] = useState(null);
  const [projects, setProjects] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [editOpen, setEditOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);

  const load = useCallback(() => {
    Promise.all([api.get(`/clients/${id}`), api.get('/projects', { params: { clientId: id, archived: 'all' } }), api.get('/invoices', { params: { clientId: id, limit: 50 } })])
      .then(([c, p, i]) => {
        setClient(c.data);
        setProjects(p.data);
        setInvoices(i.data.items);
      })
      .catch((err) => {
        toast.error(errMsg(err));
        navigate('/clients');
      });
  }, [id, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  if (!client) return <Skeleton className="h-64" />;

  const unbilled = projects.reduce((s, p) => s + p.unbilledHours, 0);
  const outstanding = invoices.filter((i) => ['sent', 'overdue'].includes(i.status)).reduce((s, i) => s + i.total, 0);

  return (
    <>
      <Link to="/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeft className="h-4 w-4" /> Clients
      </Link>
      <PageHeader
        title={client.name}
        subtitle={client.company || 'Client'}
        actions={
          <>
            <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>
              Edit
            </Button>
            <Button icon={FileText} disabled={!unbilled} onClick={() => navigate(`/invoices/new?clientId=${client._id}`)}>
              Invoice unbilled time
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-3 p-5 text-sm">
          <h2 className="font-semibold text-gray-900">Details</h2>
          <p className="flex items-center gap-2 text-gray-600"><Mail className="h-4 w-4 text-gray-400" /> {client.email}</p>
          {client.phone && <p className="flex items-center gap-2 text-gray-600"><Phone className="h-4 w-4 text-gray-400" /> {client.phone}</p>}
          {client.address && <p className="flex items-start gap-2 whitespace-pre-line text-gray-600"><MapPin className="mt-0.5 h-4 w-4 text-gray-400" /> {client.address}</p>}
          <div className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-3">
            <div>
              <div className="text-xs text-gray-500">Payment terms</div>
              <div className="font-semibold">{client.paymentTermsDays} days</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">Unbilled time</div>
              <div className="tabular font-semibold">{unbilled.toFixed(2)} h</div>
            </div>
            <div className="col-span-2">
              <div className="text-xs text-gray-500">Outstanding</div>
              <div className="tabular font-semibold">{formatMoney(outstanding, currency)}</div>
            </div>
          </div>
          {client.notes && <p className="border-t border-gray-100 pt-3 text-gray-600">{client.notes}</p>}
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <h2 className="font-semibold text-gray-900">Projects</h2>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setProjectOpen(true)}>
                Add project
              </Button>
            </div>
            {projects.length === 0 ? (
              <EmptyState title="No projects for this client" />
            ) : (
              <ul className="divide-y divide-gray-100">
                {projects.map((p) => (
                  <li key={p._id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                    <span className="flex-1 font-medium text-gray-900">
                      {p.name} {p.archived && <span className="ml-1 text-xs text-gray-400">(archived)</span>}
                    </span>
                    <span className="tabular text-gray-500">{formatMoney(p.hourlyRate, currency)}/h</span>
                    <span className="tabular w-24 text-right text-gray-500">{p.totalHours} h total</span>
                    <span className="tabular w-24 text-right font-medium text-indigo-600">{p.unbilledHours} h unbilled</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="border-b border-gray-100 px-5 py-4">
              <h2 className="font-semibold text-gray-900">Invoices</h2>
            </div>
            {invoices.length === 0 ? (
              <EmptyState title="No invoices for this client yet" />
            ) : (
              <table className="min-w-full">
                <thead className="bg-gray-50/70">
                  <tr>
                    <Th>Number</Th>
                    <Th>Issued</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.map((inv) => (
                    <tr key={inv._id} className="cursor-pointer hover:bg-gray-50" onClick={() => navigate(`/invoices/${inv._id}`)}>
                      <Td className="font-medium text-gray-900">{inv.number}</Td>
                      <Td>{formatDate(inv.issueDate)}</Td>
                      <Td><StatusBadge status={inv.status} /></Td>
                      <Td className="tabular text-right font-medium">{formatMoney(inv.total, inv.currency)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      <ClientModal open={editOpen} client={client} onClose={() => setEditOpen(false)} onSaved={load} />
      <ProjectModal open={projectOpen} clients={[client]} defaultClientId={client._id} onClose={() => setProjectOpen(false)} onSaved={load} />
    </>
  );
}
