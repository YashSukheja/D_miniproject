'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { ErrorBox, Field } from '@/components/ui';

const DEMO = [
  ['Admin / owner', 'owner@nagar.test'],
  ['Manager', 'manager@nagar.test'],
  ['Employee', 'employee@nagar.test'],
  ['Inventory staff', 'inventory@nagar.test'],
  ['Tailor', 'tailor@nagar.test'],
];

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) router.replace('/dashboard'); }, [user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-card stack">
        <div style={{ textAlign: 'center' }}>
          <Link href="/" className="brand">nagar</Link>
          <div className="brand-sub" style={{ marginBottom: 0 }}>BOUTIQUE MANAGEMENT</div>
        </div>
        <form className="card stack" onSubmit={submit}>
          <h2>Staff login</h2>
          <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
          <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          <ErrorBox error={error} />
          <button className="btn primary" disabled={busy} style={{ justifyContent: 'center' }}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div className="card">
          <h3>Demo accounts</h3>
          <p className="muted small" style={{ margin: '4px 0 8px' }}>Password for all: <b>nagar123</b>. Click one to fill the form.</p>
          <ul className="list">
            {DEMO.map(([role, mail]) => (
              <li key={mail} className="spread">
                <span>{role}</span>
                <button className="link" type="button" onClick={() => { setEmail(mail); setPassword('nagar123'); }}>{mail}</button>
              </li>
            ))}
          </ul>
        </div>
        <p style={{ textAlign: 'center' }}><Link href="/" className="link">← Back to public website</Link></p>
      </div>
    </div>
  );
}
