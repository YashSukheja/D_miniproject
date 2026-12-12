'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Card, Loading, PageHeader, StatusBadge, useApi } from '@/components/ui';
import { fmtDate, inr, qty, ROLE_LABEL, TXN_LABEL } from '@/lib/format';

export default function SearchPage() {
  return <Suspense fallback={<Loading />}><Results /></Suspense>;
}

function Results() {
  const q = useSearchParams().get('q') ?? '';
  const { data, error } = useApi<any>(`/search?q=${encodeURIComponent(q)}`);
  if (!data) return <Loading error={error} />;
  const none = !data.items.length && !data.jobs.length && !data.transactions.length && !data.people.length;
  return (
    <div className="stack">
      <PageHeader title={`Search · “${q}”`} subtitle="Stock items, tailoring jobs, paper bills and people" />
      {none && <p className="muted">Nothing found. Try an item code (SR-01), job reference (J-1004), bill number (B-221) or a customer name.</p>}
      {data.jobs.length > 0 && (
        <Card title="Tailoring jobs">
          <ul className="list">{data.jobs.map((j: any) => (
            <li key={j.id} className="spread"><Link className="link" href={`/dashboard/tailoring/${j.id}`}>{j.ref} · {j.customerName} · {j.garmentType}</Link><span className="row"><span className="muted small">due {fmtDate(j.dueDate)}</span><StatusBadge status={j.status} /></span></li>
          ))}</ul>
        </Card>
      )}
      {data.items.length > 0 && (
        <Card title="Stock items">
          <ul className="list">{data.items.map((i: any) => (
            <li key={i.id} className="spread"><Link className="link" href="/dashboard/inventory">{i.code} · {i.name}</Link><span>{qty(i.quantity)} {i.unit}</span></li>
          ))}</ul>
        </Card>
      )}
      {data.transactions.length > 0 && (
        <Card title="Paper bills">
          <ul className="list">{data.transactions.map((t: any) => (
            <li key={t.id} className="spread"><span>{t.billNo ?? t.ref} · {TXN_LABEL[t.type]} · {t.description}</span><span className="row"><b>{inr(t.amount)}</b><span className="muted small">{fmtDate(t.date)}</span><Link className="link small" href={`/print/bill/${t.id}`} target="_blank">print</Link></span></li>
          ))}</ul>
        </Card>
      )}
      {data.people.length > 0 && (
        <Card title="People">
          <ul className="list">{data.people.map((p: any) => <li key={p.id}><Link className="link" href="/dashboard/team">{p.name}</Link> · {ROLE_LABEL[p.role]}</li>)}</ul>
        </Card>
      )}
    </div>
  );
}
