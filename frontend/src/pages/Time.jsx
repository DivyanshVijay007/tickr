import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, startOfDay, endOfDay, subDays } from 'date-fns';
import toast from 'react-hot-toast';
import { Play, Square, Plus, Lock, Pencil, Trash2, Timer as TimerIcon, FolderKanban } from 'lucide-react';
import { api, errMsg, fieldErrors } from '../api';
import { useTimer } from '../context/TimerContext';
import { Button, Card, Input, Select, Modal, PageHeader, EmptyState, TableSkeleton, Toggle, Pagination } from '../components/ui';
import { formatClock, formatDuration, formatTime, toDateInput } from '../utils/format';

function TimerCard({ projects }) {
  const { running, elapsed, start, stop, busy } = useTimer();
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!projectId && projects.length) setProjectId(projects[0]._id);
  }, [projects, projectId]);

  const onStart = async (e) => {
    e.preventDefault();
    if (await start(projectId, description)) setDescription('');
  };

  if (running) {
    return (
      <Card className="flex flex-col gap-4 border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-indigo-700">
            <span className="pulse-dot h-2 w-2 rounded-full bg-red-500" /> Timer running
          </div>
          <div className="mt-1 truncate text-lg font-semibold text-gray-900">{running.description || 'No description'}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: running.projectColor }} />
            {running.projectName} · {running.clientName} · started {formatTime(running.startTime)}
          </div>
        </div>
        <div className="tabular font-mono text-4xl font-bold text-indigo-700">{formatClock(elapsed)}</div>
        <Button variant="danger" size="lg" icon={Square} loading={busy} onClick={stop}>
          Stop
        </Button>
      </Card>
    );
  }

  if (!projects.length) {
    return (
      <Card>
        <EmptyState icon={FolderKanban} title="Create a project first" text="Time is tracked against a project. Add a client and a project to start the timer." action={<Link to="/projects"><Button>Go to projects</Button></Link>} />
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <form onSubmit={onStart} className="flex flex-col gap-3 md:flex-row md:items-end">
        <Input className="flex-1" label="What are you working on?" placeholder="e.g. Homepage redesign" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Select className="md:w-64" label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} - {p.clientName}
            </option>
          ))}
        </Select>
        <Button type="submit" size="lg" icon={Play} loading={busy}>
          Start timer
        </Button>
      </form>
    </Card>
  );
}

const emptyForm = (projects) => ({
  projectId: projects[0]?._id || '',
  description: '',
  date: toDateInput(new Date()),
  start: '09:00',
  end: '10:00',
  billable: true,
});

function EntryModal({ open, onClose, projects, entry, onSaved }) {
  const [form, setForm] = useState(emptyForm(projects));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      entry
        ? {
            projectId: entry.projectId,
            description: entry.description,
            date: toDateInput(entry.startTime),
            start: format(new Date(entry.startTime), 'HH:mm'),
            end: format(new Date(entry.endTime), 'HH:mm'),
            billable: entry.billable,
          }
        : emptyForm(projects),
    );
  }, [open, entry, projects]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    const startTime = new Date(`${form.date}T${form.start}`);
    let endTime = new Date(`${form.date}T${form.end}`);
    if (endTime <= startTime) endTime = new Date(endTime.getTime() + 24 * 3600 * 1000); // past midnight
    const body = { projectId: form.projectId, description: form.description, billable: form.billable, startTime, endTime };
    setSaving(true);
    try {
      if (entry) await api.put(`/time/entries/${entry._id}`, body);
      else await api.post('/time/entries', body);
      toast.success(entry ? 'Entry updated' : 'Time added');
      onSaved();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const minutes = Math.round((new Date(`${form.date}T${form.end}`) - new Date(`${form.date}T${form.start}`)) / 60000);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entry ? 'Edit time entry' : 'Add time manually'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="entry-form" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id="entry-form" onSubmit={save} className="space-y-4">
        <Select label="Project" value={form.projectId} error={errors.projectId} onChange={set('projectId')} required>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} - {p.clientName}
            </option>
          ))}
        </Select>
        <Input label="Description" placeholder="What did you work on?" value={form.description} onChange={set('description')} />
        <div className="grid grid-cols-3 gap-3">
          <Input label="Date" type="date" required value={form.date} onChange={set('date')} />
          <Input label="Start" type="time" required value={form.start} onChange={set('start')} />
          <Input label="End" type="time" required value={form.end} error={errors.endTime} onChange={set('end')} />
        </div>
        <div className="flex items-center justify-between">
          <Toggle checked={form.billable} onChange={(v) => setForm({ ...form, billable: v })} label="Billable" />
          <span className="text-sm text-gray-500">Duration: {formatDuration(minutes > 0 ? minutes : minutes + 1440)}</span>
        </div>
      </form>
    </Modal>
  );
}

