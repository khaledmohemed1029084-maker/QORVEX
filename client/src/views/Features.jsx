import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { featureStatusLabel } from '../labels.js';

const TONES = {
  available: 'good',
  limited: 'warn',
  requires_connection: 'accent',
  in_development: '',
  not_supported: 'bad',
};

export default function Features({ t, toast, language }) {
  const [features, setFeatures] = useState([]);
  const [summary, setSummary] = useState(null);
  const [statuses, setStatuses] = useState([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    api
      .features()
      .then((data) => {
        setFeatures(data.features || []);
        setSummary(data.summary || null);
        setStatuses(data.statuses || []);
      })
      .catch((failure) => toast(failure.message, 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return features.filter((feature) => {
      if (filter !== 'all' && feature.status !== filter) return false;
      if (!needle) return true;
      return [feature.name, feature.nameAr, feature.category, feature.detail]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [features, filter, query]);

  const label = (feature) => (language === 'ar' && feature.nameAr ? feature.nameAr : feature.name);
  const statusLabel = (status) => featureStatusLabel(t, status);
  const counts = summary?.byStatus || {};
  const detail = (feature) => (language === 'ar' && feature.detailAr ? feature.detailAr : feature.detail);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('features.title')}</h1>
          <p className="muted">{t('features.subtitle')}</p>
        </div>
      </div>

      <div className="grid cols-5" style={{ marginBottom: 18 }}>
        {statuses.map((status) => (
          <div key={status} className="card stat">
            <span className="value">{counts[status] ?? 0}</span>
            <span className="label">{statusLabel(status)}</span>
          </div>
        ))}
      </div>

      <section className="card">
        <div className="row" style={{ marginBottom: 14 }}>
          <input
            type="search"
            value={query}
            placeholder={t('common.search')}
            onChange={(event) => setQuery(event.target.value)}
            style={{ maxWidth: 320 }}
          />
          <select value={filter} onChange={(event) => setFilter(event.target.value)} style={{ maxWidth: 220 }}>
            <option value="all">{t('features.all')}</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          <span className="faint">{visible.length}</span>
        </div>

        <div className="stack">
          {visible.map((feature) => (
            <div key={feature.id} className="card" style={{ padding: 14 }}>
              <div className="row between" style={{ marginBottom: 6 }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong>{label(feature)}</strong>
                  <span className="pill">{feature.category}</span>
                  <span className="pill">phase {feature.phase}</span>
                </div>
                <span className={`pill ${TONES[feature.status] || ''}`}>{statusLabel(feature.status)}</span>
              </div>
              <div className="faint" style={{ fontSize: '0.84rem' }}>{detail(feature)}</div>
            </div>
          ))}
          {visible.length === 0 && <div className="faint">{t('common.empty')}</div>}
        </div>
      </section>
    </div>
  );
}
