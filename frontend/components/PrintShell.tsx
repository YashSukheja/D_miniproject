'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

/** Wrapper for printable pages: requires login, forces light colours, offers a Print button. */
export default function PrintShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  useEffect(() => { document.documentElement.dataset.theme = 'light'; }, []);
  if (!user) return null;
  return (
    <>
      <div className="no-print row" style={{ justifyContent: 'center', padding: 16 }}>
        <button className="btn primary" onClick={() => window.print()}>🖨 Print / Save as PDF</button>
        <button className="btn" onClick={() => window.close()}>Close</button>
      </div>
      <div className="print-page">{children}</div>
    </>
  );
}
