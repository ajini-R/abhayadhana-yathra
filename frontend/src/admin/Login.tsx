import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { errorText } from './adminApi';
import { Field, btn, inputCls } from './ui';
import { BrandName } from '../components/BrandName';

export default function Login() {
  const { admin, login } = useAuth();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (admin) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/admin'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await login(email, password); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-md rounded-[2rem] bg-white p-8 sm:p-10">
        <img src="/logo-256.webp" alt="" width={72} height={72} className="mb-5 h-18 w-18" />
        <h1 className="text-3xl">Admin sign in</h1>
        <p className="mb-8 mt-2 text-muted"><BrandName className="text-xl text-navy" /> website</p>
        <div className="space-y-5">
          <Field id="email" label="Email"><input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
          <Field id="password" label="Password"><input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} /></Field>
        </div>
        {error && <p role="alert" className="mt-5 font-semibold text-heart">{error}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-8 w-full`}>{busy ? 'Signing in' : 'Sign in'}</button>
      </form>
    </div>
  );
}
