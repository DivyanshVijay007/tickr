import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, FolderKanban, Pencil, Archive, ArchiveRestore } from 'lucide-react';
import { api, errMsg, fieldErrors } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Input, Select, Textarea, Modal, PageHeader, EmptyState, Skeleton, Toggle } from '../components/ui';
import { formatMoney } from '../utils/format';

const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];

export function ProjectModal({ open, onClose, project, clients, defaultClientId, onSaved }) {
  const { currency } = useAuth();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      project
        ? { clientId: project.clientId, name: project.name, description: project.description, hourlyRate: project.hourlyRate, color: project.color }
        : { clientId: defaultClientId || clients[0]?._id || '', name: '', description: '', hourlyRate: '', color: COLORS[0] },
    );
  }, [open, project, clients, defaultClientId]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, hourlyRate: Number(form.hourlyRate) };
      const res = project ? await api.put(`/projects/${project._id}`, body) : await api.post('/projects', body);
      toast.success(project ? 'Project updated' : 'Project created');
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
      title={project ? 'Edit project' : 'New project'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="project-form" loading={saving} disabled={!clients.length}>
            Save project
          </Button>
        </>
      }
    >
      {!clients.length ? (
        <p className="text-sm text-gray-600">Add a client first - every project belongs to a client.</p>
      ) : (
        <form id="project-form" onSubmit={save} className="space-y-4">
          <Select label="Client *" value={form.clientId} error={errors.clientId} onChange={set('clientId')} required>
            {clients.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
                {c.company ? ` (${c.company})` : ''}
              </option>
            ))}
          </Select>
          <Input label="Project name *" required value={form.name} error={errors.name} onChange={set('name')} />
          <Input label={`Hourly rate (${currency}) *`} type="number" min={0} step="0.01" required value={form.hourlyRate} error={errors.hourlyRate} onChange={set('hourlyRate')} />
          <Textarea label="Description" rows={2} value={form.description} onChange={set('description')} />
          <div>
            <span className="mb-1 block text-sm font-medium text-gray-700">Colour</span>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setForm({ ...form, color: c })}
                  className={`h-7 w-7 rounded-full ring-offset-2 cursor-pointer ${form.color === c ? 'ring-2 ring-gray-900' : ''}`}
                  style={{ background: c }}
                  aria-label={`Colour ${c}`}
                />
              ))}
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function Projects() {
  const { currency } = useAuth();
  const [projects, setProjects] = useState(null);
  const [clients, setClients] = useState([]);
  const [archived, setArchived] = useState(false);
  const [modal, setModal] = useState({ open: false, project: null });

  const load = useCallback(() => {
    api
      .get('/projects', { params: { archived } })
      .then((r) => setProjects(r.data))
      .catch((err) => toast.error(errMsg(err)));
  }, [archived]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    api.get('/clients').then((r) => setClients(r.data)).catch(() => {});
  }, []);

  const toggleArchive = async (p) => {
    try {
      await api.patch(`/projects/${p._id}/archive`);
      toast.success(p.archived ? 'Project restored' : 'Project archived');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle="Each project belongs to a client and has its own hourly rate."
        actions={
          <>
            <Toggle checked={archived} onChange={setArchived} label="Show archived" />
            <Button icon={Plus} onClick={() => setModal({ open: true, project: null })}>
              New project
            </Button>
          </>
        }
      />

      {!projects ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <Card>
          <EmptyState
            icon={FolderKanban}
            title={archived ? 'No archived projects' : 'No projects yet'}
            text={!archived ? (clients.length ? 'Create a project to start tracking time.' : 'Add a client first, then create a project for them.') : undefined}
            action={!archived && <Button icon={Plus} onClick={() => setModal({ open: true, project: null })}>New project</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Card key={p._id} className="overflow-hidden">
              <div className="h-1.5" style={{ background: p.color }} />
              <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-gray-900">{p.name}</h3>
                    <p className="truncate text-sm text-gray-500">{p.clientName}</p>
                  </div>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setModal({ open: true, project: p })} title="Edit" />
                    <Button variant="ghost" size="sm" icon={p.archived ? ArchiveRestore : Archive} onClick={() => toggleArchive(p)} title={p.archived ? 'Restore' : 'Archive'} />
                  </div>
                </div>
                {p.description && <p className="mt-2 line-clamp-2 text-sm text-gray-600">{p.description}</p>}
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-gray-100 pt-4 text-center">
                  <div>
                    <div className="text-xs text-gray-500">Rate</div>
                    <div className="tabular text-sm font-semibold text-gray-900">{formatMoney(p.hourlyRate, currency)}/h</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Total</div>
                    <div className="tabular text-sm font-semibold text-gray-900">{p.totalHours} h</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Unbilled</div>
                    <div className="tabular text-sm font-semibold text-indigo-600">{p.unbilledHours} h</div>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ProjectModal open={modal.open} project={modal.project} clients={clients} onClose={() => setModal({ open: false, project: null })} onSaved={load} />
    </>
  );
}
