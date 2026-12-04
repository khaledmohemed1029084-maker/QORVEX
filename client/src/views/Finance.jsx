import { useEffect, useState } from 'react';
import { api, formatCents, formatDate } from '../api.js';

const SIDES = ['buy', 'sell'];

export default function Finance({ t, toast, status }) {
  const [overview, setOverview] = useState(null);
  const [portfolios, setPortfolios] = useState([]);
  const [active, setActive] = useState(null);
  const [detail, setDetail] = useState(null);
  const [newName, setNewName] = useState('');
  const [startingCash, setStartingCash] = useState('10000');
  const [form, setForm] = useState({ side: 'buy', symbol: '', qty: '1', price: '100', useMarketPrice: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [lesson, setLesson] = useState(null);

  const load = async () => {
    try {
      const [overviewData, portfolioData] = await Promise.all([api.financeOverview(), api.portfolios()]);
      setOverview(overviewData);
      setPortfolios(portfolioData.portfolios || []);
      if (!active && portfolioData.portfolios?.length) openPortfolio(portfolioData.portfolios[0].id);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPortfolio = async (id) => {
    setActive(id);
    try {
      setDetail(await api.portfolio(id));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const createPortfolio = async (event) => {
    event.preventDefault();
    if (!newName.trim()) return;
    try {
      const data = await api.createPortfolio({ name: newName.trim(), startingCash });
      setNewName('');
      await load();
      if (data.portfolio?.id) openPortfolio(data.portfolio.id);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const submitTrade = async (event) => {
    event.preventDefault();
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.trade(active, {
        side: form.side,
        symbol: form.symbol.toUpperCase().trim(),
        qty: form.qty,
        price: form.price,
        useMarketPrice: form.useMarketPrice,
      });
      setDetail(data);
      toast(`${form.side} ${form.qty} ${form.symbol.toUpperCase()} · ${t('common.simulated')}`);
      load();
    } catch (failure) {
      setError({ message: failure.message, capability: failure.capability, code: failure.code });
      if (failure.code !== 'market_not_configured') toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const resetPortfolio = async () => {
    if (!active) return;
    try {
      await api.resetPortfolio(active);
      openPortfolio(active);
      toast(t('finance.reset'));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const valuation = detail?.valuation;
  const marketConfigured = status?.capabilities?.market?.configured;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('finance.title')}</h1>
          <p className="muted">{t('finance.subtitle')}</p>
        </div>
        <span className={`pill ${marketConfigured ? 'good' : 'warn'}`}>
          {marketConfigured ? status.capabilities.market.provider : t('common.notConfigured')}
        </span>
      </div>

      {!marketConfigured && <div className="notice" style={{ marginBottom: 16 }}>{t('finance.marketMissing')}</div>}
      {error && (
        <div className="notice error" style={{ marginBottom: 16 }}>
          {error.message}
          {error.capability?.env && (
            <div className="faint" style={{ marginTop: 6 }}><code>{[].concat(error.capability.env).join(', ')}</code></div>
          )}
        </div>
      )}

      <div className="grid cols-3" style={{ marginBottom: 18 }}>
        <section className="card">
          <h2 style={{ marginBottom: 10 }}>{t('finance.portfolios')}</h2>
          <form onSubmit={createPortfolio} className="stack" style={{ marginBottom: 12 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="pf-name">{t('finance.newPortfolio')}</label>
              <input id="pf-name" type="text" value={newName} onChange={(event) => setNewName(event.target.value)} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="pf-cash">{t('finance.startingCash')}</label>
              <input id="pf-cash" type="number" min="100" step="100" value={startingCash} onChange={(event) => setStartingCash(event.target.value)} />
            </div>
            <button type="submit" className="btn primary sm" disabled={!newName.trim()}>{t('common.create')}</button>
          </form>
          <div className="list">
            {portfolios.map((portfolio) => (
              <div
                key={portfolio.id}
                className={`list-item ${active === portfolio.id ? 'selected' : ''}`}
                onClick={() => openPortfolio(portfolio.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => event.key === 'Enter' && openPortfolio(portfolio.id)}
              >
                <div>
                  <div>{portfolio.name}</div>
                  <div className="faint">{formatCents(portfolio.cashCents, portfolio.currency)} {t('finance.cash').toLowerCase()}</div>
                </div>
              </div>
            ))}
            {portfolios.length === 0 && <div className="faint">{t('finance.noPortfolio')}</div>}
          </div>
        </section>

        <section className="card" style={{ gridColumn: 'span 2' }}>
          {!valuation && <div className="faint">{t('finance.noPortfolio')}</div>}
          {valuation && (
            <div className="stack">
              <div className="row between">
                <h2>{detail.portfolio?.name}</h2>
                <div className="row">
                  <span className="pill warn">{t('common.simulated')}</span>
                  <button type="button" className="btn ghost sm" onClick={resetPortfolio}>{t('finance.reset')}</button>
                </div>
              </div>

              <div className="grid cols-3">
                <div className="card stat">
                  <span className="value">{formatCents(valuation.totalValueCents, detail.portfolio?.currency)}</span>
                  <span className="label">{t('finance.totalValue')}</span>
                </div>
                <div className="card stat">
                  <span className="value">{formatCents(valuation.cashCents, detail.portfolio?.currency)}</span>
                  <span className="label">{t('finance.cash')}</span>
                </div>
                <div className="card stat">
                  <span className={`value ${valuation.unrealisedCents >= 0 ? 'pos' : 'neg'}`}>
                    {formatCents(valuation.unrealisedCents, detail.portfolio?.currency)}
                  </span>
                  <span className="label">
                    {t('finance.holdings')} · {(valuation.unrealisedPct * 100).toFixed(2)}%
                  </span>
                </div>
              </div>

              <div>
                <h3 style={{ marginBottom: 8 }}>{t('finance.holdings')}</h3>
                {valuation.holdings?.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>{t('finance.symbol')}</th>
                        <th>{t('finance.qty')}</th>
                        <th>{t('finance.price')}</th>
                        <th>value</th>
                        <th>P/L</th>
                        <th>source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {valuation.holdings.map((holding) => (
                        <tr key={holding.symbol}>
                          <td>{holding.symbol}</td>
                          <td>{holding.qty}</td>
                          <td>{formatCents(holding.priceCents, detail.portfolio?.currency)}</td>
                          <td>{formatCents(holding.marketValueCents, detail.portfolio?.currency)}</td>
                          <td className={holding.unrealisedCents >= 0 ? 'pos' : 'neg'}>
                            {formatCents(holding.unrealisedCents, detail.portfolio?.currency)}
                          </td>
                          <td className="faint">{holding.priceSource}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="faint">{t('common.empty')}</div>
                )}
              </div>

              <form onSubmit={submitTrade}>
                <h3 style={{ marginBottom: 8 }}>{t('finance.trade')}</h3>
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="trade-side">side</label>
                    <select id="trade-side" value={form.side} onChange={(event) => setForm({ ...form, side: event.target.value })}>
                      {SIDES.map((side) => (
                        <option key={side} value={side}>{side}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="trade-symbol">{t('finance.symbol')}</label>
                    <input id="trade-symbol" type="text" value={form.symbol} onChange={(event) => setForm({ ...form, symbol: event.target.value })} />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="trade-qty">{t('finance.qty')}</label>
                    <input id="trade-qty" type="number" min="0" step="any" value={form.qty} onChange={(event) => setForm({ ...form, qty: event.target.value })} />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="trade-price">{t('finance.price')}</label>
                    <input
                      id="trade-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      disabled={form.useMarketPrice}
                      onChange={(event) => setForm({ ...form, price: event.target.value })}
                    />
                  </div>
                  <button type="submit" className="btn primary" disabled={busy || !form.symbol.trim()}>
                    {busy ? <span className="spinner" /> : t('finance.trade')}
                  </button>
                </div>
                <label className="faint row" style={{ marginTop: 10, gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={form.useMarketPrice}
                    onChange={(event) => setForm({ ...form, useMarketPrice: event.target.checked })}
                    style={{ width: 'auto' }}
                  />
                  {t('finance.useMarket')}
                </label>
              </form>

              {detail.scenarios?.scenarios && (
                <div>
                  <h3 style={{ marginBottom: 8 }}>{t('finance.scenarios')}</h3>
                  <div className="grid cols-3">
                    {detail.scenarios.scenarios.map((scenario) => (
                      <div key={scenario.id} className="card" style={{ padding: 12 }}>
                        <div className="faint">{scenario.label}</div>
                        <div style={{ marginTop: 6 }}>{formatCents(scenario.totalValueCents, detail.portfolio?.currency)}</div>
                        <div className={scenario.changeCents >= 0 ? 'pos' : 'neg'} style={{ fontSize: '0.82rem' }}>
                          {formatCents(scenario.changeCents, detail.portfolio?.currency)} ({(scenario.changePct * 100).toFixed(1)}%)
                        </div>
                      </div>
                    ))}
                  </div>
                  <ul className="faint" style={{ margin: '10px 0 0', paddingInlineStart: 18, fontSize: '0.8rem' }}>
                    {(detail.scenarios.notes || []).map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}

              {detail.trades?.length > 0 && (
                <div>
                  <h3 style={{ marginBottom: 8 }}>{t('finance.trades')}</h3>
                  <div className="list">
                    {detail.trades.map((trade) => (
                      <div key={trade.id} className="list-item">
                        <div>
                          <div>
                            {trade.side} {trade.qty} {trade.symbol} @ {formatCents(trade.priceCents, detail.portfolio?.currency)}
                          </div>
                          <div className="faint">{formatDate(trade.createdAt)} · {trade.priceSource}</div>
                        </div>
                        <span className="pill">{t('common.simulated')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2 style={{ marginBottom: 12 }}>{t('finance.lessons')}</h2>
        <div className="grid cols-3">
          {(overview?.lessons || []).map((entry) => (
            <div key={entry.id} className="card" style={{ padding: 14 }}>
              <strong>{entry.title}</strong>
              <div className="faint" style={{ marginTop: 6, fontSize: '0.82rem' }}>{entry.summary}</div>
              <button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={async () => setLesson(await api.lesson(entry.id))}>
                {t('common.open')}
              </button>
            </div>
          ))}
          {!overview?.lessons?.length && <div className="faint">{t('common.empty')}</div>}
        </div>
        {lesson?.lesson && (
          <div className="card" style={{ marginTop: 14 }}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <h3>{lesson.lesson.title}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setLesson(null)}>×</button>
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{lesson.lesson.body}</div>
            {lesson.lesson.keyPoints?.length > 0 && (
              <ul className="faint" style={{ paddingInlineStart: 18 }}>
                {lesson.lesson.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
            {lesson.disclaimer && <div className="faint" style={{ marginTop: 10 }}>{lesson.disclaimer}</div>}
          </div>
        )}
      </section>
    </div>
  );
}
