import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { dictionaries, translator } from './i18n.js';
import AuthScreen from './views/Auth.jsx';
import Dashboard from './views/Dashboard.jsx';
import Chat from './views/Chat.jsx';
import Research from './views/Research.jsx';
import Documents from './views/Documents.jsx';
import Finance from './views/Finance.jsx';
import Workspace from './views/Workspace.jsx';
import Omnia from './views/Omnia.jsx';
import Features from './views/Features.jsx';
import Settings from './views/Settings.jsx';
import Admin from './views/Admin.jsx';

const NAV = [
  { key: 'dashboard', icon: '◈' },
  { key: 'chat', icon: '✷' },
  { key: 'research', icon: '⌕' },
  { key: 'documents', icon: '▤' },
  { key: 'finance', icon: '◧' },
  { key: 'workspace', icon: '☑' },
  { key: 'omnia', icon: '⬢' },
  { key: 'features', icon: '◎' },
  { key: 'settings', icon: '⚙' },
  { key: 'admin', icon: '⚑', adminOnly: true },
];

const COMMAND_WORDS = {
  dashboard: ['dashboard', 'home', 'command', 'centre', 'مركز'],
  chat: ['chat', 'conversation', 'ask', 'model', 'محادثة'],
  research: ['research', 'search', 'sources', 'deep', 'بحث'],
  documents: ['document', 'upload', 'file', 'data', 'csv', 'مستند'],
  finance: ['finance', 'portfolio', 'trade', 'stock', 'مالية'],
  workspace: ['project', 'task', 'note', 'vault', 'مهمة'],
  omnia: ['omnia', 'agent', 'plan', 'goal', 'وكيل'],
  features: ['feature', 'status', 'capability', 'حالة'],
  settings: ['settings', 'account', 'theme', 'language', 'إعدادات'],
  admin: ['admin', 'users', 'audit', 'إدارة'],
};

export default function App() {
  const [language, setLanguage] = useState(() => localStorage.getItem('qorvex.lang') || 'en');
  const [theme, setTheme] = useState(() => localStorage.getItem('qorvex.theme') || 'dark');
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [status, setStatus] = useState(null);
  const [view, setView] = useState('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [toasts, setToasts] = useState([]);
  const paletteInput = useRef(null);

  const t = useMemo(() => translator(language), [language]);

  const toast = useCallback((message, kind = 'info') => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((current) => [...current, { id, message, kind }]);
    setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 5200);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await api.status());
    } catch {
      /* status is advisory; the shell stays usable */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dictionaries[language]?.dir || 'ltr';
    localStorage.setItem('qorvex.lang', language);
  }, [language]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('qorvex.theme', theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api.me();
        if (!cancelled && me?.user) setUser(me.user);
      } catch {
        /* 401 means signed out */
      } finally {
        if (!cancelled) {
          setBooting(false);
          refreshStatus();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshStatus]);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        setPaletteQuery('');
      }
      if (event.key === 'Escape') {
        setPaletteOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (paletteOpen) setTimeout(() => paletteInput.current?.focus(), 20);
  }, [paletteOpen]);

  const navigate = useCallback((next) => {
    setView(next);
    setMenuOpen(false);
    setPaletteOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const signOut = async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    setUser(null);
    setView('dashboard');
  };

  const commands = useMemo(() => {
    const items = NAV.filter((entry) => !entry.adminOnly || user?.role === 'admin').map((entry) => ({
      key: entry.key,
      label: t(`nav.${entry.key}`),
      hint: entry.key,
      words: COMMAND_WORDS[entry.key] || [],
      run: () => navigate(entry.key),
    }));
    items.push({
      key: 'signout',
      label: t('signOut'),
      hint: 'account',
      words: ['logout', 'signout', 'خروج'],
      run: signOut,
    });
    const query = paletteQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => `${item.label} ${item.hint} ${item.words.join(' ')}`.toLowerCase().includes(query));
  }, [paletteQuery, user, t, navigate]);

  if (booting) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', gap: 14 }}>
        <div className="brand-mark">Q</div>
        <div className="faint">{t('common.loading')}</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        t={t}
        language={language}
        setLanguage={setLanguage}
        theme={theme}
        setTheme={setTheme}
        status={status}
        onAuthenticated={(nextUser) => {
          setUser(nextUser);
          refreshStatus();
        }}
        toast={toast}
      />
    );
  }

  const shared = { t, toast, user, setUser, status, refreshStatus, navigate, language };

  return (
    <div className="shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">Q</div>
          <div>
            <div className="brand-name">{t('appName')}</div>
            <div className="brand-sub">OMNIA</div>
          </div>
        </div>

        {NAV.filter((entry) => !entry.adminOnly || user.role === 'admin').map((entry) => (
          <button
            key={entry.key}
            type="button"
            className={`nav-item ${view === entry.key ? 'active' : ''}`}
            onClick={() => navigate(entry.key)}
          >
            <span className="nav-icon" aria-hidden="true">
              {entry.icon}
            </span>
            {t(`nav.${entry.key}`)}
          </button>
        ))}

        <div className="sidebar-footer">
          <div className="pill accent" title={user.email}>
            {user.name || user.email}
          </div>
          <button type="button" className="btn ghost sm" onClick={signOut}>
            {t('signOut')}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button type="button" className="btn ghost sm menu-toggle" onClick={() => setMenuOpen((open) => !open)} aria-label="Menu">
            ☰
          </button>
          <button type="button" className="cmd-trigger" onClick={() => setPaletteOpen(true)}>
            <span>{t('cmd.placeholder')}</span>
            <kbd>{t('cmd.hint')}</kbd>
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            title={t('common.language')}
          >
            {language === 'en' ? 'العربية' : 'English'}
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={t('common.theme')}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </header>

        <main className="content">
          {view === 'dashboard' && <Dashboard {...shared} />}
          {view === 'chat' && <Chat {...shared} />}
          {view === 'research' && <Research {...shared} />}
          {view === 'documents' && <Documents {...shared} />}
          {view === 'finance' && <Finance {...shared} />}
          {view === 'workspace' && <Workspace {...shared} />}
          {view === 'omnia' && <Omnia {...shared} />}
          {view === 'features' && <Features {...shared} />}
          {view === 'settings' && <Settings {...shared} onSignOut={signOut} />}
          {view === 'admin' && <Admin {...shared} />}
        </main>
      </div>

      {paletteOpen && (
        <div className="overlay" onClick={() => setPaletteOpen(false)} role="presentation">
          <div className="palette" onClick={(event) => event.stopPropagation()}>
            <input
              ref={paletteInput}
              type="text"
              value={paletteQuery}
              placeholder={t('cmd.placeholder')}
              onChange={(event) => setPaletteQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && commands[0]) commands[0].run();
              }}
            />
            <div className="palette-results">
              {commands.length === 0 && <div className="faint" style={{ padding: 12 }}>{t('cmd.noMatch')}</div>}
              {commands.map((command, index) => (
                <div
                  key={command.key}
                  className={`palette-item ${index === 0 ? 'active' : ''}`}
                  onClick={command.run}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => event.key === 'Enter' && command.run()}
                >
                  <span>{command.label}</span>
                  <span className="faint">{command.hint}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="toast-stack">
        {toasts.map((item) => (
          <div key={item.id} className={`toast ${item.kind === 'error' ? 'error' : ''}`}>
            {item.message}
          </div>
        ))}
      </div>
    </div>
  );
}
