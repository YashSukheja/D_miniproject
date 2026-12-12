'use client';
import { use } from 'react';
import PrintShell from '@/components/PrintShell';
import { Loading, useApi } from '@/components/ui';
import { fmtDate, fmtDateTime, inr, qty, STATUS_LABEL } from '@/lib/format';

export default function JobSlip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: job, error } = useApi<any>(`/jobs/${id}`);
  return (
    <PrintShell>
      {!job ? <Loading error={error} /> : <>
        <div className="print-head">
          <div><div className="serif" style={{ fontSize: 30 }}>nagar</div><div className="small">Sarees · Clothing · Tailoring</div></div>
          <div style={{ textAlign: 'right' }}><h2>Tailoring job slip</h2><div><b>{job.ref}</b></div><div className="small">Printed {fmtDateTime(new Date())}</div></div>
        </div>
        <table>
          <tbody>
            <tr><td>Customer</td><td><b>{job.customerName}</b>{job.customerPhone ? ` · ${job.customerPhone}` : ''}</td></tr>
            <tr><td>Garment</td><td>{job.garmentType}{job.isAlteration ? ' (alteration)' : ''}</td></tr>
            <tr><td>Booked</td><td>{fmtDate(job.createdAt)}</td></tr>
            <tr><td>Due date</td><td><b>{fmtDate(job.dueDate)}</b></td></tr>
            <tr><td>Tailor</td><td>{job.tailor?.name ?? 'To be assigned'}</td></tr>
            <tr><td>Status</td><td>{STATUS_LABEL[job.status]}</td></tr>
          </tbody>
        </table>
        <h3 style={{ margin: '18px 0 8px' }}>Measurements (inches)</h3>
        {Object.keys(job.measurements).length ? (
          <table><tbody>{Object.entries(job.measurements).map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{String(v)}</b></td></tr>)}</tbody></table>
        ) : <p>None recorded.</p>}
        {job.designNotes && <><h3 style={{ margin: '18px 0 8px' }}>Design notes</h3><p style={{ whiteSpace: 'pre-wrap' }}>{job.designNotes}</p></>}
        {job.materials.length > 0 && <>
          <h3 style={{ margin: '18px 0 8px' }}>Material</h3>
          <table>
            <thead><tr><th>Material</th><th>Source</th><th>Planned</th></tr></thead>
            <tbody>{job.materials.map((m: any) => (
              <tr key={m.id}><td>{m.item ? `${m.item.code} ${m.item.name}` : `${m.custodyRef} ${m.custody.description}`}</td><td>{m.source === 'SHOP' ? 'Shop' : 'Customer (custody)'}</td><td>{qty(m.planned)} {m.item?.unit ?? m.custody?.unit}</td></tr>
            ))}</tbody>
          </table>
        </>}

        <div className="cut" />
        <div className="spread">
          <div><div className="serif" style={{ fontSize: 22 }}>nagar</div><div className="small">Please bring this slip when you collect.</div></div>
          <div style={{ textAlign: 'right' }}>
            <div><b>{job.ref}</b> · {job.customerName}</div>
            <div>{job.garmentType} · due <b>{fmtDate(job.dueDate)}</b></div>
            {job.price !== null && <div>Price {inr(job.price)} · Advance paid {inr(job.transactions.filter((t: any) => t.type === 'ADVANCE').reduce((s: number, t: any) => s + t.amount, 0))}</div>}
          </div>
        </div>
      </>}
    </PrintShell>
  );
}
