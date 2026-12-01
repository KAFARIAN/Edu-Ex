import { useState, type FormEvent } from 'react';
import { request } from './api';
import { useAuth } from './auth';
import { supabase } from './supabase';
import './exchange.css';
import './hub.css';

type Mode = 'login' | 'signup' | 'forgot';
const TITLES: Record<Mode, string> = { login: 'Log in', signup: 'Create an account', forgot: 'Reset your password' };

export default function Account() {
  const { ready, signedIn, me, error: loadError, recovering, reload, logout, endRecovery } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (work: (data: Record<string, string>) => Promise<string>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError(''); setMessage('');
    try { setMessage(await work(data)); } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  const check = <T extends { error: Error | null }>(result: T) => { if (result.error) throw result.error; return result; };
  const switchTo = (next: Mode) => { setMode(next); setError(''); setMessage(''); };

  const feedback = (
    <>
      {message && <p className="ex-message" role="status">{message}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
    </>
  );
  const password = (label: string, autoComplete: string) => (
    <label>{label}<input name="password" type="password" required minLength={autoComplete === 'new-password' ? 8 : 1}
      maxLength={72} autoComplete={autoComplete} /></label>
  );
  const box = (title: string, body: React.ReactNode) => (
    <div className="hub exchange"><div className="panel admin-login"><h3>{title}</h3>{body}</div></div>
  );

  if (!supabase) return box('Accounts', <p className="ex-message">Accounts are not set up yet. Add the Supabase settings to the website.</p>);
  const auth = supabase.auth;
  if (!ready) return box('Accounts', <p className="subtext">Loading…</p>);

  if (recovering && signedIn) {
    return box('Choose a new password', (
      <form className="admin-form" onSubmit={submit(async d => {
        check(await auth.updateUser({ password: d.password }));
        endRecovery();
        return 'Password changed.';
      })}>
        {password('New password (8 characters or more)', 'new-password')}
        {feedback}
        <button className="primary" disabled={busy}>Save password</button>
      </form>
    ));
  }

  if (signedIn && !me) {
    return box('Your account', (
      <>
        <p className="admin-error" role="alert">{loadError || 'Could not load your account.'}</p>
        <button className="primary" onClick={() => reload()}>Try again</button>
        <button className="refresh admin-button" onClick={logout}>Log out</button>
      </>
    ));
  }

  if (me && !me.name) {
    return box('Choose your display name', (
      <form className="admin-form" onSubmit={submit(async d => {
        await request('/api/auth/profile', { name: d.name });
        await reload();
        return 'Name saved.';
      })}>
        <p className="subtext">Others see this on your requests and items. Schools should use the school's name.
          It cannot be changed later. Do not use a home address or phone number.</p>
        <label>Display or school name<input name="name" required minLength={2} maxLength={60} autoComplete="off" /></label>
        {feedback}
        <button className="primary" disabled={busy}>Save name</button>
        <button type="button" className="refresh admin-button" onClick={logout}>Log out</button>
      </form>
    ));
  }

  if (me) {
    return box('Your account', (
      <>
        <p><b>{me.name}</b><br /><span className="subtext">{me.email}{me.is_admin ? ' · Admin' : ''}</span></p>
        {feedback}
        <button className="refresh admin-button" onClick={() => { setMessage(''); logout(); }}>Log out</button>
      </>
    ));
  }

  return box(TITLES[mode], (
    <>
      <form key={mode} className="admin-form" onSubmit={submit(async d => {
        if (mode === 'login') {
          check(await auth.signInWithPassword({ email: d.email, password: d.password }));
          return '';
        }
        if (mode === 'signup') {
          const { data } = check(await auth.signUp({ email: d.email, password: d.password,
            options: { emailRedirectTo: window.location.origin } }));
          return data.session ? '' : 'Check your email and click the link to confirm your account, then log in.';
        }
        check(await auth.resetPasswordForEmail(d.email, { redirectTo: window.location.origin }));
        return 'If that email has an account, a reset link is on its way.';
      })}>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        {mode === 'login' && password('Password', 'current-password')}
        {mode === 'signup' && password('Password (8 characters or more)', 'new-password')}
        {feedback}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'forgot' ? 'Email me a reset link' : TITLES[mode]}</button>
      </form>
      {mode !== 'login' && <button className="text-button" onClick={() => switchTo('login')}>I already have an account</button>}
      {mode === 'login' && <button className="text-button" onClick={() => switchTo('signup')}>New here? Create an account</button>}
      {mode === 'login' && <button className="text-button" onClick={() => switchTo('forgot')}>Forgot your password?</button>}
    </>
  ));
}
