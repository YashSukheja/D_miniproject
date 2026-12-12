'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { api, API_ORIGIN } from '@/lib/api';
import { can, useAuth } from '@/lib/auth';
import { Card, ErrorBox, Field, Loading, Modal, QtyModal, StatusBadge, useAction, useApi } from '@/components/ui';
import { dueLabel, fmtDate, fmtDateTime, inr, isoDay, qty, ref, STATUS_LABEL, TXN_LABEL } from '@/lib/format';

const FLOW = ['CREATED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'DELIVERED'];
const NEXT_LABEL: Record<string, string> = { ASSIGNED: 'Mark assigned', IN_PROGRESS: 'Start work (in progress)', COMPLETED: 'Mark completed', DELIVERED: 'Mark delivered' };

export default function JobDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const { data: job, error, setData, reload } = useApi<any>(`/jobs/${id}`);
  const [modal, setModal] = useState<null | 'assign' | 'edit' | 'material' | 'settle' | 'advance' | 'note' | 'back'>(null);
  const [qtyAction, setQtyAction] = useState<null | { kind: 'issue' | 'consume' | 'return' | 'planned'; m: any }>(null);
  const { error: actionError, run } = useAction();

  if (!job) return <Loading error={error} />;

  const idx = FLOW.indexOf(job.status);
  const next = FLOW[idx + 1];
  // Mirrors the backend rules in JobsService.setStatus.
  const ownTailor = user?.role === 'TAILOR' && job.tailorId === user.id;
  const canAdvance =
    !!next &&
    (next === 'ASSIGNED' ? can(user, 'frontDesk') && !!job.tailor
      : next === 'DELIVERED' ? can(user, 'frontDesk')
      : can(user, 'frontDesk') || ownTailor);
  const setStatus = (status: string, note?: string) => run(() => api(`/jobs/${id}/status`, { body: { status, note } }), setData);
  const unit = (m: any) => (m.item ? m.item.unit : m.custody?.unit ?? 'metres');

  return (
    <div className="stack">
      <div className="page-head">
        <Link href="/dashboard/tailoring" className="link">← All jobs</Link>
        <div className="spread" style={{ marginTop: 8 }}>
          <div>
            <h1>{job.ref} · {job.customerName}</h1>
            <p style={{ margin: '4px 0' }} className="muted">
              {job.garmentType}{job.isAlteration ? ' · alteration' : ''} · Due {fmtDate(job.dueDate)}
              {!['COMPLETED', 'DELIVERED'].includes(job.status) && ` (${dueLabel(job.dueDate)})`} · Tailor: {job.tailor?.name ?? 'unassigned'}
            </p>
          </div>
          <StatusBadge status={job.status} overdue={job.overdue} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {canAdvance && <button className="btn primary" onClick={() => setStatus(next)}>{NEXT_LABEL[next]}</button>}
          {can(user, 'mgmt') && !['COMPLETED', 'DELIVERED'].includes(job.status) && <button className="btn" onClick={() => setModal('assign')}>{job.tailor ? 'Reassign tailor' : 'Assign tailor'}</button>}
          {can(user, 'jobEdit') && <button className="btn" onClick={() => setModal('edit')}>{user?.role === 'TAILOR' ? 'Update measurements' : 'Edit details'}</button>}
          <button className="btn" onClick={() => setModal('note')}>Add note</button>
          <Link className="btn" href={`/print/job/${job.id}`} target="_blank">🖨 Print job slip</Link>
          {can(user, 'mgmt') && idx > 0 && <button className="btn ghost" onClick={() => setModal('back')}>Move back a stage</button>}
        </div>
        <div style={{ marginTop: 10 }}><ErrorBox error={actionError} /></div>
      </div>

      <Card title="Workflow">
        <div className="flow">
          {FLOW.map((s, i) => <span key={s} className={i < idx ? 'done' : i === idx ? 'current' : ''}>{STATUS_LABEL[s]}</span>)}
        </div>
      </Card>

      <div className="grid2">
        <Card title="Customer & measurements">
          <p style={{ marginTop: 0 }}>{job.customerName}{job.customerPhone ? ` · ${job.customerPhone}` : ''}</p>
          {Object.keys(job.measurements).length === 0 ? <p className="muted">No measurements recorded{job.isAlteration ? ' (alteration on customer garment)' : ''}.</p> : (
            <table>
              <tbody>
                {Object.entries(job.measurements).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num"><b>{String(v)}</b> in</td></tr>)}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Design reference">
          <p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{job.designNotes || <span className="muted">No design notes.</span>}</p>
          {job.designImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${API_ORIGIN}${job.designImageUrl}`} alt="Design reference" style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 8, border: '1px solid var(--line)' }} />
          )}
          {can(user, 'jobEdit') && (
            <label className="btn sm" style={{ marginTop: 10 }}>
              {job.designImageUrl ? 'Replace image' : 'Attach design image'}
              <input type="file" accept="image/*" hidden onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const form = new FormData();
                form.append('image', file);
                run(() => api(`/jobs/${id}/image`, { form }), setData);
              }} />
            </label>
          )}
        </Card>
      </div>

      <Card
        title="Material"
        subtitle="Planned → issued (shop stock deducted once) → consumed (no further deduction). Customer fabric never touches shop stock."
        action={can(user, 'planMaterial') && job.status !== 'DELIVERED' && <button className="btn sm" onClick={() => setModal('material')}>+ Plan material</button>}
      >
        {job.materials.length === 0 ? <p className="muted">No material planned for this job.</p> : (
          <div className="grid2">
            {job.materials.map((m: any) => (
              <div key={m.id} className="card" style={{ padding: 14 }}>
                {m.source === 'SHOP' ? <>
                  <h3>{m.item.code} · {m.item.name}</h3>
                  <p className="muted small" style={{ margin: '2px 0 8px' }}>Shop-provided material · shop stock now {qty(m.item.quantity)} {m.item.unit}</p>
                  <p style={{ margin: '4px 0' }}>Planned: {qty(m.planned)} · Issued: {qty(m.issued)} · Consumed: {qty(m.consumed)} · Returned: {qty(m.returned)} {m.item.unit}</p>
                  <p className="muted small" style={{ margin: '4px 0' }}>Issued and unused (on job): {qty(m.issued - m.consumed - m.returned)} {m.item.unit}</p>
                  <div className="row" style={{ marginTop: 8 }}>
                    {can(user, 'stock') && m.planned - (m.issued - m.returned) > 0 && <button className="btn sm primary" onClick={() => setQtyAction({ kind: 'issue', m })}>Issue from stock</button>}
                    {can(user, 'consume') && m.issued - m.consumed - m.returned > 0 && <button className="btn sm" onClick={() => setQtyAction({ kind: 'consume', m })}>Record consumption</button>}
                    {can(user, 'stock') && m.issued - m.consumed - m.returned > 0 && <button className="btn sm" onClick={() => setQtyAction({ kind: 'return', m })}>Return unused</button>}
                    {can(user, 'planMaterial') && <button className="btn sm ghost" onClick={() => setQtyAction({ kind: 'planned', m })}>Change plan</button>}
                  </div>
                </> : <>
                  <h3>{m.custodyRef} · {m.custody.description}</h3>
                  <p className="muted small" style={{ margin: '2px 0 8px' }}>Customer-provided material · held in custody</p>
                  <p style={{ margin: '4px 0' }}>Received: {qty(m.custody.received)} · Used: {qty(m.custody.used)} · Remaining: {qty(m.custodyRemaining)} {m.custody.unit}</p>
                  <p style={{ margin: '4px 0' }}>Planned for job: {qty(m.planned)} {m.custody.unit} · No shop reservation</p>
                  <p className="muted small" style={{ margin: '4px 0' }}>Shop-stock deduction: never. Not available for any other customer job.</p>
                  <div className="row" style={{ marginTop: 8 }}>
                    {can(user, 'consume') && m.custodyRemaining > 0 && <button className="btn sm" onClick={() => setQtyAction({ kind: 'consume', m })}>Record use</button>}
                    <Link href="/dashboard/inventory" className="btn sm ghost">View custody</Link>
                  </div>
                </>}
              </div>
            ))}
          </div>
        )}
        {job.movements.length > 0 && (
          <p className="muted small" style={{ marginBottom: 0 }}>
            Stock movements for this job: {job.movements.map((mv: any) => `${ref.movement(mv.id)} ${mv.change > 0 ? '+' : '−'}${qty(Math.abs(mv.change))} ${mv.item.unit} ${mv.item.code} (${mv.user.name}, ${fmtDateTime(mv.createdAt)})`).join(' · ')}
          </p>
        )}
      </Card>

      <div className="grid2">
        {can(user, 'frontDesk') && (
          <Card title="Payment" subtitle="Advances stay unearned until settlement">
            <p style={{ marginTop: 0 }}>Agreed price: <b>{inr(job.price)}</b></p>
            <ul className="list">
              {job.transactions.map((t: any) => (
                <li key={t.id} className="spread">
                  <span>{TXN_LABEL[t.type]} · {t.billNo ?? '—'} · {fmtDate(t.date)}{t.type === 'ADVANCE' && <span className={`badge ${t.appliedToId ? 'green' : 'gold'}`} style={{ marginLeft: 6 }}>{t.appliedToId ? 'applied' : 'unearned'}</span>}</span>
                  <span className="row"><b>{inr(t.amount)}</b><Link className="link small" href={`/print/bill/${t.id}`} target="_blank">print</Link></span>
                </li>
              ))}
              {job.transactions.length === 0 && <li className="muted">No payments recorded yet.</li>}
            </ul>
            {!job.payment.settled ? (
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary" onClick={() => setModal('settle')}>Settle job</button>
                <button className="btn" onClick={() => setModal('advance')}>Record advance</button>
              </div>
            ) : <p className="pos" style={{ marginBottom: 0 }}>Settled · {inr(job.payment.earned)} earned</p>}
          </Card>
        )}
        <Card title="Timeline" subtitle="Every change on this job">
          <ul className="timeline">
            {job.events.map((e: any) => (
              <li key={e.id}>
                <div>{e.note}</div>
                <div className="muted small">{fmtDateTime(e.createdAt)} · {e.user.name}</div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {modal === 'assign' && <AssignModal job={job} onClose={() => setModal(null)} onDone={setData} />}
      {modal === 'edit' && <EditJobModal job={job} tailorOnly={user?.role === 'TAILOR'} onClose={() => setModal(null)} onDone={setData} />}
      {modal === 'material' && <PlanMaterialModal job={job} onClose={() => setModal(null)} onDone={setData} />}
      {modal === 'settle' && <SettleModal job={job} onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'advance' && <AdvanceModal job={job} onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'note' && <NoteModal jobId={job.id} onClose={() => setModal(null)} onDone={setData} />}
      {modal === 'back' && (
        <Modal title="Move back a stage" onClose={() => setModal(null)}>
          <p>Move {job.ref} from <b>{STATUS_LABEL[job.status]}</b> back to <b>{STATUS_LABEL[FLOW[idx - 1]]}</b>? Use this for rework or a mistaken update.</p>
          <div className="row">
            <button className="btn primary" onClick={() => { setStatus(FLOW[idx - 1], 'moved back'); setModal(null); }}>Move back</button>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
          </div>
        </Modal>
      )}
      {qtyAction && (() => {
        const m = qtyAction.m;
        const u = unit(m);
        const cfg = {
          issue: { title: `Issue ${m.item?.code} to ${job.ref}`, hint: `This deducts shop stock now (available ${qty(m.item?.quantity ?? 0)} ${u}). It happens only once per quantity.`, max: m.planned - (m.issued - m.returned), path: 'issue' },
          consume: m.source === 'SHOP'
            ? { title: `Record consumption · ${m.item.code}`, hint: 'Uses material already issued to this job. It does not reduce stock again.', max: m.issued - m.consumed - m.returned, path: 'consume' }
            : { title: `Record use · ${m.custodyRef}`, hint: 'Uses the customer’s own fabric. Shop stock is never affected.', max: m.custodyRemaining, path: 'consume' },
          return: { title: `Return unused ${m.item?.code} to stock`, hint: 'Adds the unused issued quantity back to shop stock with a movement record.', max: m.issued - m.consumed - m.returned, path: 'return' },
          planned: { title: 'Change planned quantity', hint: 'Planning never changes stock.', max: undefined, path: '' },
        }[qtyAction.kind];
        return (
          <QtyModal
            title={cfg.title} hint={cfg.hint} unit={u} max={cfg.max !== undefined ? Math.round(cfg.max * 100) / 100 : undefined}
            onSubmit={(quantity) => (qtyAction.kind === 'planned'
              ? api(`/jobs/${id}/materials/${m.id}`, { method: 'PATCH', body: { planned: quantity } })
              : api(`/jobs/${id}/materials/${m.id}/${cfg.path}`, { body: { quantity } })).then(setData)}
            onClose={() => setQtyAction(null)}
          />
        );
      })()}
    </div>
  );
}

function AssignModal({ job, onClose, onDone }: { job: any; onClose: () => void; onDone: (j: any) => void }) {
  const team = useApi<any[]>('/users');
  const [tailorId, setTailorId] = useState(job.tailorId ? String(job.tailorId) : '');
  const { busy, error, run } = useAction();
  const tailors = (team.data ?? []).filter((u) => u.role === 'TAILOR' && u.active);
  return (
    <Modal title={`Assign ${job.ref}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => api(`/jobs/${job.id}/assign`, { body: { tailorId: Number(tailorId) } }), (j) => { onDone(j); onClose(); }); }}>
        <Field label="Tailor">
          <select value={tailorId} onChange={(e) => setTailorId(e.target.value)} required>
            <option value="">Choose…</option>
            {tailors.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.openJobs} open job(s)</option>)}
          </select>
        </Field>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Assign</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function EditJobModal({ job, tailorOnly, onClose, onDone }: { job: any; tailorOnly: boolean; onClose: () => void; onDone: (j: any) => void }) {
  const [f, setF] = useState({
    customerName: job.customerName, customerPhone: job.customerPhone ?? '', garmentType: job.garmentType,
    dueDate: isoDay(new Date(job.dueDate)), price: String(job.price), designNotes: job.designNotes ?? '',
  });
  const [meas, setMeas] = useState<[string, string][]>(Object.entries(job.measurements).map(([k, v]) => [k, String(v)]));
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const measurements = Object.fromEntries(meas.filter(([k, v]) => k.trim() && v.trim()));
    const body = tailorOnly
      ? { measurements, designNotes: f.designNotes }
      : { ...f, customerPhone: f.customerPhone || undefined, price: Number(f.price || 0), dueDate: new Date(f.dueDate + 'T18:00:00').toISOString(), measurements };
    run(() => api(`/jobs/${job.id}`, { method: 'PATCH', body }), (j) => { onDone(j); onClose(); });
  };
  return (
    <Modal title={`Edit ${job.ref}`} onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        {!tailorOnly && (
          <div className="form-grid">
            <Field label="Customer name"><input value={f.customerName} onChange={set('customerName')} required /></Field>
            <Field label="Phone"><input value={f.customerPhone} onChange={set('customerPhone')} /></Field>
            <Field label="Garment type"><input value={f.garmentType} onChange={set('garmentType')} required /></Field>
            <Field label="Due date"><input type="date" value={f.dueDate} onChange={set('dueDate')} required /></Field>
            <Field label="Agreed price (₹)"><input type="number" min="0" value={f.price} onChange={set('price')} /></Field>
          </div>
        )}
        <Field label="Design notes"><textarea rows={3} value={f.designNotes} onChange={set('designNotes')} /></Field>
        <div>
          <div className="spread"><h3>Measurements (inches)</h3><button type="button" className="btn sm" onClick={() => setMeas([...meas, ['', '']])}>+ Add</button></div>
          {meas.map(([k, v], i) => (
            <div key={i} className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
              <input placeholder="Name" value={k} onChange={(e) => setMeas(meas.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
              <input placeholder="Value" value={v} onChange={(e) => setMeas(meas.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
              <button type="button" className="btn ghost sm" onClick={() => setMeas(meas.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function PlanMaterialModal({ job, onClose, onDone }: { job: any; onClose: () => void; onDone: (j: any) => void }) {
  const items = useApi<any[]>('/items?category=FABRIC');
  const custody = useApi<any[]>('/custody');
  const [source, setSource] = useState<'SHOP' | 'CUSTOMER'>('SHOP');
  const [itemId, setItemId] = useState('');
  const [custodyId, setCustodyId] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newQty, setNewQty] = useState('');
  const [planned, setPlanned] = useState('');
  const { busy, error, run } = useAction();
  const lots = (custody.data ?? []).filter((c) => c.remaining > 0 && (!c.jobId || c.jobId === job.id));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = source === 'SHOP'
      ? { source, itemId: Number(itemId), planned: Number(planned) }
      : custodyId ? { source, custodyId: Number(custodyId), planned: Number(planned) }
      : { source, newCustodyDescription: newDesc, newCustodyReceived: Number(newQty), planned: Number(planned) };
    run(() => api(`/jobs/${job.id}/materials`, { body }), (j) => { onDone(j); onClose(); });
  };
  return (
    <Modal title={`Plan material · ${job.ref}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="tabs">
          <button type="button" className={source === 'SHOP' ? 'active' : ''} onClick={() => setSource('SHOP')}>Shop-provided</button>
          <button type="button" className={source === 'CUSTOMER' ? 'active' : ''} onClick={() => setSource('CUSTOMER')}>Customer-provided</button>
        </div>
        {source === 'SHOP' ? (
          <Field label="Shop fabric">
            <select value={itemId} onChange={(e) => setItemId(e.target.value)} required>
              <option value="">Choose…</option>
              {(items.data ?? []).map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name} ({qty(it.quantity)} {it.unit})</option>)}
            </select>
          </Field>
        ) : <>
          <Field label="Customer fabric">
            <select value={custodyId} onChange={(e) => setCustodyId(e.target.value)}>
              <option value="">New - received now</option>
              {lots.map((c) => <option key={c.id} value={c.id}>{ref.custody(c.id)} · {c.customerName} · {c.description} ({qty(c.remaining)} {c.unit})</option>)}
            </select>
          </Field>
          {!custodyId && <div className="form-grid">
            <Field label="Description"><input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} required /></Field>
            <Field label="Received (metres)"><input type="number" step="0.01" min="0.01" value={newQty} onChange={(e) => setNewQty(e.target.value)} required /></Field>
          </div>}
        </>}
        <Field label="Planned quantity"><input type="number" step="0.01" min="0.01" value={planned} onChange={(e) => setPlanned(e.target.value)} required /></Field>
        <p className="muted small" style={{ margin: 0 }}>Planning does not change stock.</p>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Add to plan</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function SettleModal({ job, onClose, onDone }: { job: any; onClose: () => void; onDone: () => void }) {
  const [total, setTotal] = useState(String(job.price || ''));
  const [billNo, setBillNo] = useState('');
  const [mode, setMode] = useState('CASH');
  const { busy, error, run } = useAction();
  const adv = job.payment.unappliedAdvance;
  return (
    <Modal title={`Settle ${job.ref}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api('/transactions/settle', { body: { jobId: job.id, totalAmount: Number(total), billNo: billNo || undefined, paymentMode: mode } }), () => { onDone(); onClose(); });
      }}>
        <div className="form-grid">
          <Field label="Total earned for this job (₹)"><input type="number" min="0" value={total} onChange={(e) => setTotal(e.target.value)} required /></Field>
          <Field label="Paper bill no."><input value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="e.g. B-223" /></Field>
          <Field label="Payment mode"><select value={mode} onChange={(e) => setMode(e.target.value)}><option>CASH</option><option>UPI</option><option>CARD</option></select></Field>
        </div>
        <div className="banner">
          Advance to apply (once): <b>{inr(adv)}</b><br />
          Collect now: <b>{inr(Math.max(0, Number(total || 0) - adv))}</b>
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Settle</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function AdvanceModal({ job, onClose, onDone }: { job: any; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [billNo, setBillNo] = useState('');
  const [mode, setMode] = useState('CASH');
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Record advance · ${job.ref}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api('/transactions', { body: { type: 'ADVANCE', jobId: job.id, amount: Number(amount), billNo: billNo || undefined, paymentMode: mode, description: `${job.garmentType} - advance (unearned)` } }), () => { onDone(); onClose(); });
      }}>
        <div className="form-grid">
          <Field label="Amount (₹)"><input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="Receipt no."><input value={billNo} onChange={(e) => setBillNo(e.target.value)} /></Field>
          <Field label="Payment mode"><select value={mode} onChange={(e) => setMode(e.target.value)}><option>CASH</option><option>UPI</option><option>CARD</option></select></Field>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Recorded as unearned. It becomes income only when the job is settled.</p>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function NoteModal({ jobId, onClose, onDone }: { jobId: number; onClose: () => void; onDone: (j: any) => void }) {
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal title="Add note" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => api(`/jobs/${jobId}/notes`, { body: { note } }), (j) => { onDone(j); onClose(); }); }}>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required placeholder="e.g. Fitting done, sleeves to be shortened by 0.5 in" autoFocus />
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Add</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
