'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { can, useAuth } from '@/lib/auth';
import { Card, Loading, PageHeader, Stat, StatusBadge, useApi } from '@/components/ui';
import { dueLabel, fmtDate, fmtDateTime, fmtShort, inr, qty, REASON_LABEL, ref, STATUS_LABEL, TXN_LABEL } from '@/lib/format';

export default function Overview() {
  const { user } = useAuth();
  const router = useRouter();
  const { data, error } = useApi<any>('/reports/overview');
  if (!data) return <Loading error={error} />;
  const s = data.stats;
  const money = can(user, 'frontDesk');
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="stack">
      <PageHeader title="Overview" subtitle={`A practical view of the store today. ${today}.`}>
        {money && <Link href="/dashboard/transactions?new=1" className="btn primary">Record transaction</Link>}
        {can(user, 'frontDesk') && <Link href="/dashboard/tailoring?new=1" className="btn">+ Create job</Link>}
      </PageHeader>

      <div className="stats">
        <Stat label="Stock quantity · shop-owned" value={`${qty(s.shopPieces)} pieces`} sub={`+ ${qty(s.fabricMetres)} metres fabric · separate units`} onClick={() => router.push('/dashboard/inventory')} />
        {money
          ? <Stat label="Sales recorded today" value={inr(s.salesToday)} sub={`${s.salesBills} retail paper bills · excludes tailoring`} />
          : <Stat label="Customer material in custody" value={`${qty(s.custodyMetres)} m`} sub="Never counted as shop stock" />}
        <Stat label="Pending tailoring jobs" value={`${s.pendingJobs} open`} sub={`${s.pendingBreakdown.pending} pending · ${s.pendingBreakdown.inProgress} in progress · ${s.pendingBreakdown.overdue} overdue`} onClick={() => router.push('/dashboard/tailoring')} />
        {money
          ? <Stat label="Expenses recorded" value={inr(s.expensesToday)} sub={`${s.expenseEntries} entries recorded today`} />
          : <Stat label="My open tasks" value={data.myTasks.length} sub="Assigned to you" onClick={() => router.push('/dashboard/team')} />}
      </div>

      {(data.overdue.length > 0 || data.lowStock.length > 0) && (
        <div className="banner">
          <b>Needs attention · {data.overdue.length} overdue job{data.overdue.length === 1 ? '' : 's'} and {data.lowStock.length} low-stock item{data.lowStock.length === 1 ? '' : 's'}</b>
          {data.overdue.map((j: any) => `${j.ref} was due ${fmtShort(j.dueDate)}. `)}
          {data.lowStock.map((i: any) => `${i.code} ${i.name} has ${qty(i.quantity)} ${i.unit} available (reorder threshold ${qty(i.reorderLevel)}). `)}
          Customer-owned fabric: {qty(s.custodyMetres)} metres held separately, excluded from all shop totals.
        </div>
      )}

      <div className="grid2">
        <Card title="Low-stock alerts" subtitle={`${data.lowStock.length} item(s) at or below the reorder threshold`}>
          {data.lowStock.length === 0 ? <p className="muted">All items are above their reorder threshold.</p> : (
            <ul className="list">
              {data.lowStock.map((i: any) => (
                <li key={i.id}>
                  <b>{i.code} · {i.name}</b>
                  <div className="muted small">Available: {qty(i.quantity)} {i.unit} · Threshold: {qty(i.reorderLevel)} {i.unit}{i.supplier ? ` · Supplier: ${i.supplier}` : ''}</div>
                </li>
              ))}
            </ul>
          )}
          <Link href="/dashboard/inventory?status=low" className="btn sm" style={{ marginTop: 10 }}>Review items</Link>
        </Card>
        <Card title="Today's desk" subtitle="Follow up in person or by phone">
          {data.desk.length === 0 ? <p className="muted">Nothing due today.</p> : (
            <ul className="list">
              {data.desk.map((d: any, i: number) => (
                <li key={i}>
                  <Link href={`/dashboard/tailoring/${d.jobId}`} className="link">{d.ref}</Link> · {d.text}{' '}
                  {d.kind === 'overdue' && <span className="badge red">overdue</span>}
                  {d.kind === 'ready' && <span className="badge green">ready</span>}
                </li>
              ))}
            </ul>
          )}
          <Link href="/dashboard/tailoring" className="link" style={{ display: 'inline-block', marginTop: 10 }}>Open tailoring ↗</Link>
        </Card>
      </div>

      <Card title="Pending & overdue tailoring" subtitle={`${s.pendingJobs} open jobs · alteration is a job type, not a workflow status`}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Reference</th><th>Customer</th><th>Garment</th><th>Assigned tailor</th><th>Due date</th><th>Status</th></tr></thead>
            <tbody>
              {data.jobs.map((j: any) => (
                <tr key={j.id} className="clickable" onClick={() => router.push(`/dashboard/tailoring/${j.id}`)}>
                  <td><b>{j.ref}</b></td><td>{j.customerName}</td>
                  <td>{j.garmentType}{j.isAlteration ? ' · alteration' : ''}</td>
                  <td>{j.tailor?.name ?? <span className="muted">Unassigned</span>}</td>
                  <td>{fmtDate(j.dueDate)} <span className="muted small">· {dueLabel(j.dueDate)}</span></td>
                  <td><StatusBadge status={j.status} overdue={j.overdue} /></td>
                </tr>
              ))}
              {data.jobs.length === 0 && <tr><td colSpan={6} className="empty">No open jobs</td></tr>}
            </tbody>
          </table>
        </div>
        <Link href="/dashboard/tailoring" className="link" style={{ display: 'inline-block', marginTop: 10 }}>View all jobs</Link>
      </Card>

      <Card title="Recent inventory movements" subtitle="Actual stock changes only. Planned tailoring material is not deducted.">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Reference / item</th><th>Reason</th><th>Quantity / unit</th><th>Employee</th></tr></thead>
            <tbody>
              {data.movements.map((m: any) => (
                <tr key={m.id}>
                  <td>{fmtDateTime(m.createdAt)}</td>
                  <td>{m.ref} / {m.item.code}</td>
                  <td>{REASON_LABEL[m.reason]}{m.reference ? ` · ${m.reference}` : ''}</td>
                  <td><span className={m.change > 0 ? 'pos' : 'neg'}>{m.change > 0 ? '+' : '−'}{qty(Math.abs(m.change))} {m.item.unit}</span> → {qty(m.balanceAfter)}</td>
                  <td>{m.user.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {money && (
        <Card title="Recent transactions" subtitle="Paper-bill records. Advances are kept apart from earned income; categories stay separate.">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Description</th><th className="num">Amount</th><th>Recorded by</th></tr></thead>
              <tbody>
                {data.transactions.map((t: any) => (
                  <tr key={t.id}>
                    <td>{fmtDate(t.date)}</td><td>{TXN_LABEL[t.type]}</td>
                    <td>{t.billNo ?? '—'}{t.jobId ? ` / ${ref.job(t.jobId)}` : ''}</td>
                    <td>{t.description}</td>
                    <td className="num"><span className={t.type === 'EXPENSE' ? 'neg' : 'pos'}>{t.type === 'EXPENSE' ? '−' : '+'}{inr(t.amount)}</span> <span className="muted small">· {t.type === 'ADVANCE' ? 'advance' : t.type === 'EXPENSE' ? 'expense' : 'income'}</span></td>
                    <td>{t.user.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Link href="/dashboard/transactions" className="link" style={{ display: 'inline-block', marginTop: 10 }}>Transactions & reports ↗</Link>
        </Card>
      )}

      <Card title="My work" subtitle="Tasks assigned to you">
        {data.myTasks.length === 0 ? <p className="muted">No open tasks.</p> : (
          <ul className="list">
            {data.myTasks.map((t: any) => (
              <li key={t.id} className="spread">
                <span><b>{t.ref}</b> · {t.title}</span>
                <span className="row"><span className="muted small">due {fmtShort(t.dueDate)} · {dueLabel(t.dueDate)}</span><span className="badge">{STATUS_LABEL[t.status]}</span></span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/dashboard/team" className="link" style={{ display: 'inline-block', marginTop: 10 }}>Team & work ↗</Link>
      </Card>
    </div>
  );
}
