import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';

export default function Settings({ t, user, setUser, theme, setTheme, accent, setAccent, language, setLanguage, toast }) {
  const [name, setName] = useState(user?.name || '');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadSessions = async () => {
    try {
      const data = await api.sessions();
      setSessions(data.sessions || []);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveProfile = async (event) => {
    event.preventDefault();
    try {
      const data = await api.updateMe({ name });
      setUser(data.user || { ...user, name });
      toast(t('settings.saved'));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.changePassword(passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      toast(t('settings.saved'));
      loadSessions();
    } catch (failure) {
      toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportData = async () => {
    try {
      const data = await api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `qorvex-export-${Date.now()}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const deleteAccount = async () => {
    const confirmation = window.prompt(t('settings.deleteWarn'));
    if (!confirmation) return;
    try {
      await api.deleteAccount();
      window.location.reload();
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('settings.title')}</h1>
          <p className="muted">{t('settings.subtitle')}</p>
        </div>
        {user?.plan && <span className="pill accent">{t('settings.plan')}: {user.plan}</span>}
      </div>

      <div className="grid cols-2">
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('settings.profile')}</h2>
          <form onSubmit={saveProfile}>
            <div className="field">
              <label htmlFor="set-name">{t('name')}</label>
              <input id="set-name" type="text" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="set-email">{t('email')}</label>
              <input id="set-email" type="email" value={user?.email || ''} readOnly />
            </div>
            <button type="submit" className="btn primary sm">{t('common.save')}</button>
          </form>

          <h2 style={{ margin: '22px 0 12px' }}>{t('settings.appearance')}</h2>
          <div className="row" style={{ marginBottom: 12 }}>
            <button type="button" className={`btn sm ${theme === 'dark' ? 'primary' : ''}`} onClick={() => setTheme('dark')}>
              {t('common.dark')}
            </button>
            <button type="button" className={`btn sm ${theme === 'light' ? 'primary' : ''}`} onClick={() => setTheme('light')}>
              {t('common.light')}
            </button>
          </div>
          <div className="field">
            <label>{t('common.language')}</label>
            <div className="row">
              <button type="button" className={`btn sm ${language === 'en' ? 'primary' : ''}`} onClick={() => setLanguage('en')}>English</button>
              <button type="button" className={`btn sm ${language === 'ar' ? 'primary' : ''}`} onClick={() => setLanguage('ar')}>العربية</button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="set-accent">Accent</label>
            <input
              id="set-accent"
              type="color"
              value={accent}
              onChange={(event) => setAccent(event.target.value)}
              style={{ height: 42, padding: 4 }}
            />
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('settings.security')}</h2>
          <form onSubmit={changePassword}>
            <div className="field">
              <label htmlFor="pw-current">{t('settings.currentPassword')}</label>
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                value={passwords.currentPassword}
                onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="pw-new">{t('settings.newPassword')}</label>
              <input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                value={passwords.newPassword}
                onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })}
              />
            </div>
            <button type="submit" className="btn primary sm" disabled={busy || !passwords.currentPassword || !passwords.newPassword}>
              {t('settings.changePassword')}
            </button>
          </form>

          <h2 style={{ margin: '22px 0 12px' }}>{t('settings.sessions')}</h2>
          <div className="list">
            {sessions.map((session) => (
              <div key={session.id} className="list-item">
                <div style={{ minWidth: 0 }}>
                  <div>{session.current ? t('settings.thisDevice') : (session.userAgent || 'unknown device').slice(0, 48)}</div>
                  <div className="faint">{formatDate(session.createdAt)} · {session.ip || '—'}</div>
                </div>
                {!session.current && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={async () => {
                      await api.revokeSession(session.id);
                      loadSessions();
                    }}
                  >
                    {t('settings.revoke')}
                  </button>
                )}
              </div>
            ))}
            {sessions.length === 0 && <div className="faint">{t('common.empty')}</div>}
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 18 }}>
        <h2 style={{ marginBottom: 12 }}>{t('settings.data')}</h2>
        <div className="row">
          <button type="button" className="btn sm" onClick={exportData}>{t('settings.exportData')}</button>
          <button type="button" className="btn danger sm" onClick={deleteAccount}>{t('settings.deleteAccount')}</button>
        </div>
        <p className="faint" style={{ marginTop: 10, fontSize: '0.82rem' }}>{t('settings.deleteWarn')}</p>
      </section>
    </div>
  );
}
