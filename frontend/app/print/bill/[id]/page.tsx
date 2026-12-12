'use client';
import { use } from 'react';
import PrintShell from '@/components/PrintShell';
import { Loading, useApi } from '@/components/ui';
import { fmtDateTime, inr, qty, TXN_LABEL } from '@/lib/format';

export default function BillPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: t, error } = useApi<any>(`/transactions/${id}`);
  const title = t?.type === 'EXPENSE' ? 'Expense voucher' : t?.type === 'ADVANCE' ? 'Advance receipt' : 'Bill';
  return (
    <PrintShell>
      {!t ? <Loading error={error} /> : <>
        <div className="print-head">
          <div><div className="serif" style={{ fontSize: 30 }}>nagar</div><div className="small">Sarees · Clothing · Tailoring</div></div>
          <div style={{ textAlign: 'right' }}><h2>{title}</h2><div><b>{t.billNo ?? t.ref}</b></div><div className="small">{fmtDateTime(t.date)}</div></div>
        </div>
        <table>
          <tbody>
            <tr><td>Type</td><td>{TXN_LABEL[t.type]}</td></tr>
            {t.job && <tr><td>Tailoring job</td><td>{t.jobRef} · {t.job.customerName} · {t.job.garmentType}</td></tr>}
            <tr><td>Description</td><td>{t.description}{t.quantity ? ` (${qty(t.quantity)} pcs)` : ''}</td></tr>
            <tr><td>Payment mode</td><td>{t.paymentMode}</td></tr>
            {t.advanceApplied > 0 && <tr><td>Advance applied</td><td>− {inr(t.advanceApplied)} ({t.advances.map((a: any) => a.billNo ?? `#${a.id}`).join(', ')})</td></tr>}
            {t.advanceApplied > 0 && <tr><td>Received now</td><td>{inr(t.amount - t.advanceApplied)}</td></tr>}
            <tr><td><b>{t.type === 'TAILORING_INCOME' && t.advanceApplied ? 'Total' : 'Amount'}</b></td><td><b style={{ fontSize: 20 }}>{inr(t.amount)}</b></td></tr>
            <tr><td>Recorded by</td><td>{t.user.name}</td></tr>
          </tbody>
        </table>
        {t.type === 'ADVANCE' && <p className="small">This advance will be adjusted against the final bill when the garment is collected.</p>}
        <p className="small" style={{ marginTop: 30 }}>Digital copy of the paper bill. Thank you for visiting Nagar.</p>
      </>}
    </PrintShell>
  );
}
