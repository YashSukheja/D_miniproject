'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { can, useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { initials, ROLE_LABEL } from '@/lib/format';
import ThemeToggle from '@/components/ThemeToggle';

const NAV = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/inventory', label: 'Inventory' },
  { href: '/dashboard/tailoring', label: 'Tailoring' },
  { href: '/dashboard/team', label: 'Team & work' },
  { href: '/dashboard/transactions', label: 'Transactions & reports', perm: 'frontDesk' as const },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [alerts, setAlerts] = useState<{ count: number; list: { text: string; href: string }[] } | null>(null);
  const [showAlerts, setShowAlerts] = useState(false);

  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  useEffect(() => {
    if (user) api('/reports/alerts').then(setAlerts).catch(() => undefined);
    setOpen(false);
    setShowAlerts(false);
  }, [user, path]);

  if (loading || !user) return <div className="empty">Loading…</div>;

  const isActive = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href));

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Link href="/dashboard" className="brand">nagar</Link>
        <div className="brand-sub">BOUTIQUE MANAGEMENT</div>
        <nav className="nav">
          {NAV.filter((n) => !n.perm || can(user, n.perm)).map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? 'active' : ''}>{n.label}</Link>
          ))}
        </nav>
        <div className="side-foot">
          <div><b style={{ color: 'var(--text)' }}>{user.name}</b> · {ROLE_LABEL[user.role]}</div>
          <Link href="/" className="link">Back to public website ↗</Link>
          <button className="link" onClick={logout} style={{ marginTop: 4 }}>Log out</button>
        </div>
      </aside>

      <div>
        <div className="topbar">
          <button className="icon-btn hamburger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/dashboard/search?q=${encodeURIComponent(q.trim())}`); }}>
            <input placeholder="⌕ Search stock, jobs or paper bills…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="right">
            <ThemeToggle />
            <div style={{ position: 'relative' }}>
              <button className="icon-btn" onClick={() => setShowAlerts(!showAlerts)} aria-label="Alerts" title="Alerts">
                🔔{alerts && alerts.count > 0 && <span className="dot">{alerts.count}</span>}
              </button>
              {showAlerts && (
                <div className="dropdown">
                  <b style={{ padding: 8, display: 'block' }}>Needs attention</b>
                  {alerts?.list.length ? alerts.list.map((a, i) => <Link key={i} href={a.href}>{a.text}</Link>) : <div className="empty">All clear</div>}
                </div>
              )}
            </div>
            <span className="role-badge" title={`${user.name} · ${ROLE_LABEL[user.role]}`}>
              {initials(user.name)}<span className="long"> · {ROLE_LABEL[user.role]}</span>
            </span>
          </div>
        </div>
        <div className="demo-strip">Demo data · Names, quantities and amounts are illustrative, not live business records</div>
        <main className="content">
          {children}
          <p className="footnote">Nagar workspace · Customer material is held in custody, never counted as shop stock.</p>
        </main>
      </div>
    </div>
  );
}
