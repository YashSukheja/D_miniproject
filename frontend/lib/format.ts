export const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : '₹' + Math.round(n).toLocaleString('en-IN');

export const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));

export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtShort = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const fmtTime = (d: string | Date) =>
  new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDateTime = (d: string | Date) => `${fmtShort(d)} · ${fmtTime(d)}`;
export const isoDay = (d: Date = new Date()) => {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 10);
};

const dayDiff = (d: string | Date) => {
  const a = new Date(d); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 864e5);
};
/** "in 3 days", "tomorrow", "today", "1 day overdue" */
export function dueLabel(d: string | Date, done = false) {
  const n = dayDiff(d);
  if (done) return '';
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n > 1) return `in ${n} days`;
  return `${-n} day${n === -1 ? '' : 's'} overdue`;
}

export const ROLE_LABEL: Record<string, string> = {
  OWNER: 'Admin / owner', MANAGER: 'Manager', EMPLOYEE: 'Employee', INVENTORY: 'Inventory staff', TAILOR: 'Tailor',
};
export const STATUS_LABEL: Record<string, string> = {
  CREATED: 'Created', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', DELIVERED: 'Delivered',
  PENDING: 'Pending', DONE: 'Done',
};
export const TXN_LABEL: Record<string, string> = {
  RETAIL_SALE: 'Retail sale', TAILORING_INCOME: 'Tailoring income', ADVANCE: 'Customer advance', EXPENSE: 'Business expense',
};
export const REASON_LABEL: Record<string, string> = {
  RECEIPT: 'Supplier receipt', SALE: 'Retail sale', ISSUE: 'Issued to job', RETURN: 'Returned', ADJUSTMENT: 'Adjustment', IMPORT: 'Bulk import',
};
export const initials = (name: string) => name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

export const ref = {
  job: (id: number) => `J-${1000 + id}`,
  movement: (id: number) => `MV-${200 + id}`,
  custody: (id: number) => `CF-${String(id).padStart(2, '0')}`,
  task: (id: number) => `TASK-${String(id).padStart(3, '0')}`,
};

/** Download rows as a CSV file (used by "Export" buttons). */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
