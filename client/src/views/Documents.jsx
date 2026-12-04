import { useEffect, useRef, useState } from 'react';
import { api, formatDate, readFileAsBase64 } from '../api.js';

export default function Documents({ t, toast }) {
  const [documents, setDocuments] = useState([]);
  const [supported, setSupported] = useState([]);
  const [maxBytes, setMaxBytes] = useState(null);
  const [active, setActive] = useState(null);
  const [detail, setDetail] = useState(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState(null);
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultResults, setVaultResults] = useState(null);
  const fileInput = useRef(null);

  const load = async () => {
    try {
      const data = await api.documents();
      setDocuments(data.documents || []);
      setSupported(data.supportedExtensions || []);
      setMaxBytes(data.maxUploadBytes || null);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const data = await api.uploadDocument({ name: file.name, mime: file.type, dataBase64 });
      setDocuments((current) => [data.document, ...current]);
      toast(`${file.name} · ${data.document.digest ? t('docs.summary') : t('common.saved')}`);
    } catch (failure) {
      setError(failure.message);
      toast(failure.message, 'error');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const open = async (id) => {
    setActive(id);
    setHits(null);
    setProfile(null);
    try {
      const data = await api.document(id);
      setDetail(data.document || data);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const runSearch = async (event) => {
    event.preventDefault();
    if (!active || !query.trim()) return;
    try {
      const data = await api.documentSearch(active, query.trim());
      setHits(data);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const runProfile = async () => {
    if (!active) return;
    try {
      const data = await api.documentProfile(active);
      setProfile(data);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const remove = async (id, event) => {
    event?.stopPropagation();
    if (!window.confirm(t('docs.deleteConfirm'))) return;
    try {
      await api.deleteDocument(id);
      if (active === id) {
        setActive(null);
        setDetail(null);
      }
      setDocuments((current) => current.filter((document) => document.id !== id));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const searchVault = async (event) => {
    event.preventDefault();
    if (!vaultQuery.trim()) return;
    try {
      setVaultResults(await api.searchAll(vaultQuery.trim()));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('docs.title')}</h1>
          <p className="muted">{t('docs.subtitle')}</p>
        </div>
        <div className="row">
          <input
            ref={fileInput}
            type="file"
            accept={supported.map((extension) => `.${extension}`).join(',')}
            onChange={upload}
            style={{ display: 'none' }}
            id="doc-upload"
          />
          <button type="button" className="btn primary sm" onClick={() => fileInput.current?.click()} disabled={busy}>
            {busy ? <span className="spinner" /> : `↑ ${t('docs.upload')}`}
          </button>
        </div>
      </div>

      {error && <div className="notice error" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="faint" style={{ marginBottom: 14 }}>
        {t('docs.supported')}: {supported.map((extension) => `.${extension}`).join(' · ')}
        {maxBytes ? ` · ${Math.round(maxBytes / 1024)} KB` : ''}
      </div>

      <div className="grid cols-2">
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('docs.title')}</h2>
          {documents.length === 0 && <div className="faint">{t('common.empty')}</div>}
          <div className="list">
            {documents.map((document) => (
              <div
                key={document.id}
                className={`list-item ${active === document.id ? 'selected' : ''}`}
                onClick={() => open(document.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => event.key === 'Enter' && open(document.id)}
              >
                <div style={{ minWidth: 0 }}>
                  <div>{document.name}</div>
                  <div className="faint">
                    {Math.max(1, Math.round((document.sizeBytes || 0) / 1024))} KB ·{' '}
                    {document.meta?.characters ?? '—'} {t('docs.characters').toLowerCase()} · {formatDate(document.createdAt)}
                  </div>
                </div>
                <button type="button" className="btn ghost sm" onClick={(event) => remove(document.id, event)}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          {!detail && <div className="faint">{t('common.empty')}</div>}
          {detail && (
            <div className="stack">
              <div className="row between">
                <h2>{detail.name}</h2>
                <span className="pill">{detail.mime || 'text'}</span>
              </div>

              {detail.digest && (
                <div>
                  <h3 style={{ marginBottom: 6 }}>{t('docs.summary')}</h3>
                  <div className="bubble" style={{ maxWidth: '100%' }}>{detail.digest}</div>
                </div>
              )}

              {detail.meta?.keywords?.length > 0 && (
                <div className="row">
                  {detail.meta.keywords.map((keyword) => (
                    <span key={keyword} className="pill accent">{keyword}</span>
                  ))}
                </div>
              )}

              <form onSubmit={runSearch} className="row" style={{ alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label htmlFor="doc-find">{t('docs.find')}</label>
                  <input id="doc-find" type="text" value={query} onChange={(event) => setQuery(event.target.value)} />
                </div>
                <button type="submit" className="btn" disabled={!query.trim()}>{t('common.search')}</button>
              </form>

              {hits && (
                <div>
                  <div className="faint" style={{ marginBottom: 6 }}>
                    {t('docs.hits')}: {hits.hits?.length || 0}
                  </div>
                  <div className="stack">
                    {(hits.hits || []).map((hit, index) => (
                      <div key={index} className="bubble" style={{ maxWidth: '100%' }}>
                        …{hit.snippet || hit.text || hit.excerpt}…
                        {hit.offset !== undefined && <div className="meta">offset {hit.offset}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="row">
                <button type="button" className="btn sm" onClick={runProfile}>{t('docs.profile')}</button>
              </div>

              {profile && (
                <div>
                  {profile.profile?.columns ? (
                    <table>
                      <thead>
                        <tr>
                          <th>column</th>
                          <th>type</th>
                          <th>count</th>
                          <th>mean</th>
                        </tr>
                      </thead>
                      <tbody>
                        {profile.profile.columns.map((column) => (
                          <tr key={column.name}>
                            <td>{column.name}</td>
                            <td>{column.type}</td>
                            <td>{column.count}</td>
                            <td>{column.mean !== undefined && column.mean !== null ? Number(column.mean).toFixed(2) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="faint">{t('docs.notTabular')}</div>
                  )}
                </div>
              )}

              {detail.text && (
                <details>
                  <summary className="faint" style={{ cursor: 'pointer' }}>{detail.meta?.characters ?? detail.text.length} chars</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto', marginTop: 10 }}>
                    {String(detail.text).slice(0, 20000)}
                  </pre>
                </details>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 18 }}>
        <h2 style={{ marginBottom: 12 }}>{t('work.searchAll')}</h2>
        <form onSubmit={searchVault} className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: 1, marginBottom: 0 }}>
            <label htmlFor="vault-query">{t('common.search')}</label>
            <input id="vault-query" type="text" value={vaultQuery} onChange={(event) => setVaultQuery(event.target.value)} />
          </div>
          <button type="submit" className="btn primary" disabled={!vaultQuery.trim()}>{t('common.search')}</button>
        </form>
        {vaultResults && (
          <div style={{ marginTop: 14 }}>
            <div className="faint" style={{ marginBottom: 8 }}>
              {vaultResults.count} {t('work.results').toLowerCase()}
            </div>
            <div className="list">
              {(vaultResults.results || []).map((result) => (
                <div key={`${result.type}-${result.id}`} className="list-item">
                  <div style={{ minWidth: 0 }}>
                    <div>{result.title}</div>
                    <div className="faint">{result.type} · {String(result.snippet || '').slice(0, 200)}</div>
                  </div>
                  <span className="pill">{result.type}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
