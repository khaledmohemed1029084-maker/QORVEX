import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';
import { featureStatusLabel } from '../labels.js';

const QUICK = [
  { key: 'chat', labelKey: 'nav.chat' },
  { key: 'research', labelKey: 'nav.research' },
  { key: 'documents', labelKey: 'nav.documents' },
  { key: 'finance', labelKey: 'nav.finance' },
  { key: 'workspace', labelKey: 'nav.workspace' },
  { key: 'omnia', labelKey: 'nav.omnia' },
];

export default function Dashboard({ t, toast, user, status, refreshStatus, navigate }) {
  const [summary, setSummary] = useState(null);
  const [features, setFeatures] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [data, featureData] = await Promise.all([api.summary(), api.features()]);
        if (!cancelled) {
          setSummary(data);
          setFeatures(featureData);
        }
      } catch (failure) {
        if (!cancelled) {
          setError(failure.message);
          toast(failure.message, 'error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const counts = summary?.counts || {};

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('dash.title')}</h1>
          <p>{t('dash.subtitle')}</p>
        </div>
        <button type="button" className="btn sm" onClick={() => { refreshStatus(); toast(t('common.refresh')); }}>
          ↻ {t('common.refresh')}
        </button>
      </div>

      {error && <div className="notice error" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        {[
          ['dash.openTasks', counts.tasksOpen],
          ['dash.projects', counts.projects],
          ['dash.documents', counts.documents],
          ['dash.conversations', counts.conversations],
        ].map(([labelKey, value]) => (
          <div key={labelKey} className="card stat">
            <span className="value">{value ?? '—'}</span>
            <span className="label">{t(labelKey)}</span>
          </div>
        ))}
      </div>

      <div className="grid cols-2" style={{ marginBottom: 18 }}>
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('dash.providerStatus')}</h2>
          <div className="stack">
            {[
              ['LLM', status?.llm],
              ['Search', status?.search],
              ['Market', status?.capabilities?.market],
            ].map(([label, capability]) => (
              <div key={label} className="row between">
                <span className="muted">{label}</span>
                <span className={`pill ${capability?.configured ? 'good' : 'warn'}`}>
                  {capability?.configured ? capability.provider || capability.defaultModel : t('common.notConfigured')}
                </span>
              </div>
            ))}
            <div className="faint">
              {status?.llm?.configured
                ? 'Conversation, research reports and document narration run against the configured provider.'
                : 'Conversation stays disabled until a model key is set; nothing is simulated in its place.'}
            </div>
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('dash.quickActions')}</h2>
          <div className="row">
            {QUICK.map((item) => (
              <button key={item.key} type="button" className="btn sm" onClick={() => navigate(item.key)}>
                {t(item.labelKey)}
              </button>
            ))}
          </div>
          <div className="faint" style={{ marginTop: 14 }}>
            {features ? `${features.summary?.total || 0} ${t('features.total').toLowerCase()} · ${Object.entries(features.summary?.byStatus || {}).map(([key, value]) => `${featureStatusLabel(t, key)}: ${value}`).join(' · ')}` : t('common.loading')}
          </div>
        </section>
      </div>

      <div className="grid cols-2">
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('dash.recent')}</h2>
          {summary?.recentTasks?.length ? (
            <div className="list">
              {summary.recentTasks.map((task) => (
                <div key={task.id} className="list-item">
                  <div>
                    <div>{task.title}</div>
                    <div className="faint">{task.status} · {task.priority}</div>
                  </div>
                  <span className="pill">{task.dueDate || '—'}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="faint">{t('common.empty')}</div>
          )}
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('dash.getStarted')}</h2>
          <div className="stack">
            {summary?.recentConversations?.map((conversation) => (
              <div key={conversation.id} className="list-item">
                <div>
                  <div>{conversation.title}</div>
                  <div className="faint">{formatDate(conversation.updatedAt || conversation.createdAt)}</div>
                </div>
                <button type="button" className="btn sm ghost" onClick={() => navigate('chat')}>
                  {t('common.open')}
                </button>
              </div>
            ))}
            {!summary?.recentConversations?.length && (
              <div className="faint">
                {user?.name ? `${user.name}, ` : ''}
                {t('dash.getStarted')}: {t('nav.chat')} → {t('nav.documents')} → {t('nav.omnia')}.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
