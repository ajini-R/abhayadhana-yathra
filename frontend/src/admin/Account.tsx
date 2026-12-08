import { useState, type FormEvent } from 'react';
import { adminApi, errorText } from './adminApi';
import { Field, Notice, PageTitle, Panel, btn, inputCls, useToast } from './ui';

export default function Account() {
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 10) return setError('Use at least 10 characters. A few random words together make a strong password.');
    if (next !== again) return setError('The two new passwords are not the same.');
    setBusy(true);
    setError('');
    try {
      await adminApi('/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: next } });
      toast('Password changed');
      setCur(''); setNext(''); setAgain('');
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <>
      <PageTitle title="My password" />
      <Panel className="max-w-xl">
        <form onSubmit={submit} className="space-y-5">
          <Field id="cur" label="Current password"><input id="cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className={inputCls} /></Field>
          <Field id="new" label="New password" help="At least 10 characters."><input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} /></Field>
          <Field id="again" label="New password again"><input id="again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputCls} /></Field>
          {error && <Notice kind="error">{error}</Notice>}
          <button className={btn.primary} disabled={busy || !cur || !next}>{busy ? 'Saving' : 'Change password'}</button>
        </form>
      </Panel>
    </>
  );
}
