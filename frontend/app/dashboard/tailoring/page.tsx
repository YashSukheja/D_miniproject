'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { can, useAuth } from '@/lib/auth';
import { Card, ErrorBox, Field, Loading, Modal, PageHeader, Stat, StatusBadge, useAction, useApi } from '@/components/ui';
import { dueLabel, fmtDate, isoDay, qty, ref } from '@/lib/format';

const MEASUREMENT_PRESETS: Record<string, string[]> = {
  Blouse: ['Bust', 'Waist', 'Shoulder', 'Armhole', 'Sleeve length', 'Sleeve round', 'Blouse length', 'Front neck depth', 'Back neck depth'],
  Suit: ['Bust', 'Waist', 'Hip', 'Shoulder', 'Kurta length', 'Sleeve length', 'Pant length', 'Pant waist'],
  Other: ['Length', 'Waist'],
};
const presetFor = (garment: string) =>
  /blouse/i.test(garment) ? MEASUREMENT_PRESETS.Blouse : /suit|kurta|salwar/i.test(garment) ? MEASUREMENT_PRESETS.Suit : MEASUREMENT_PRESETS.Other;

export default function TailoringPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [due, setDue] = useState('');
  const [tailorId, setTailorId] = useState('');
  const [alteration, setAlteration] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new')) setCreating(true);
  }, []);

  const summary = useApi<any>('/jobs/summary');
  const jobs = useApi<any[]>(`/jobs?q=${encodeURIComponent(q)}&status=${status}&due=${due}&tailorId=${tailorId}&alteration=${alteration}`);
  const team = useApi<any[]>('/users');
  const tailors = (team.data ?? []).filter((u) => u.role === 'TAILOR' && u.active);
  const s = summary.data;
  const tab = (label: string, active: boolean, onClick: () => void) => <button className={active ? 'active' : ''} onClick={onClick}>{label}</button>;
  const resetTabs = () => { setStatus(''); setAlteration(''); setDue(''); };

  return (
    <div className="stack">
      <PageHeader title="Tailoring" subtitle="Track every fitting, material handoff and collection, without changing stock at job creation.">
        {can(user, 'frontDesk') && <button className="btn primary" onClick={() => setCreating(true)}>+ Create job</button>}
      </PageHeader>

      {s ? (
        <div className="stats">
          <Stat label="Pending" value={s.pending} sub="Created or assigned" onClick={() => { resetTabs(); setStatus('PENDING'); }} />
          <Stat label="In progress" value={s.inProgress} sub="Being stitched" onClick={() => { resetTabs(); setStatus('IN_PROGRESS'); }} />
          <Stat label="Completed" value={s.completed} sub="Awaiting collection" onClick={() => { resetTabs(); setStatus('COMPLETED'); }} />
          <Stat label="Delivered" value={s.delivered} sub="Collected by customer" onClick={() => { resetTabs(); setStatus('DELIVERED'); }} />
        </div>
      ) : <Loading error={summary.error} />}

      <div className="banner">
        <b>Creating a job never deducts inventory</b>
        Planned or reserved quantities do not reduce physical stock. Shop-owned stock is reduced only on an actual issue event, and consuming issued material
        never deducts again. Customer-provided fabric never reduces shop inventory.
      </div>

      <div className="filters">
        <input placeholder="Search customer, phone or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status: All</option><option value="OPEN">Open (not completed)</option><option value="PENDING">Pending (created or assigned)</option>
          <option value="CREATED">Created</option><option value="ASSIGNED">Assigned</option><option value="IN_PROGRESS">In progress</option>
          <option value="COMPLETED">Completed</option><option value="DELIVERED">Delivered</option>
        </select>
        <select value={due} onChange={(e) => setDue(e.target.value)}>
          <option value="">Due date: All</option><option value="today">Due today</option><option value="week">Due within 7 days</option><option value="overdue">Overdue</option>
        </select>
        {user?.role !== 'TAILOR' && (
          <select value={tailorId} onChange={(e) => setTailorId(e.target.value)}>
            <option value="">Assigned: All tailors</option>
            {tailors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
      </div>

      {s && (
        <div className="tabs">
          {tab(`All jobs · ${s.all}`, !status && !alteration && !due, resetTabs)}
          {tab(`Pending · ${s.pending}`, status === 'PENDING', () => { resetTabs(); setStatus('PENDING'); })}
          {tab(`In progress · ${s.inProgress}`, status === 'IN_PROGRESS', () => { resetTabs(); setStatus('IN_PROGRESS'); })}
          {tab(`Completed · ${s.completed}`, status === 'COMPLETED', () => { resetTabs(); setStatus('COMPLETED'); })}
          {tab(`Delivered · ${s.delivered}`, status === 'DELIVERED', () => { resetTabs(); setStatus('DELIVERED'); })}
          {tab(`Overdue · ${s.overdue}`, due === 'overdue', () => { resetTabs(); setDue('overdue'); })}
          {tab(`Alteration jobs · ${s.alterations}`, alteration === 'true', () => { resetTabs(); setAlteration('true'); })}
        </div>
      )}

      <Card title={user?.role === 'TAILOR' ? 'My tailoring jobs' : 'Tailoring jobs'} subtitle="Overdue dates are labelled. Garment type and status are independent. Click a job to open it.">
        {!jobs.data ? <Loading error={jobs.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Reference</th><th>Customer</th><th>Garment</th><th>Assigned tailor</th><th>Due date</th><th>Status</th></tr></thead>
              <tbody>
                {jobs.data.map((j) => (
                  <tr key={j.id} className="clickable" onClick={() => router.push(`/dashboard/tailoring/${j.id}`)}>
                    <td><b>{j.ref}</b></td>
                    <td>{j.customerName}</td>
                    <td>{j.garmentType}{j.isAlteration ? ' · alteration' : ''}</td>
                    <td>{j.tailor?.name ?? <span className="muted">Unassigned</span>}</td>
                    <td>{fmtDate(j.dueDate)}{!['COMPLETED', 'DELIVERED'].includes(j.status) && <span className="muted small"> · {dueLabel(j.dueDate)}</span>}</td>
                    <td><StatusBadge status={j.status} overdue={j.overdue} /></td>
                  </tr>
                ))}
                {jobs.data.length === 0 && <tr><td colSpan={6} className="empty">No jobs match</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Workflow" subtitle="A shared timeline for every tailoring and alteration job">
        <div className="flow">
          <span>Created</span><span>Assigned</span><span>In progress</span><span>Completed</span><span>Delivered</span>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Set a due date, confirm measurements, attach design references and assign a tailor. Stages move one step at a time.
          Tailors mark work in progress and completed; the front desk records delivery and settlement.
        </p>
      </Card>

      {creating && <CreateJobModal tailors={tailors} onClose={() => setCreating(false)} onDone={(id) => router.push(`/dashboard/tailoring/${id}`)} />}
    </div>
  );
}

type MaterialRow = { source: 'SHOP' | 'CUSTOMER'; itemId: string; custodyId: string; newDesc: string; newQty: string; planned: string };

function CreateJobModal({ tailors, onClose, onDone }: { tailors: any[]; onClose: () => void; onDone: (id: number) => void }) {
  const { user } = useAuth();
  const items = useApi<any[]>('/items?category=FABRIC');
  const custody = useApi<any[]>('/custody');
  const [f, setF] = useState({
    customerName: '', customerPhone: '', garmentType: 'Designer blouse', isAlteration: false,
    dueDate: isoDay(new Date(Date.now() + 5 * 864e5)), price: '', tailorId: '', designNotes: '', advanceAmount: '', advanceBillNo: '',
  });
  const [meas, setMeas] = useState<Record<string, string>>({});
  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const freeCustody = (custody.data ?? []).filter((c) => c.remaining > 0 && !c.jobId);
  const updateMat = (i: number, patch: Partial<MaterialRow>) => setMaterials(materials.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const measurements = Object.fromEntries(Object.entries(meas).filter(([, v]) => v.trim()));
    run(() => api('/jobs', {
      body: {
        customerName: f.customerName, customerPhone: f.customerPhone || undefined, garmentType: f.garmentType, isAlteration: f.isAlteration,
        dueDate: new Date(f.dueDate + 'T18:00:00').toISOString(), price: f.price ? Number(f.price) : 0,
        tailorId: f.tailorId ? Number(f.tailorId) : undefined, designNotes: f.designNotes || undefined, measurements,
        advanceAmount: f.advanceAmount ? Number(f.advanceAmount) : undefined, advanceBillNo: f.advanceBillNo || undefined,
        materials: materials.map((m) => m.source === 'SHOP'
          ? { source: 'SHOP', itemId: Number(m.itemId), planned: Number(m.planned) }
          : m.custodyId
            ? { source: 'CUSTOMER', custodyId: Number(m.custodyId), planned: Number(m.planned) }
            : { source: 'CUSTOMER', newCustodyDescription: m.newDesc, newCustodyReceived: Number(m.newQty), planned: Number(m.planned) }),
      },
    }), (job: any) => onDone(job.id));
  };

  return (
    <Modal title="Create tailoring job" onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Customer name *"><input value={f.customerName} onChange={set('customerName')} required /></Field>
          <Field label="Customer phone"><input value={f.customerPhone} onChange={set('customerPhone')} /></Field>
          <Field label="Garment type *"><input value={f.garmentType} onChange={set('garmentType')} required list="garments" /></Field>
          <datalist id="garments"><option>Designer blouse</option><option>Blouse</option><option>Cotton suit</option><option>Suit</option><option>Kurta</option><option>Saree fall & pico</option><option>Lehenga</option></datalist>
          <Field label="Job type">
            <select value={f.isAlteration ? 'alt' : 'new'} onChange={(e) => setF({ ...f, isAlteration: e.target.value === 'alt' })}>
              <option value="new">New stitching</option><option value="alt">Alteration</option>
            </select>
          </Field>
          <Field label="Due date *"><input type="date" value={f.dueDate} onChange={set('dueDate')} required /></Field>
          <Field label="Agreed price (₹)"><input type="number" min="0" value={f.price} onChange={set('price')} /></Field>
          {can(user, 'mgmt') && (
            <Field label="Assign tailor">
              <select value={f.tailorId} onChange={set('tailorId')}>
                <option value="">Assign later</option>
                {tailors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Design reference / notes" full><textarea rows={2} value={f.designNotes} onChange={set('designNotes')} placeholder="Neck style, sleeves, lining, embroidery… (attach an image after creating)" /></Field>
        </div>

        <div>
          <h3>Measurements (inches)</h3>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', marginTop: 8 }}>
            {presetFor(f.garmentType).map((k) => (
              <Field key={k} label={k}><input value={meas[k] ?? ''} onChange={(e) => setMeas({ ...meas, [k]: e.target.value })} /></Field>
            ))}
          </div>
        </div>

        <div>
          <div className="spread">
            <h3>Material plan</h3>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => setMaterials([...materials, { source: 'SHOP', itemId: '', custodyId: '', newDesc: '', newQty: '', planned: '' }])}>+ Shop fabric</button>
              <button type="button" className="btn sm" onClick={() => setMaterials([...materials, { source: 'CUSTOMER', itemId: '', custodyId: '', newDesc: '', newQty: '', planned: '' }])}>+ Customer fabric</button>
            </div>
          </div>
          <p className="muted small" style={{ margin: '4px 0 8px' }}>Planning only. Shop stock is deducted later, when inventory staff issue the material.</p>
          {materials.map((m, i) => (
            <div key={i} className="card" style={{ padding: 12, marginBottom: 8 }}>
              <div className="form-grid">
                {m.source === 'SHOP' ? (
                  <Field label="Shop fabric">
                    <select value={m.itemId} onChange={(e) => updateMat(i, { itemId: e.target.value })} required>
                      <option value="">Choose…</option>
                      {(items.data ?? []).map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name} ({qty(it.quantity)} {it.unit} available)</option>)}
                    </select>
                  </Field>
                ) : (
                  <Field label="Customer fabric">
                    <select value={m.custodyId} onChange={(e) => updateMat(i, { custodyId: e.target.value })}>
                      <option value="">New - received with this job</option>
                      {freeCustody.map((c) => <option key={c.id} value={c.id}>{ref.custody(c.id)} · {c.customerName} · {c.description} ({qty(c.remaining)} {c.unit})</option>)}
                    </select>
                  </Field>
                )}
                <Field label="Planned for this job"><input type="number" step="0.01" min="0.01" value={m.planned} onChange={(e) => updateMat(i, { planned: e.target.value })} required /></Field>
                {m.source === 'CUSTOMER' && !m.custodyId && <>
                  <Field label="Fabric description *"><input value={m.newDesc} onChange={(e) => updateMat(i, { newDesc: e.target.value })} required /></Field>
                  <Field label="Received from customer (metres) *"><input type="number" step="0.01" min="0.01" value={m.newQty} onChange={(e) => updateMat(i, { newQty: e.target.value })} required /></Field>
                </>}
              </div>
              <button type="button" className="link" style={{ marginTop: 6 }} onClick={() => setMaterials(materials.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
        </div>

        <div className="form-grid">
          <Field label="Advance received (₹) · optional"><input type="number" min="0" value={f.advanceAmount} onChange={set('advanceAmount')} /></Field>
          <Field label="Advance receipt no."><input value={f.advanceBillNo} onChange={set('advanceBillNo')} placeholder="e.g. ADV-042" /></Field>
        </div>
        <p className="muted small" style={{ margin: 0 }}>An advance is recorded as unearned until the job is settled.</p>

        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Create job</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
