import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';

const REPORT_TYPES = ['short', 'standard', 'detailed', 'comparison', 'timeline', 'executive'];

export default function Research({ t, toast }) {
  const [mode, setMode] = useState('quick');
  const [query, setQuery] = useState('');
  const [question, setQuestion] = useState('');
  const [reportType, setReportType] = useState('standard');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [run, setRun] = useState(null);
  const [runs, setRuns] = useState([]);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    try {
      const [statusData, runData] = await Promise.all([api.researchStatus(), api.researchRuns()]);
      setStatus(statusData);
      setRuns(runData.runs || []);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runQuick = async (event) => {
    event.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      const data = await api.quickSearch({ query: query.trim() });
      setResults(data);
    } catch (failure) {
      setError({ message: failure.message, capability: failure.capability, code: failure.code });
      if (failure.code !== 'search_not_configured') toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const runDeep = async (event) => {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError(null);
    setRun(null);
    try {
      const data = await api.deepResearch({ question: question.trim(), reportType });
      setRun(data.run);
      load();
    } catch (failure) {
      setError({ message: failure.message, capability: failure.capability, code: failure.code });
      if (failure.code !== 'search_not_configured') toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const openRun = async (id) => {
    try {
      const data = await api.researchRun(id);
      setRun(data.run);
      setMode('deep');
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('research.title')}</h1>
          <p className="muted">{t('research.subtitle')}</p>
        </div>
        <span className={`pill ${status?.search?.configured ? 'good' : 'warn'}`}>
          {status?.search?.configured ? status.search.provider : t('common.notConfigured')}
        </span>
      </div>

      {!status?.search?.configured && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <strong>{t('common.notConfigured')}.</strong> {t('research.noKey')}
          {status?.search?.env && (
            <div className="faint" style={{ marginTop: 6 }}>
              <code>{[].concat(status.search.env).join(', ')}</code>
            </div>
          )}
        </div>
      )}

      <div className="tabs" style={{ maxWidth: 340, marginBottom: 18 }}>
        <button type="button" className={mode === 'quick' ? 'active' : ''} onClick={() => setMode('quick')}>
          {t('research.quick')}
        </button>
        <button type="button" className={mode === 'deep' ? 'active' : ''} onClick={() => setMode('deep')}>
          {t('research.deep')}
        </button>
      </div>

      {error && (
        <div className="notice error" style={{ marginBottom: 16 }}>
          {error.message}
          {error.capability?.env && (
            <div className="faint" style={{ marginTop: 6 }}>
              <code>{[].concat(error.capability.env).join(', ')}</code>
            </div>
          )}
        </div>
      )}

      {mode === 'quick' && (
        <section className="card" style={{ marginBottom: 18 }}>
          <form onSubmit={runQuick} className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: 1, marginBottom: 0 }}>
              <label htmlFor="quick-query">{t('research.query')}</label>
              <input id="quick-query" type="text" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <button type="submit" className="btn primary" disabled={busy || !query.trim()}>
              {busy ? <span className="spinner" /> : t('common.search')}
            </button>
          </form>

          {results && (
            <div style={{ marginTop: 16 }}>
              <div className="faint" style={{ marginBottom: 10 }}>
                {results.resultCount} {t('research.sources').toLowerCase()} · {results.provider}
              </div>
              <div className="list">
                {(results.results || []).map((result) => (
                  <div key={result.url} className="list-item">
                    <div style={{ minWidth: 0 }}>
                      <a href={result.url} target="_blank" rel="noreferrer noopener">
                        {result.title || result.url}
                      </a>
                      <div className="faint" style={{ marginTop: 4 }}>
                        {String(result.snippet || '').slice(0, 260)}
                      </div>
                      <div className="faint" style={{ marginTop: 4, wordBreak: 'break-all' }}>{result.url}</div>
                    </div>
                    {result.publishedAt && <span className="pill">{String(result.publishedAt).slice(0, 10)}</span>}
                  </div>
                ))}
                {!results.results?.length && <div className="faint">{t('common.empty')}</div>}
              </div>
            </div>
          )}
        </section>
      )}

      {mode === 'deep' && (
        <>
          <section className="card" style={{ marginBottom: 18 }}>
            <form onSubmit={runDeep}>
              <div className="field">
                <label htmlFor="deep-question">{t('research.question')}</label>
                <textarea
                  id="deep-question"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="What evidence exists that …"
                />
              </div>
              <div className="row">
                <div className="field" style={{ marginBottom: 0, minWidth: 180 }}>
                  <label htmlFor="report-type">{t('research.reportType')}</label>
                  <select id="report-type" value={reportType} onChange={(event) => setReportType(event.target.value)}>
                    {REPORT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="btn primary" disabled={busy || question.trim().length < 8}>
                  {busy ? <span className="spinner" /> : t('research.run')}
                </button>
              </div>
            </form>
            {busy && <div className="faint" style={{ marginTop: 12 }}>{t('research.searching')}</div>}
          </section>

          {run && (
            <section className="card" style={{ marginBottom: 18 }}>
              <div className="row between" style={{ marginBottom: 12 }}>
                <h2>{run.question}</h2>
                <span className={`pill ${run.status === 'completed' ? 'good' : run.status === 'failed' ? 'bad' : 'warn'}`}>
                  {run.status}
                </span>
              </div>
              <div className="faint" style={{ marginBottom: 12 }}>
                {run.queries?.length || 0} {t('research.sources').toLowerCase()} · {run.sources?.length || 0} {t('research.sources').toLowerCase()} · {formatDate(run.finishedAt || run.startedAt)}
              </div>

              {run.digest && (
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ marginBottom: 6 }}>{t('research.digest')}</h3>
                  <div className="bubble" style={{ maxWidth: '100%' }}>{run.digest}</div>
                </div>
              )}

              {run.report && (
                <div style={{ marginBottom: 16 }}>
                  <div className="row between" style={{ marginBottom: 6 }}>
                    <h3>{t('research.report')}</h3>
                    <span className="pill accent">{run.reportAuthor}</span>
                  </div>
                  <div className="bubble" style={{ maxWidth: '100%' }}>{run.report}</div>
                </div>
              )}

              {run.sources?.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ marginBottom: 8 }}>{t('research.sources')}</h3>
                  <div className="list">
                    {run.sources.map((source, index) => (
                      <div key={`${source.url}-${index}`} className="list-item">
                        <div style={{ minWidth: 0 }}>
                          <div>
                            [{index + 1}]{' '}
                            <a href={source.url} target="_blank" rel="noreferrer noopener">
                              {source.title || source.url}
                            </a>
                          </div>
                          <div className="faint" style={{ marginTop: 4 }}>{String(source.snippet || '').slice(0, 240)}</div>
                          <div className="faint" style={{ marginTop: 4, wordBreak: 'break-all' }}>{source.url}</div>
                        </div>
                        <span className="pill">{source.publishedAt ? String(source.publishedAt).slice(0, 10) : 'undated'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {run.limitations?.length > 0 && (
                <div>
                  <h3 style={{ marginBottom: 6 }}>{t('research.limitations')}</h3>
                  <ul className="faint" style={{ margin: 0, paddingInlineStart: 18 }}>
                    {run.limitations.map((limitation) => (
                      <li key={limitation}>{limitation}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </>
      )}

      <section className="card">
        <h2 style={{ marginBottom: 12 }}>{t('research.history')}</h2>
        {runs.length === 0 && <div className="faint">{t('common.empty')}</div>}
        <div className="list">
          {runs.map((entry) => (
            <div key={entry.id} className="list-item">
              <div style={{ minWidth: 0 }}>
                <div>{entry.question}</div>
                <div className="faint">
                  {entry.reportType} · {entry.sourceCount} {t('research.sources').toLowerCase()} · {formatDate(entry.finishedAt || entry.createdAt)}
                </div>
              </div>
              <button type="button" className="btn sm ghost" onClick={() => openRun(entry.id)}>
                {t('common.open')}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
