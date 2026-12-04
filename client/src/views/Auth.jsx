import { useState } from 'react';
import { api } from '../api.js';

export default function AuthScreen({ t, language, setLanguage, theme, setTheme, status, onAuthenticated, toast }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = mode === 'login' ? await api.login({ email, password }) : await api.register({ email, password, name });
      if (payload?.user) onAuthenticated(payload.user);
      else {
        const me = await api.me();
        onAuthenticated(me.user);
      }
    } catch (failure) {
      setError(failure.message);
      toast?.(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="row" style={{ marginBottom: 18 }}>
          <div className="brand-mark">Q</div>
          <div>
            <div className="brand-name">{t('appName')}</div>
            <div className="brand-sub">OMNIA</div>
          </div>
        </div>
        <h1>
          Beyond intelligence.
          <br />
          <span className="gradient">One AI. Every possibility.</span>
        </h1>
        <p>{t('authBlurb')}</p>

        <div className="row" style={{ marginTop: 22 }}>
          <span className={`pill ${status?.llm?.configured ? 'good' : 'warn'}`}>
            {t('nav.chat')}: {status?.llm?.configured ? `${status.llm.provider} · ${status.llm.defaultModel}` : t('common.notConfigured')}
          </span>
          <span className={`pill ${status?.search?.configured ? 'good' : 'warn'}`}>
            {t('nav.research')}: {status?.search?.configured ? status.search.provider : t('common.notConfigured')}
          </span>
          <span className={`pill ${status?.capabilities?.market?.configured ? 'good' : 'warn'}`}>
            {t('nav.finance')}: {status?.capabilities?.market?.configured ? status.capabilities.market.provider : t('common.notConfigured')}
          </span>
        </div>

        <div className="row" style={{ marginTop: 18 }}>
          <button type="button" className="btn ghost sm" onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}>
            {language === 'en' ? 'العربية' : 'English'}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? t('common.light') : t('common.dark')}
          </button>
        </div>
      </section>

      <section className="card auth-card">
        <div className="tabs">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
            {t('signIn')}
          </button>
          <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>
            {t('signUp')}
          </button>
        </div>

        <h2 style={{ marginBottom: 14 }}>{mode === 'login' ? t('welcomeBack') : t('createAccount')}</h2>

        {error && <div className="notice error" style={{ marginBottom: 14 }}>{error}</div>}

        <form onSubmit={submit}>
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="name">{t('name')}</label>
              <input id="name" type="text" value={name} autoComplete="name" onChange={(event) => setName(event.target.value)} />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">{t('email')}</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="password">{t('password')}</label>
            <input
              id="password"
              type="password"
              required
              minLength={10}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <button type="submit" className="btn primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? <span className="spinner" /> : mode === 'login' ? t('signIn') : t('createAccount')}
          </button>
        </form>

        <p className="faint" style={{ marginTop: 14 }}>
          {mode === 'login' ? t('noAccount') : t('haveAccount')}{' '}
          <button type="button" className="btn ghost sm" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? t('signUp') : t('signIn')}
          </button>
        </p>
        {mode === 'register' && (
          <p className="faint" style={{ marginTop: 8 }}>
            {t('password')}: min 10 {language === 'ar' ? 'أحرف' : 'characters'}, {language === 'ar' ? 'مع حروف وأرقام' : 'with letters and digits'}.
          </p>
        )}
      </section>
    </div>
  );
}
