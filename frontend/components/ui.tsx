'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Load data from the API; returns { data, error, loading, reload }. */
export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    if (!path) return;
    setLoading(true);
    api<T>(path)
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, loading, reload, setData };
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, onClick }: { label: string; value: React.ReactNode; sub?: React.ReactNode; onClick?: () => void }) {
  return (
    <div className={`stat ${onClick ? 'clickable' : ''}`} onClick={onClick}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Card({ title, subtitle, action, children, className = '' }: { title?: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head spread">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="spread">
          <h2>{title}</h2>
          <button className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`field ${full ? 'full' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function ErrorBox({ error }: { error?: string | null }) {
  return error ? <div className="error">{error}</div> : null;
}

export function Loading({ error }: { error?: string | null }) {
  return error ? <ErrorBox error={error} /> : <div className="empty">Loading…</div>;
}

const STATUS_CLASS: Record<string, string> = {
  CREATED: '', ASSIGNED: 'blue', IN_PROGRESS: 'gold', COMPLETED: 'green', DELIVERED: '', PENDING: '', DONE: 'green',
};
export function StatusBadge({ status, overdue }: { status: string; overdue?: boolean }) {
  const label: Record<string, string> = {
    CREATED: 'Created', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', COMPLETED: 'Completed · ready', DELIVERED: 'Delivered', PENDING: 'Pending', DONE: 'Done',
  };
  return (
    <span className="row" style={{ gap: 4 }}>
      <span className={`badge ${STATUS_CLASS[status] ?? ''}`}>{label[status] ?? status}</span>
      {overdue && <span className="badge red">OVERDUE</span>}
    </span>
  );
}

/**
 * Small form helper: runs an async action, shows its error, and calls onDone on success.
 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>, onDone?: (r: T) => void) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      onDone?.(r);
      return r;
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

/** Prompt-style modal for entering a single quantity (issue / consume / return / etc.). */
export function QtyModal({ title, hint, unit, max, onSubmit, onClose }: {
  title: string; hint?: string; unit: string; max?: number; onSubmit: (q: number) => Promise<unknown>; onClose: () => void;
}) {
  const [value, setValue] = useState(max ? String(max) : '');
  const { busy, error, run } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => onSubmit(Number(value)), onClose); }}>
        {hint && <p className="muted" style={{ margin: 0 }}>{hint}</p>}
        <Field label={`Quantity (${unit})${max !== undefined ? ` · max ${max}` : ''}`}>
          <input type="number" step="0.01" min="0.01" max={max} value={value} onChange={(e) => setValue(e.target.value)} required autoFocus />
        </Field>
        <ErrorBox error={error} />
        <div className="row"><button className="btn primary" disabled={busy}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