export default function TimePage() {
  const { version, bump } = useTimer();
  const [projects, setProjects] = useState([]);
  const [filters, setFilters] = useState({ from: toDateInput(subDays(new Date(), 13)), to: toDateInput(new Date()), projectId: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [modal, setModal] = useState({ open: false, entry: null });

  useEffect(() => {
    api.get('/projects').then((r) => setProjects(r.data)).catch((err) => toast.error(errMsg(err)));
  }, []);

  const load = useCallback(() => {
    const params = { page, limit: 100 };
    if (filters.from) params.from = startOfDay(new Date(filters.from + 'T00:00')).toISOString();
    if (filters.to) params.to = endOfDay(new Date(filters.to + 'T00:00')).toISOString();
    if (filters.projectId) params.projectId = filters.projectId;
    api
      .get('/time/entries', { params })
      .then((r) => setData(r.data))
      .catch((err) => toast.error(errMsg(err)));
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load, version]);

  // group entries by day
  const days = useMemo(() => {
    const map = new Map();
    for (const e of data?.items || []) {
      const key = format(new Date(e.startTime), 'yyyy-MM-dd');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    }
    return [...map.entries()];
  }, [data]);

  const remove = async (entry) => {
    if (!window.confirm('Delete this time entry?')) return;
    try {
      await api.delete(`/time/entries/${entry._id}`);
      toast.success('Entry deleted');
      bump();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Time tracking"
        subtitle="Start the timer or add time you forgot to track."
        actions={
          <Button variant="secondary" icon={Plus} disabled={!projects.length} onClick={() => setModal({ open: true, entry: null })}>
            Add time manually
          </Button>
        }
      />

      <TimerCard projects={projects.filter((p) => !p.archived)} />

      <Card className="mt-6">
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 md:flex-row md:items-end">
          <div className="flex-1">
            <h2 className="font-semibold text-gray-900">Timesheet</h2>
            {data && <p className="text-sm text-gray-500">Total: {formatDuration(data.totalMinutes)}</p>}
          </div>
          <Input label="From" type="date" value={filters.from} onChange={(e) => { setPage(1); setFilters({ ...filters, from: e.target.value }); }} />
          <Input label="To" type="date" value={filters.to} onChange={(e) => { setPage(1); setFilters({ ...filters, to: e.target.value }); }} />
          <Select label="Project" value={filters.projectId} onChange={(e) => { setPage(1); setFilters({ ...filters, projectId: e.target.value }); }}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>

        {!data ? (
          <TableSkeleton />
        ) : days.length === 0 ? (
          <EmptyState icon={TimerIcon} title="No time in this period" text="Start the timer above or add an entry manually." />
        ) : (
          <div>
            {days.map(([day, entries]) => (
              <div key={day}>
                <div className="flex justify-between bg-gray-50/80 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <span>{format(new Date(day + 'T00:00'), 'EEEE, dd MMM yyyy')}</span>
                  <span className="tabular">{formatDuration(entries.filter((e) => !e.isRunning).reduce((s, e) => s + e.durationMinutes, 0))}</span>
                </div>
                <ul className="divide-y divide-gray-100">
                  {entries.map((e) => (
                    <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.projectColor }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-gray-900">{e.description || <span className="text-gray-400">No description</span>}</div>
                        <div className="truncate text-xs text-gray-500">
                          {e.projectName} · {e.clientName}
                        </div>
                      </div>
                      {!e.billable && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">Non-billable</span>}
                      {e.billed && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700" title="Billed on an invoice - locked">
                          <Lock className="h-3 w-3" /> Billed
                        </span>
                      )}
                      <span className="tabular w-28 text-right text-sm text-gray-500">
                        {formatTime(e.startTime)} - {e.isRunning ? 'now' : formatTime(e.endTime)}
                      </span>
                      <span className="tabular w-16 text-right text-sm font-semibold text-gray-900">{e.isRunning ? '…' : formatDuration(e.durationMinutes)}</span>
                      <div className="flex w-16 justify-end gap-1">
                        {!e.isRunning && (
                          <>
                            <button
                              disabled={e.billed}
                              title={e.billed ? 'Locked: this entry has been invoiced' : 'Edit'}
                              onClick={() => setModal({ open: true, entry: e })}
                              className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              disabled={e.billed}
                              title={e.billed ? 'Locked: this entry has been invoiced' : 'Delete'}
                              onClick={() => remove(e)}
                              className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <Pagination page={data.page} pages={data.pages} onChange={setPage} />
          </div>
        )}
      </Card>

      <EntryModal open={modal.open} entry={modal.entry} projects={projects} onClose={() => setModal({ open: false, entry: null })} onSaved={bump} />
    </>
  );
}
