'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { can, useAuth } from '@/lib/auth';
import { Card, ErrorBox, Field, Loading, Modal, PageHeader, Stat, StatusBadge, useAction, useApi } from '@/components/ui';
import { dueLabel, fmtDate, fmtShort, isoDay, ref, ROLE_LABEL, STATUS_LABEL } from '@/lib/format';

export default function TeamPage() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('true');
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [noteFor, setNoteFor] = useState<any>(null);

  const team = useApi<any[]>('/users');
  const tasks = useApi<any[]>('/tasks');
  const profile = useApi<any>(selected ? `/users/${selected}` : null);
  const mgmt = can(user, 'mgmt');

  useEffect(() => { if (user && !selected) setSelected(user.role === 'TAILOR' || !mgmt ? user.id : null); }, [user, selected, mgmt]);

  const people = (team.data ?? []).filter((u) =>
    (!q || u.name.toLowerCase().includes(q.toLowerCase())) && (!role || u.role === role) && (active === '' || String(u.active) === active));
  const activePeople = (team.data ?? []).filter((u) => u.active);
  const openTasks = (tasks.data ?? []).filter((t) => t.status !== 'DONE');
  const tailorJobs = activePeople.reduce((s, u) => s + u.openJobs, 0);
  const overdueJobs = activePeople.reduce((s, u) => s + u.overdueJobs, 0);
  const reloadAll = () => { team.reload(); tasks.reload(); profile.reload(); };

  const updateTask = (id: number, body: any) => api(`/tasks/${id}`, { method: 'PATCH', body }).then(reloadAll);

  return (
    <div className="stack">
      <PageHeader title="Team & work" subtitle="People, responsibilities and work in progress. Access is based on role, not job title alone.">
        {can(user, 'admin') && <button className="btn primary" onClick={() => setAdding(true)}>+ Add employee</button>}
      </PageHeader>

      <div className="stats">
        <Stat label="Active team members" value={activePeople.length} sub={`${new Set(activePeople.map((u) => u.role)).size} of 5 roles represented`} />
        <Stat label="Open tailoring jobs" value={tailorJobs} sub={`Assigned to ${activePeople.filter((u) => u.openJobs).map((u) => u.name).join(', ') || 'nobody'}`} />
        <Stat label={mgmt ? 'Store & admin tasks' : 'My open tasks'} value={openTasks.length} sub={mgmt ? activePeople.filter((u) => u.openTasks).map((u) => `${u.name.split(' ')[0]} ${u.openTasks}`).join(' · ') : 'Assigned to you'} />
        <Stat label="Overdue jobs" value={overdueJobs} sub={overdueJobs ? 'Follow up today' : 'None'} />
      </div>

      <div className="filters">
        <input placeholder="Search employee" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Role: All</option>
          {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={active} onChange={(e) => setActive(e.target.value)}>
          <option value="true">Status: Active</option><option value="false">Inactive</option><option value="">All</option>
        </select>
      </div>

      <Card title="Employee directory" subtitle="Roles: Admin / owner, Manager, Employee, Inventory staff and Tailor. Click a person to see their profile.">
        {!team.data ? <Loading error={team.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Employee</th><th>Role</th><th>Status</th><th>Assigned workload</th><th>Work due</th></tr></thead>
              <tbody>
                {people.map((u) => (
                  <tr key={u.id} className={`clickable ${selected === u.id ? 'selected' : ''}`} onClick={() => setSelected(u.id)}>
                    <td><b>{u.name}</b></td>
                    <td>{ROLE_LABEL[u.role]}</td>
                    <td>{u.active ? <span className="badge green">Active</span> : <span className="badge">Inactive</span>}</td>
                    <td>{[u.openTasks && `${u.openTasks} task(s)`, u.openJobs && `${u.openJobs} open job(s)`, u.readyJobs && `${u.readyJobs} ready`].filter(Boolean).join(' + ') || '—'}</td>
                    <td>{u.overdueJobs ? <span className="badge red">{u.overdueJobs} overdue</span> : u.nextDue ? `${fmtShort(u.nextDue)} · ${dueLabel(u.nextDue)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid2">
        {mgmt ? <AssignWork people={activePeople} onDone={reloadAll} /> : (
          <div className="banner">
            <b>Permission · {ROLE_LABEL[user!.role]} view</b>
            You can read the directory and update your own assigned work. You cannot assign work, change roles or grant access.
          </div>
        )}
        {profile.data ? (
          <Card title={`Employee profile · ${profile.data.name}`} subtitle={`EMP-${String(profile.data.id).padStart(3, '0')} · ${ROLE_LABEL[profile.data.role]}`}>
            <div className="row" style={{ marginBottom: 8 }}>{profile.data.active ? <span className="badge green">Active</span> : <span className="badge">Inactive</span>}</div>
            <p style={{ margin: '4px 0' }}>Contact: {profile.data.phone ?? '—'} · {profile.data.email}</p>
            {profile.data.role === 'TAILOR' && <p style={{ margin: '4px 0' }}>Open workload: {profile.data.tailorJobs.filter((j: any) => j.status !== 'COMPLETED').length} tailoring job(s) · Ready for handoff: {profile.data.tailorJobs.filter((j: any) => j.status === 'COMPLETED').map((j: any) => ref.job(j.id)).join(', ') || 'none'}</p>}
            <p style={{ margin: '8px 0 4px' }}><b>Permissions</b></p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{profile.data.permissions.map((p: string) => <li key={p}>{p}</li>)}</ul>
            <div style={{ marginTop: 12 }}>
              {can(user, 'admin')
                ? <button className="btn" onClick={() => setManaging(true)}>Manage access</button>
                : <><button className="btn" disabled>Manage access · owner only</button><p className="muted small">Read-only. Ask the Admin / owner to change access.</p></>}
            </div>
          </Card>
        ) : <Card title="Employee profile"><p className="muted">Select someone in the directory.</p></Card>}
      </div>

      {profile.data?.role === 'TAILOR' && (
        <Card title={`Assigned jobs · ${profile.data.name}`} subtitle="Open jobs plus completed jobs awaiting collection">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Reference</th><th>Customer</th><th>Garment</th><th>Due date</th><th>Status</th></tr></thead>
              <tbody>
                {profile.data.tailorJobs.map((j: any) => (
                  <tr key={j.id}>
                    <td><Link className="link" href={`/dashboard/tailoring/${j.id}`}>{ref.job(j.id)}</Link></td>
                    <td>{j.customerName}</td><td>{j.garmentType}{j.isAlteration ? ' · alteration' : ''}</td>
                    <td>{fmtDate(j.dueDate)}{j.status !== 'COMPLETED' && <span className="muted small"> · {dueLabel(j.dueDate)}</span>}</td>
                    <td><StatusBadge status={j.status} overdue={j.overdue} /></td>
                  </tr>
                ))}
                {profile.data.tailorJobs.length === 0 && <tr><td colSpan={5} className="empty">No open jobs</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title={mgmt ? 'Work assignments' : 'My work'} subtitle="Store and admin tasks. Update status and add notes as work moves.">
        {!tasks.data ? <Loading error={tasks.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Task</th><th>Assigned to</th><th>Due</th><th>Status</th><th>Notes</th><th></th></tr></thead>
              <tbody>
                {tasks.data.map((t) => {
                  const mine = t.assigneeId === user?.id || mgmt;
                  return (
                    <tr key={t.id}>
                      <td><b>{ref.task(t.id)}</b> · {t.title}<div className="muted small">by {t.assignedBy.name}</div></td>
                      <td>{t.assignee.name}</td>
                      <td>{fmtShort(t.dueDate)}{t.status !== 'DONE' && <div className="muted small">{dueLabel(t.dueDate)}</div>}</td>
                      <td>
                        {mine ? (
                          <select value={t.status} onChange={(e) => updateTask(t.id, { status: e.target.value })} style={{ width: 'auto' }}>
                            <option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="DONE">Done</option>
                          </select>
                        ) : STATUS_LABEL[t.status]}
                      </td>
                      <td className="small" style={{ whiteSpace: 'pre-wrap', maxWidth: 320 }}>{t.notes}</td>
                      <td>{mine && <button className="btn sm" onClick={() => setNoteFor(t)}>Add note</button>}</td>
                    </tr>
                  );
                })}
                {tasks.data.length === 0 && <tr><td colSpan={6} className="empty">No tasks</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {adding && <AddEmployee onClose={() => setAdding(false)} onDone={reloadAll} />}
      {managing && profile.data && <ManageAccess person={profile.data} onClose={() => setManaging(false)} onDone={reloadAll} />}
      {noteFor && <TaskNote task={noteFor} onClose={() => setNoteFor(null)} onDone={reloadAll} />}
    </div>
  );
}

function AssignWork({ people, onDone }: { people: any[]; onDone: () => void }) {
  const [f, setF] = useState({ assigneeId: '', title: '', dueDate: isoDay(), status: 'PENDING', notes: '' });
  const [ok, setOk] = useState(false);
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card title="Assign work" subtitle="Manager and owner can assign work">
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        setOk(false);
        run(() => api('/tasks', { body: { ...f, assigneeId: Number(f.assigneeId), dueDate: new Date(f.dueDate + 'T18:00:00').toISOString(), notes: f.notes || undefined } }),
          () => { setF({ ...f, title: '', notes: '' }); setOk(true); onDone(); });
      }}>
        <Field label="Employee *">
          <select value={f.assigneeId} onChange={set('assigneeId')} required>
            <option value="">Choose…</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.name} · {ROLE_LABEL[u.role]}</option>)}
          </select>
        </Field>
        <Field label="Task *"><input value={f.title} onChange={set('title')} required placeholder="e.g. Confirm BL-02 supplier availability" /></Field>
        <div className="form-grid">
          <Field label="Due date *"><input type="date" value={f.dueDate} onChange={set('dueDate')} required /></Field>
          <Field label="Task status"><select value={f.status} onChange={set('status')}><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option></select></Field>
        </div>
        <Field label="Reference & notes"><textarea rows={2} value={f.notes} onChange={set('notes')} /></Field>
        <ErrorBox error={error} />
        {ok && <div className="banner">Task assigned.</div>}
        <div><button className="btn primary" disabled={busy}>Assign task</button></div>
      </form>
    </Card>
  );
}

function AddEmployee({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'EMPLOYEE', password: '' });
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Add employee" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => api('/users', { body: { ...f, phone: f.phone || undefined } }), () => { onDone(); onClose(); }); }}>
        <div className="form-grid">
          <Field label="Full name *"><input value={f.name} onChange={set('name')} required /></Field>
          <Field label="Phone"><input value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Login email *"><input type="email" value={f.email} onChange={set('email')} required /></Field>
          <Field label="Role">
            <select value={f.role} onChange={set('role')}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
          <Field label="Initial password * (min 6)" full><input type="password" value={f.password} onChange={set('password')} required minLength={6} autoComplete="new-password" /></Field>
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Add</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function ManageAccess({ person, onClose, onDone }: { person: any; onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState(person.role);
  const [activeVal, setActiveVal] = useState(person.active);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Manage access · ${person.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api(`/users/${person.id}`, { method: 'PATCH', body: { role, active: activeVal, password: password || undefined } }), () => { onDone(); onClose(); });
      }}>
        <div className="form-grid">
          <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Account"><select value={String(activeVal)} onChange={(e) => setActiveVal(e.target.value === 'true')}><option value="true">Active</option><option value="false">Deactivated (cannot log in)</option></select></Field>
          <Field label="Reset password (optional)" full><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} autoComplete="new-password" /></Field>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Changes apply immediately: permissions are checked on the server on every request.</p>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function TaskNote({ task, onClose, onDone }: { task: any; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Add work note · ${task.title}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => api(`/tasks/${task.id}`, { method: 'PATCH', body: { addNote: note } }), () => { onDone(); onClose(); }); }}>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required autoFocus />
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Add note</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
