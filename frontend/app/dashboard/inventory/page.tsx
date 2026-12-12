'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { can, useAuth } from '@/lib/auth';
import { Card, ErrorBox, Field, Loading, Modal, PageHeader, QtyModal, Stat, useAction, useApi } from '@/components/ui';
import { downloadCsv, fmtDateTime, inr, isoDay, qty, REASON_LABEL, ref } from '@/lib/format';

export default function InventoryPage() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [mq, setMq] = useState('');
  const [reason, setReason] = useState('');
  const [mdate, setMdate] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState<null | 'add' | 'import' | 'custody' | 'move' | 'edit'>(null);
  const [returning, setReturning] = useState<any>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('status')) setStatus(p.get('status')!);
  }, []);

  const summary = useApi<any>('/inventory/summary');
  const items = useApi<any[]>(`/items?q=${encodeURIComponent(q)}&category=${category}&status=${status}`);
  const custody = useApi<any[]>('/custody');
  const movements = useApi<any[]>(`/movements?q=${encodeURIComponent(mq)}&reason=${reason}&date=${mdate}`);
  const detail = useApi<any>(selected ? `/items/${selected}` : null);

  const reloadAll = () => { summary.reload(); items.reload(); custody.reload(); movements.reload(); detail.reload(); };
  const stockStaff = can(user, 'stock');
  const s = summary.data;
  const low = useMemo(() => s?.lowStock ?? [], [s]);

  const exportStock = () => {
    downloadCsv(`nagar-stock-${isoDay()}.csv`, [
      ['Code', 'Name', 'Category', 'Unit', 'Available', 'Reorder level', 'Price', 'Supplier', 'Status'],
      ...(items.data ?? []).map((i) => [i.code, i.name, i.category, i.unit, i.quantity, i.reorderLevel, i.price, i.supplier, i.low ? 'Low stock' : 'In stock']),
    ]);
  };

  return (
    <div className="stack">
      <PageHeader title="Inventory" subtitle="Ready-made pieces, shop fabric and customer material, clearly separated.">
        {stockStaff && <button className="btn primary" onClick={() => setModal('add')}>+ Add stock item</button>}
        {stockStaff && <button className="btn" onClick={() => setModal('import')}>Bulk import ↗</button>}
        {can(user, 'custody') && <button className="btn" onClick={() => setModal('custody')}>Receive customer fabric</button>}
        <button className="btn" onClick={exportStock}>Export stock list</button>
      </PageHeader>

      {s ? (
        <div className="stats">
          <Stat label="Ready-made · shop-owned" value={`${qty(s.readymadePieces)} pieces`} sub={`${s.readymadeItems} clothing items · no fabric included`} onClick={() => setCategory('READYMADE')} />
          <Stat label="Fabric · shop-owned" value={`${qty(s.fabricMetres)} metres`} sub={`${s.fabricItems} fabric items`} onClick={() => setCategory('FABRIC')} />
          <Stat label="Customer material · custody" value={`${qty(s.custodyMetres)} metres`} sub={`${s.custodyLots} customer lot(s) · excluded from shop stock`} />
          <Stat label="Low stock" value={`${low.length} item${low.length === 1 ? '' : 's'}`} sub={low.map((i: any) => `${i.code} · ${qty(i.quantity)} ${i.unit}`).join(', ') || 'None'} onClick={() => setStatus('low')} />
        </div>
      ) : <Loading error={summary.error} />}

      <div className="filters">
        <input placeholder="Search item or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Category: All</option><option value="READYMADE">Ready-made</option><option value="FABRIC">Fabric</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Stock status: All</option><option value="low">Low stock</option><option value="ok">In stock</option>
        </select>
      </div>

      <Card title="Shop-owned stock" subtitle={`${items.data?.length ?? 0} items · available quantities after recorded movements. Click a row for details.`}>
        {!items.data ? <Loading error={items.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Item</th><th>Category</th><th>Ownership / source</th><th className="num">Available quantity</th><th>Unit</th><th>Stock status</th></tr></thead>
              <tbody>
                {items.data.map((i) => (
                  <tr key={i.id} className={`clickable ${selected === i.id ? 'selected' : ''}`} onClick={() => setSelected(i.id)}>
                    <td><b>{i.code}</b> · {i.name}</td>
                    <td>{i.category === 'FABRIC' ? 'Fabric' : `${i.garmentType ?? 'Clothing'} · ready-made`}</td>
                    <td>Shop-owned{i.supplier ? ` / ${i.supplier}` : ''}</td>
                    <td className="num">{qty(i.quantity)}</td><td>{i.unit}</td>
                    <td>{i.low ? <span className="badge red">Low stock · reorder at {qty(i.reorderLevel)}</span> : <span className="badge green">In stock</span>}</td>
                  </tr>
                ))}
                {items.data.length === 0 && <tr><td colSpan={6} className="empty">No items match</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {low.map((i: any) => (
        <div className="banner" key={i.id}>
          <b>Low stock · {i.code} {i.name}</b>
          {qty(i.quantity)} {i.unit} available. Reorder threshold: {qty(i.reorderLevel)} {i.unit}. Check supplier availability before adding a new receipt.
        </div>
      ))}

      {selected && detail.data && (
        <Card
          title={`Selected item · ${detail.data.code} ${detail.data.name}`}
          subtitle="Item detail"
          action={<button className="btn ghost sm" onClick={() => setSelected(null)}>✕</button>}
        >
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="badge gold">Shop-owned</span>
            {detail.data.low ? <span className="badge red">Low stock</span> : <span className="badge green">In stock</span>}
          </div>
          <p style={{ margin: '4px 0' }}>
            Category: {detail.data.category === 'FABRIC' ? 'fabric' : `ready-made ${detail.data.garmentType?.toLowerCase() ?? ''}`} · Unit: {detail.data.unit} ·
            Available: <b>{qty(detail.data.quantity)}</b> · Reorder point: {qty(detail.data.reorderLevel)}
            {detail.data.price ? ` · Price: ${inr(detail.data.price)}` : ''}{detail.data.supplier ? ` · Supplier: ${detail.data.supplier}` : ''}
          </p>
          {detail.data.movements[0] && (
            <p className="muted" style={{ margin: '4px 0' }}>
              Last movement: {ref.movement(detail.data.movements[0].id)} · {detail.data.movements[0].change > 0 ? '+' : '−'}{qty(Math.abs(detail.data.movements[0].change))} {detail.data.unit} · {REASON_LABEL[detail.data.movements[0].reason]} · {detail.data.movements[0].user.name} · {fmtDateTime(detail.data.movements[0].createdAt)}
            </p>
          )}
          {detail.data.plannedForJobs.length > 0 && (
            <p className="muted" style={{ margin: '4px 0' }}>
              Planned for open jobs (not deducted until issued): {detail.data.plannedForJobs.map((m: any) => `${ref.job(m.job.id)} ${qty(m.planned)} planned / ${qty(m.issued - m.returned)} issued`).join('; ')}
            </p>
          )}
          {stockStaff && (
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" onClick={() => setModal('edit')}>Edit item</button>
              <button className="btn primary" onClick={() => setModal('move')}>Record movement</button>
            </div>
          )}
        </Card>
      )}

      <Card title="Customer material custody" subtitle="Kept for tailoring only. Never included in stock totals, receipts or shop-stock deductions.">
        {!custody.data ? <Loading error={custody.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Item</th><th>Customer / job</th><th className="num">Received</th><th className="num">Used</th><th className="num">Returned</th><th className="num">Remaining</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {custody.data.map((c) => (
                  <tr key={c.id}>
                    <td><b>{ref.custody(c.id)}</b> · {c.description}</td>
                    <td>{c.customerName}{c.job ? <> / <Link className="link" href={`/dashboard/tailoring/${c.job.id}`}>{ref.job(c.job.id)}</Link></> : ''}</td>
                    <td className="num">{qty(c.received)}</td><td className="num">{qty(c.used)}</td><td className="num">{qty(c.returned)}</td>
                    <td className="num"><b>{qty(c.remaining)}</b> {c.unit}</td>
                    <td>{c.remaining > 0 ? <span className="badge blue">In custody · not shop stock</span> : <span className="badge">Closed</span>}</td>
                    <td>{c.remaining > 0 && can(user, 'custody') && <button className="btn sm" onClick={() => setReturning(c)}>Return to customer</button>}</td>
                  </tr>
                ))}
                {custody.data.length === 0 && <tr><td colSpan={8} className="empty">No customer material held</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Stock movement history" subtitle="Every receipt, issue, sale or adjustment keeps an employee and reason.">
        <div className="filters" style={{ marginBottom: 12 }}>
          <input placeholder="Search movement" value={mq} onChange={(e) => setMq(e.target.value)} />
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Reason: All</option>
            {Object.entries(REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="date" value={mdate} onChange={(e) => setMdate(e.target.value)} />
          {mdate && <button className="btn sm" onClick={() => setMdate('')}>Clear date</button>}
        </div>
        {!movements.data ? <Loading error={movements.error} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Reference / item</th><th>Reason</th><th>Quantity / unit</th><th>Employee</th><th>Note</th></tr></thead>
              <tbody>
                {movements.data.map((m) => (
                  <tr key={m.id}>
                    <td>{fmtDateTime(m.createdAt)}</td>
                    <td>{ref.movement(m.id)} / {m.item.code}</td>
                    <td>{REASON_LABEL[m.reason]}{m.reference ? ` · ${m.reference}` : ''}</td>
                    <td><span className={m.change > 0 ? 'pos' : 'neg'}>{m.change > 0 ? '+' : '−'}{qty(Math.abs(m.change))} {m.item.unit}</span> → {qty(m.balanceAfter)}</td>
                    <td>{m.user.name}</td>
                    <td className="muted">{m.note}</td>
                  </tr>
                ))}
                {movements.data.length === 0 && <tr><td colSpan={6} className="empty">No movements match</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modal === 'add' && <AddItemModal onClose={() => setModal(null)} onDone={reloadAll} />}
      {modal === 'import' && <ImportModal onClose={() => setModal(null)} onDone={reloadAll} />}
      {modal === 'custody' && <CustodyModal onClose={() => setModal(null)} onDone={reloadAll} />}
      {modal === 'move' && detail.data && <MovementModal item={detail.data} onClose={() => setModal(null)} onDone={reloadAll} />}
      {modal === 'edit' && detail.data && <EditItemModal item={detail.data} onClose={() => setModal(null)} onDone={reloadAll} />}
      {returning && (
        <QtyModal
          title={`Return ${ref.custody(returning.id)} to ${returning.customerName}`}
          hint="Hands the customer's own material back. Shop stock is not affected."
          unit={returning.unit} max={returning.remaining}
          onSubmit={(quantity) => api(`/custody/${returning.id}/return`, { body: { quantity } }).then(reloadAll)}
          onClose={() => setReturning(null)}
        />
      )}
    </div>
  );
}

function AddItemModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ code: '', name: '', category: 'READYMADE', garmentType: '', unit: 'pieces', quantity: '', reorderLevel: '', price: '', supplier: '' });
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api('/items', {
      body: {
        code: f.code, name: f.name, category: f.category, unit: f.unit, garmentType: f.garmentType || undefined, supplier: f.supplier || undefined,
        quantity: Number(f.quantity || 0), reorderLevel: Number(f.reorderLevel || 0), price: f.price ? Number(f.price) : undefined,
      },
    }), () => { onDone(); onClose(); });
  };
  return (
    <Modal title="Add stock item" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Item code *"><input value={f.code} onChange={set('code')} placeholder="e.g. SR-05" required /></Field>
          <Field label="Name *"><input value={f.name} onChange={set('name')} required /></Field>
          <Field label="Category">
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, unit: e.target.value === 'FABRIC' ? 'metres' : 'pieces' })}>
              <option value="READYMADE">Ready-made clothing</option><option value="FABRIC">Shop fabric</option>
            </select>
          </Field>
          <Field label="Unit"><select value={f.unit} onChange={set('unit')}><option>pieces</option><option>metres</option></select></Field>
          {f.category === 'READYMADE' && <Field label="Garment type"><input value={f.garmentType} onChange={set('garmentType')} placeholder="Saree, Blouse, Suit…" /></Field>}
          <Field label="Opening quantity"><input type="number" step="0.01" min="0" value={f.quantity} onChange={set('quantity')} /></Field>
          <Field label="Reorder threshold"><input type="number" step="0.01" min="0" value={f.reorderLevel} onChange={set('reorderLevel')} /></Field>
          <Field label="Price (₹)"><input type="number" min="0" value={f.price} onChange={set('price')} /></Field>
          <Field label="Supplier"><input value={f.supplier} onChange={set('supplier')} /></Field>
        </div>
        <p className="muted small" style={{ margin: 0 }}>The opening quantity is recorded as a stock movement in your name.</p>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Add item</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function EditItemModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: item.name, garmentType: item.garmentType ?? '', reorderLevel: String(item.reorderLevel), price: item.price ? String(item.price) : '', supplier: item.supplier ?? '' });
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={`Edit ${item.code}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api(`/items/${item.id}`, { method: 'PATCH', body: { name: f.name, garmentType: f.garmentType || undefined, supplier: f.supplier || undefined, reorderLevel: Number(f.reorderLevel), price: f.price ? Number(f.price) : undefined } }), () => { onDone(); onClose(); });
      }}>
        <div className="form-grid">
          <Field label="Name"><input value={f.name} onChange={set('name')} required /></Field>
          <Field label="Garment type"><input value={f.garmentType} onChange={set('garmentType')} /></Field>
          <Field label="Reorder threshold"><input type="number" step="0.01" min="0" value={f.reorderLevel} onChange={set('reorderLevel')} /></Field>
          <Field label="Price (₹)"><input type="number" min="0" value={f.price} onChange={set('price')} /></Field>
          <Field label="Supplier" full><input value={f.supplier} onChange={set('supplier')} /></Field>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Quantity cannot be edited directly. Use “Record movement” so every change keeps a reason and employee.</p>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function MovementModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('RECEIPT');
  const [change, setChange] = useState('');
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Record movement · ${item.code} ${item.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api(`/items/${item.id}/movements`, { body: { reason, change: Number(change), note, reference: reference || undefined } }), () => { onDone(); onClose(); });
      }}>
        <p className="muted" style={{ margin: 0 }}>Available now: <b>{qty(item.quantity)} {item.unit}</b>. Sales are recorded from Transactions; job issues from the job page.</p>
        <div className="form-grid">
          <Field label="Reason">
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="RECEIPT">Supplier receipt (+)</option>
              <option value="RETURN">Customer return (+)</option>
              <option value="ADJUSTMENT">Adjustment (+ or −)</option>
            </select>
          </Field>
          <Field label={`Quantity (${item.unit})${reason === 'ADJUSTMENT' ? ' · negative to reduce' : ''}`}>
            <input type="number" step="0.01" value={change} onChange={(e) => setChange(e.target.value)} required />
          </Field>
          <Field label="Reference (invoice, bill…)"><input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label="Why? *"><input value={note} onChange={(e) => setNote(e.target.value)} required placeholder="e.g. Supplier delivery, damaged piece" /></Field>
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save movement</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = useState('code,name,category,unit,quantity,reorderLevel,price,garmentType,supplier\n');
  const [result, setResult] = useState<any>(null);
  const { busy, error, run } = useAction();
  const loadFile = (file?: File) => file && file.text().then(setCsv);
  return (
    <Modal title="Bulk import stock" onClose={onClose} wide>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          Paste CSV or choose a .csv file. Columns: <code>code,name,category,unit,quantity,reorderLevel,price,garmentType,supplier</code>.
          Category is READYMADE or FABRIC; unit is pieces or metres. Existing codes get the quantity added as a receipt.
        </p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => loadFile(e.target.files?.[0])} />
        <textarea rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} style={{ fontFamily: 'monospace' }} />
        <ErrorBox error={error} />
        {result && (
          <div className="banner">
            <b>{result.imported} row(s) imported</b>
            {result.results.map((r: any) => <div key={r.line}>Line {r.line} · {r.code}: {r.result}</div>)}
          </div>
        )}
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => run(() => api('/items/bulk-import', { body: { csv } }), (r) => { setResult(r); onDone(); })}>Import</button>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}

function CustodyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ customerName: '', customerPhone: '', description: '', unit: 'metres', received: '' });
  const { busy, error, run } = useAction();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Receive customer fabric (custody)" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        run(() => api('/custody', { body: { ...f, customerPhone: f.customerPhone || undefined, received: Number(f.received) } }), () => { onDone(); onClose(); });
      }}>
        <p className="muted" style={{ margin: 0 }}>Customer-owned material is held separately and never added to shop stock. Link it to a job from the job page.</p>
        <div className="form-grid">
          <Field label="Customer name *"><input value={f.customerName} onChange={set('customerName')} required /></Field>
          <Field label="Phone"><input value={f.customerPhone} onChange={set('customerPhone')} /></Field>
          <Field label="Description *" full><input value={f.description} onChange={set('description')} required placeholder="e.g. Maroon silk with zari border" /></Field>
          <Field label="Quantity *"><input type="number" step="0.01" min="0.01" value={f.received} onChange={set('received')} required /></Field>
          <Field label="Unit"><select value={f.unit} onChange={set('unit')}><option>metres</option><option>pieces</option></select></Field>
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
