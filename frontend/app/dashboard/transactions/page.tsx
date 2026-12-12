'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { can, useAuth } from '@/lib/auth';
import { Card, ErrorBox, Field, Loading, Modal, PageHeader, Stat, useAction, useApi } from '@/components/ui';
import { downloadCsv, fmtDate, inr, isoDay, qty, ROLE_LABEL, TXN_LABEL } from '@/lib/format';

export default function TransactionsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'txns' | 'stock' | 'work'>('txns');
  const [from, setFrom] = useState(isoDay());
  const [to, setTo] = useState(isoDay());
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [day, setDay] = useState(isoDay());
  const [modal, setModal] = useState<null | 'new' | 'settle'>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new')) setModal('new');
  }, []);

  const txns = useApi<any[]>(`/transactions?from=${from}&to=${to}&type=${type}&q=${encodeURIComponent(q)}`);
  const mgmt = can(user, 'mgmt');
  const daily = useApi<any>(mgmt ? `/reports/daily?date=${day}` : null);

  const totals = useMemo(() => {
    const rows = txns.data ?? [];
    const of = (t: string) => rows.filter((r) => r.type === t);
    const sum = (r: any[]) => r.reduce((s, x) => s + x.amount, 0);
    return {
      retail: of('RETAIL_SALE'), tailoring: of('TAILORING_INCOME'), advances: of('ADVANCE'), expenses: of('EXPENSE'), sum,
    };
  }, [txns.data]);

  const reload = () => { txns.reload(); daily.reload(); };
  const unappliedAdvances = totals.advances.filter((a) => !a.appliedToId);
  const bills = (rows: any[]) => rows.map((r) => r.billNo ?? r.ref).join(' + ') || 'none';

  const exportRecords = () => downloadCsv(`nagar-transactions-${from}-to-${to}.csv`, [
    ['Date', 'Type', 'Bill no.', 'Job', 'Description', 'Amount', 'Treatment', 'Payment mode', 'Recorded by'],
    ...(txns.data ?? []).map((t) => [fmtDate(t.date), TXN_LABEL[t.type], t.billNo, t.jobRef, t.description, t.type === 'EXPENSE' ? -t.amount : t.amount, t.treatment, t.paymentMode, t.user.name]),
  ]);

  return (
    <div className="stack">
      <PageHeader title="Transactions & reports" subtitle="A digital record of paper bills and store activity. Not payment processing.">
        <button className="btn primary" onClick={() => setModal('new')}>+ Record transaction</button>
        <button className="btn" onClick={() => setModal('settle')}>Settle tailoring job</button>
      </PageHeader>

      <div className="tabs">
        <button className={tab === 'txns' ? 'active' : ''} onClick={() => setTab('txns')}>Transactions</button>
        {can(user, 'stock') && <button className={tab === 'stock' ? 'active' : ''} onClick={() => setTab('stock')}>Stock report</button>}
        {mgmt && <button className={tab === 'work' ? 'active' : ''} onClick={() => setTab('work')}>Employee-work report</button>}
      </div>

      {tab === 'stock' && <StockReport />}
      {tab === 'work' && <WorkReport />}

      {tab === 'txns' && <>
        <div className="filters">
          <label className="row small" style={{ gap: 4 }}>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="row small" style={{ gap: 4 }}>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Type: All</option>
            {Object.entries(TXN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input placeholder="Search bill or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        <div className="stats">
          <Stat label="Retail sales · earned" value={inr(totals.sum(totals.retail))} sub={`${bills(totals.retail)} · ${totals.retail.length} paper bill(s)`} />
          <Stat label="Tailoring · earned" value={inr(totals.sum(totals.tailoring))} sub={`${bills(totals.tailoring)} · settled`} />
          <Stat label="New customer advances" value={inr(totals.sum(totals.advances))} sub={`${bills(totals.advances)} · unearned until settled`} />
          <Stat label="Business expenses" value={inr(totals.sum(totals.expenses))} sub={bills(totals.expenses)} />
        </div>

        {unappliedAdvances.length > 0 && (
          <div className="banner">
            <b>Advances are not earned income</b>
            {unappliedAdvances.map((a) => `${a.billNo ?? a.ref} is an outstanding advance on ${a.jobRef}. `)}
            Keep it separate from earned income. At settlement, the advance is linked and applied once; only the remaining receipt is collected, never the advance again.
          </div>
        )}

        <Card title="Transaction records" subtitle="+ indicates income or advance; − indicates expense. Labels explain the treatment.">
          {!txns.data ? <Loading error={txns.error} /> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Description</th><th className="num">Amount</th><th>Treatment</th><th>Recorded by</th><th></th></tr></thead>
                <tbody>
                  {txns.data.map((t) => (
                    <tr key={t.id}>
                      <td>{fmtDate(t.date)}</td>
                      <td>{TXN_LABEL[t.type]}</td>
                      <td>{t.billNo ?? t.ref}{t.jobId && <> / <Link className="link" href={`/dashboard/tailoring/${t.jobId}`}>{t.jobRef}</Link></>}</td>
                      <td>{t.description}{t.quantity ? <span className="muted small"> · {qty(t.quantity)} from stock</span> : ''}</td>
                      <td className="num"><span className={t.type === 'EXPENSE' ? 'neg' : 'pos'}>{t.type === 'EXPENSE' ? '−' : '+'}{inr(t.amount)}</span></td>
                      <td className="small">{t.treatment}{t.advanceApplied ? ` · ${inr(t.advanceApplied)} advance applied` : ''}</td>
                      <td>{t.user.name}</td>
                      <td><Link className="link small" href={`/print/bill/${t.id}`} target="_blank">Print</Link></td>
                    </tr>
                  ))}
                  {txns.data.length === 0 && <tr><td colSpan={8} className="empty">No records in this range</td></tr>}
                </tbody>
              </table>
            </div>
          )}
          <button className="btn" style={{ marginTop: 12 }} onClick={exportRecords}>Export records</button>
        </Card>

        {mgmt && (
          <Card title="Daily summary" subtitle="Separate categories, no profit or net-earnings calculation" action={<input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 'auto' }} />}>
            {!daily.data ? <Loading error={daily.error} /> : <>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Category</th><th className="num">Entries</th><th className="num">Amount</th><th>Treatment</th></tr></thead>
                  <tbody>
                    {daily.data.rows.map((r: any) => (
                      <tr key={r.category} className={r.total ? 'total' : ''}>
                        <td>{r.category}</td><td className="num">{r.entries}</td><td className="num">{inr(r.amount)}</td><td className="small">{r.treatment}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted small" style={{ marginBottom: 0 }}>
                Reference check: {daily.data.transactions.filter((t: any) => t.type !== 'ADVANCE').map((t: any) => `${t.billNo ?? t.ref} ${inr(t.amount)}`).join(' · ') || 'no bills'}.
                Cash and UPI actually received this day (incl. new advances, excl. advances applied): {inr(daily.data.cashReceived)}.
              </p>
            </>}
          </Card>
        )}
      </>}

      {modal === 'new' && <NewTxnModal onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'settle' && <SettleAnyModal onClose={() => setModal(null)} onDone={reload} />}
    </div>
  );
}

function NewTxnModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const items = useApi<any[]>('/items?category=READYMADE');
  const jobs = useApi<any[]>('/jobs?status=OPEN');
  const [f, setF] = useState({ type: 'RETAIL_SALE', billNo: '', description: '', amount: '', paymentMode: 'CASH', date: isoDay(), jobId: '', itemId: '', quantity: '1' });
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const item = items.data?.find((i) => String(i.id) === f.itemId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date();
    const date = f.date === isoDay() ? now.toISOString() : new Date(f.date + 'T12:00:00').toISOString();
    run(() => api('/transactions', {
      body: {
        type: f.type, billNo: f.billNo || undefined, description: f.description, amount: Number(f.amount), paymentMode: f.paymentMode, date,
        jobId: f.type === 'ADVANCE' && f.jobId ? Number(f.jobId) : undefined,
        itemId: f.type === 'RETAIL_SALE' && f.itemId ? Number(f.itemId) : undefined,
        quantity: f.type === 'RETAIL_SALE' && f.itemId ? Number(f.quantity) : undefined,
      },
    }), () => { onDone(); onClose(); });
  };

  return (
    <Modal title="Record transaction (paper bill)" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Type">
            <select value={f.type} onChange={set('type')}>
              <option value="RETAIL_SALE">Retail sale</option>
              <option value="ADVANCE">Customer advance (tailoring job)</option>
              <option value="EXPENSE">Business expense</option>
              <option value="TAILORING_INCOME">Tailoring income (walk-in, no job)</option>
            </select>
          </Field>
          <Field label="Paper bill / voucher no."><input value={f.billNo} onChange={set('billNo')} placeholder={f.type === 'EXPENSE' ? 'EXP-083' : f.type === 'ADVANCE' ? 'ADV-042' : 'B-223'} /></Field>
          {f.type === 'RETAIL_SALE' && <>
            <Field label="Stock item sold (reduces stock)">
              <select value={f.itemId} onChange={(e) => {
                const it = items.data?.find((i) => String(i.id) === e.target.value);
                setF({ ...f, itemId: e.target.value, description: it ? `${it.name} - paper bill` : f.description, amount: it?.price ? String(it.price * Number(f.quantity || 1)) : f.amount });
              }}>
                <option value="">Not linked to stock</option>
                {(items.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({qty(i.quantity)} left)</option>)}
              </select>
            </Field>
            {f.itemId && <Field label={`Quantity (${item?.unit ?? 'pieces'})`}><input type="number" min="1" step="1" value={f.quantity} onChange={set('quantity')} required /></Field>}
          </>}
          {f.type === 'ADVANCE' && (
            <Field label="Tailoring job *">
              <select value={f.jobId} onChange={(e) => {
                const j = jobs.data?.find((x) => String(x.id) === e.target.value);
                setF({ ...f, jobId: e.target.value, description: j ? `${j.garmentType} - advance (unearned)` : f.description });
              }} required>
                <option value="">Choose…</option>
                {(jobs.data ?? []).map((j) => <option key={j.id} value={j.id}>{j.ref} · {j.customerName} · {j.garmentType}</option>)}
              </select>
            </Field>
          )}
          <Field label="Description *" full><input value={f.description} onChange={set('description')} required /></Field>
          <Field label="Amount (₹) *"><input type="number" min="1" value={f.amount} onChange={set('amount')} required /></Field>
          <Field label="Payment mode"><select value={f.paymentMode} onChange={set('paymentMode')}><option>CASH</option><option>UPI</option><option>CARD</option></select></Field>
          <Field label="Bill date"><input type="date" value={f.date} onChange={set('date')} max={isoDay()} /></Field>
        </div>
        {f.type === 'ADVANCE' && <p className="muted small" style={{ margin: 0 }}>Advances stay unearned until the job is settled.</p>}
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function SettleAnyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const jobs = useApi<any[]>('/jobs');
  const [jobId, setJobId] = useState('');
  const detail = useApi<any>(jobId ? `/jobs/${jobId}` : null);
  const [total, setTotal] = useState('');
  const [billNo, setBillNo] = useState('');
  const [mode, setMode] = useState('CASH');
  const { busy, error, run } = useAction();
  const adv = detail.data?.payment.unappliedAdvance ?? 0;
  const open = (jobs.data ?? []).filter((j) => j.status !== 'CREATED');
  return (
    <Modal title="Settle tailoring job" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api('/transactions/settle', { body: { jobId: Number(jobId), totalAmount: Number(total), billNo: billNo || undefined, paymentMode: mode } }), () => { onDone(); onClose(); });
      }}>
        <Field label="Job">
          <select value={jobId} onChange={(e) => { setJobId(e.target.value); const j = open.find((x) => String(x.id) === e.target.value); setTotal(j ? String(j.price) : ''); }} required>
            <option value="">Choose…</option>
            {open.map((j) => <option key={j.id} value={j.id}>{j.ref} · {j.customerName} · {j.garmentType} · {j.status.toLowerCase().replace('_', ' ')}</option>)}
          </select>
        </Field>
        {detail.data?.payment.settled && <div className="error">This job is already settled.</div>}
        <div className="form-grid">
          <Field label="Total earned (₹)"><input type="number" min="0" value={total} onChange={(e) => setTotal(e.target.value)} required /></Field>
          <Field label="Paper bill no."><input value={billNo} onChange={(e) => setBillNo(e.target.value)} /></Field>
          <Field label="Payment mode"><select value={mode} onChange={(e) => setMode(e.target.value)}><option>CASH</option><option>UPI</option><option>CARD</option></select></Field>
        </div>
        {jobId && <div className="banner">Advance applied once: <b>{inr(adv)}</b> · Collect now: <b>{inr(Math.max(0, Number(total || 0) - adv))}</b></div>}
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy || detail.data?.payment.settled}>Settle</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function StockReport() {
  const { data, error } = useApi<any>('/reports/stock');
  if (!data) return <Loading error={error} />;
  return (
    <Card title="Stock report" subtitle={`${qty(data.readymadePieces)} ready-made pieces + ${qty(data.fabricMetres)} metres shop fabric. Customer custody: ${qty(data.custodyMetres)} metres, excluded. ${data.lowStockCount} low-stock item(s).`}
      action={<button className="btn sm" onClick={() => downloadCsv(`nagar-stock-report-${isoDay()}.csv`, [['Code', 'Name', 'Category', 'Available', 'Unit', 'Reorder level', 'Status'], ...data.items.map((i: any) => [i.code, i.name, i.category, i.quantity, i.unit, i.reorderLevel, i.low ? 'Low' : 'OK'])])}>Export CSV</button>}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Item</th><th>Category</th><th className="num">Available</th><th>Unit</th><th className="num">Reorder level</th><th>Status</th></tr></thead>
          <tbody>
            {data.items.map((i: any) => (
              <tr key={i.id}><td><b>{i.code}</b> · {i.name}</td><td>{i.category === 'FABRIC' ? 'Fabric' : 'Ready-made'}</td><td className="num">{qty(i.quantity)}</td><td>{i.unit}</td><td className="num">{qty(i.reorderLevel)}</td>
                <td>{i.low ? <span className="badge red">Low</span> : <span className="badge green">OK</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ marginTop: 18 }}>Customer custody (not shop stock)</h3>
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table>
          <thead><tr><th>Lot</th><th>Customer</th><th>Description</th><th className="num">Remaining</th></tr></thead>
          <tbody>{data.custody.map((c: any) => <tr key={c.id}><td>{c.ref}</td><td>{c.customerName}</td><td>{c.description}</td><td className="num">{qty(c.remaining)} {c.unit}</td></tr>)}</tbody>
        </table>
      </div>
    </Card>
  );
}

function WorkReport() {
  const { data, error } = useApi<any[]>('/reports/employee-work');
  if (!data) return <Loading error={error} />;
  return (
    <Card title="Employee-work report" subtitle={`${data.length} active people · open tailoring jobs, tasks and activity over the last 30 days`}
      action={<button className="btn sm" onClick={() => downloadCsv(`nagar-employee-work-${isoDay()}.csv`, [['Employee', 'Role', 'Open jobs', 'Ready jobs', 'Overdue jobs', 'Open tasks', 'Done tasks', 'Stock movements (30d)', 'Bills recorded (30d)'], ...data.map((u) => [u.name, ROLE_LABEL[u.role], u.openJobs, u.readyJobs, u.overdueJobs, u.openTasks, u.doneTasks, u.movements30d, u.bills30d])])}>Export CSV</button>}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Role</th><th className="num">Open jobs</th><th className="num">Ready</th><th className="num">Overdue</th><th className="num">Open tasks</th><th className="num">Done tasks</th><th className="num">Stock moves (30d)</th><th className="num">Bills (30d)</th></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id}><td><b>{u.name}</b></td><td>{ROLE_LABEL[u.role]}</td><td className="num">{u.openJobs}</td><td className="num">{u.readyJobs}</td>
                <td className="num">{u.overdueJobs ? <span className="badge red">{u.overdueJobs}</span> : 0}</td><td className="num">{u.openTasks}</td><td className="num">{u.doneTasks}</td><td className="num">{u.movements30d}</td><td className="num">{u.bills30d}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>Salary and payroll are out of scope for version 1.</p>
    </Card>
  );
}
