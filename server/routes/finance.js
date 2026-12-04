/**
 * QORVEX FINANCE — paper trading, portfolio valuation, scenario analysis and
 * financial education.
 *
 * Every transaction here is simulated. When a market data provider is
 * configured, quotes are shown with their source and timestamp; otherwise the
 * valuation falls back to cost basis and says so explicitly.
 */
import express from 'express';
import { badRequest, notFound, requireFields, clampInt } from '../lib/http.js';
import { owned } from '../middleware/auth.js';
import {
  applyTrade,
  valuePortfolio,
  scenarioAnalysis,
  fetchQuote,
  FINANCE_LESSONS,
  parseMoneyToCents,
  parseQty,
  money,
  FinanceError,
} from '../services/finance.js';
import { capabilities } from '../config.js';

const DISCLAIMER =
  'QORVEX FINANCE is an educational simulator. Nothing here is investment advice, no real money moves, and simulated results do not predict real returns.';

function positionsOf(store, portfolioId, userId) {
  return store.where('positions', (row) => row.portfolioId === portfolioId && row.userId === userId);
}

function tradesOf(store, portfolioId, userId) {
  return store
    .where('trades', (row) => row.portfolioId === portfolioId && row.userId === userId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function financeRoutes({ store, auth }) {
  const router = express.Router();
  router.use(auth.requireUser);

  router.get('/finance/overview', (req, res) => {
    const portfolios = store.where('portfolios', (row) => row.userId === req.user.id);
    res.json({
      market: capabilities().market,
      disclaimer: DISCLAIMER,
      lessonCount: FINANCE_LESSONS.length,
      lessons: FINANCE_LESSONS.map(({ id, title, topic, summary }) => ({ id, title, topic, summary })),
      portfolioCount: portfolios.length,
    });
  });

  router.get('/finance/lessons/:id', (req, res) => {
    const lesson = FINANCE_LESSONS.find((item) => item.id === req.params.id);
    if (!lesson) return notFound(res, 'Lesson not found.');
    return res.json({ lesson, disclaimer: DISCLAIMER });
  });

  router.get('/finance/quote', async (req, res) => {
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    if (!symbol) return badRequest(res, 'Provide ?symbol=.');
    try {
      const quote = await fetchQuote(symbol);
      return res.json({ quote, simulated: false });
    } catch (error) {
      if (error.code === 'MARKET_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'market_not_configured',
          message: error.message,
          capability: error.capability,
          fabricated: false,
          hint: 'Add a market data key to show live quotes. Until then, enter simulated prices manually.',
        });
      }
      return res.status(error.status || 502).json({ error: 'quote_failed', message: error.message, fabricated: false });
    }
  });

  /* ------------------------------------------------------------ portfolios */
  router.get('/portfolios', (req, res) => {
    const portfolios = store
      .where('portfolios', (row) => row.userId === req.user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((portfolio) => {
        const positions = positionsOf(store, portfolio.id, req.user.id);
        const valuation = valuePortfolio(portfolio, positions);
        return {
          id: portfolio.id,
          name: portfolio.name,
          currency: portfolio.currency,
          cashCents: portfolio.cashCents,
          createdAt: portfolio.createdAt,
          positionCount: positions.length,
          totalValueCents: valuation.totalValueCents,
          unrealisedCents: valuation.unrealisedCents,
        };
      });
    res.json({ portfolios, disclaimer: DISCLAIMER });
  });

  router.post('/portfolios', (req, res) => {
    const missing = requireFields(req.body, ['name']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    let cashCents;
    try {
      cashCents = req.body.startingCash === undefined ? 1_000_000 : parseMoneyToCents(req.body.startingCash);
    } catch (error) {
      return badRequest(res, error.message);
    }
    if (cashCents <= 0) return badRequest(res, 'Starting cash must be greater than zero.');
    if (cashCents > 10_000_000_00) return badRequest(res, 'Starting cash is capped at 10,000,000 for the simulator.');
    const portfolio = store.insert('portfolios', {
      userId: req.user.id,
      name: String(req.body.name).trim().slice(0, 120),
      currency: /^[A-Z]{3}$/.test(String(req.body.currency || '').toUpperCase()) ? String(req.body.currency).toUpperCase() : 'USD',
      startingCashCents: cashCents,
      cashCents,
      simulated: true,
    });
    auth.audit(req, 'finance.portfolio.create', { portfolioId: portfolio.id });
    return res.status(201).json({ portfolio, disclaimer: DISCLAIMER });
  });

  router.get('/portfolios/:id', (req, res) => {
    const portfolio = owned(store, 'portfolios', req.params.id, req.user.id);
    if (!portfolio) return notFound(res, 'Portfolio not found.');
    const positions = positionsOf(store, portfolio.id, req.user.id);
    const valuation = valuePortfolio(portfolio, positions);
    return res.json({
      portfolio,
      positions,
      valuation,
      scenarios: scenarioAnalysis(valuation),
      trades: tradesOf(store, portfolio.id, req.user.id).slice(0, clampInt(req.query.tradeLimit, 1, 100, 25)),
      disclaimer: DISCLAIMER,
      market: capabilities().market,
    });
  });

  router.post('/portfolios/:id/trades', async (req, res) => {
    const portfolio = owned(store, 'portfolios', req.params.id, req.user.id);
    if (!portfolio) return notFound(res, 'Portfolio not found.');
    const missing = requireFields(req.body, ['side', 'symbol', 'qty']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);

    let priceCents;
    let priceSource = 'manual-simulation';
    try {
      if (req.body.useMarketPrice) {
        const quote = await fetchQuote(req.body.symbol);
        if (!quote.configured) {
          return res.status(503).json({
            error: 'market_not_configured',
            message: `Live market data is not configured, so this trade cannot be priced from a real quote. ${quote.reason || ''}`.trim(),
            requiredEnv: quote.requiredEnv || [],
            fabricated: false,
          });
        }
        priceCents = quote.priceCents;
        priceSource = `${quote.source}:${quote.asOf}`;
      } else {
        priceCents = parseMoneyToCents(req.body.price);
      }
    } catch (error) {
      if (error.code === 'MARKET_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'market_not_configured', message: error.message, capability: error.capability, fabricated: false });
      }
      if (error instanceof FinanceError) return badRequest(res, error.message);
      return res.status(error.status || 502).json({ error: 'quote_failed', message: error.message });
    }

    const positions = positionsOf(store, portfolio.id, req.user.id);
    const working = { ...portfolio };
    let result;
    try {
      result = applyTrade({
        portfolio: working,
        positions: positions.map((position) => ({ ...position })),
        side: req.body.side,
        symbol: req.body.symbol,
        qty: req.body.qty,
        priceCents,
        feeCents: parseMoneyToCents(req.body.fee || 0),
        priceSource,
        note: String(req.body.note || '').slice(0, 300),
      });
    } catch (error) {
      return badRequest(res, error.message);
    }

    store.update('portfolios', portfolio.id, { cashCents: result.portfolio.cashCents });

    const keep = new Set(result.positions.map((position) => position.symbol));
    for (const position of positions) {
      if (!keep.has(position.symbol)) store.remove('positions', position.id);
    }
    for (const position of result.positions) {
      const existing = positions.find((row) => row.symbol === position.symbol);
      if (existing) store.update('positions', existing.id, position);
      else store.insert('positions', { ...position, portfolioId: portfolio.id, userId: req.user.id });
    }

    const trade = store.insert('trades', {
      ...result.trade,
      portfolioId: portfolio.id,
      userId: req.user.id,
    });
    auth.audit(req, 'finance.trade', { portfolioId: portfolio.id, side: trade.side, symbol: trade.symbol, qty: trade.qty });

    const updatedPortfolio = owned(store, 'portfolios', portfolio.id, req.user.id);
    const updatedPositions = positionsOf(store, portfolio.id, req.user.id);
    return res.status(201).json({
      trade,
      portfolio: updatedPortfolio,
      positions: updatedPositions,
      valuation: valuePortfolio(updatedPortfolio, updatedPositions),
      disclaimer: DISCLAIMER,
    });
  });

  router.post('/portfolios/:id/reset', (req, res) => {
    const portfolio = owned(store, 'portfolios', req.params.id, req.user.id);
    if (!portfolio) return notFound(res, 'Portfolio not found.');
    store.removeWhere('positions', (row) => row.portfolioId === portfolio.id && row.userId === req.user.id);
    store.removeWhere('trades', (row) => row.portfolioId === portfolio.id && row.userId === req.user.id);
    const updated = store.update('portfolios', portfolio.id, {
      cashCents: portfolio.startingCashCents ?? portfolio.cashCents,
      resetAt: new Date().toISOString(),
    });
    auth.audit(req, 'finance.portfolio.reset', { portfolioId: portfolio.id });
    return res.json({ portfolio: updated, disclaimer: DISCLAIMER });
  });

  router.delete('/portfolios/:id', (req, res) => {
    const portfolio = owned(store, 'portfolios', req.params.id, req.user.id);
    if (!portfolio) return notFound(res, 'Portfolio not found.');
    store.removeWhere('positions', (row) => row.portfolioId === portfolio.id && row.userId === req.user.id);
    store.removeWhere('trades', (row) => row.portfolioId === portfolio.id && row.userId === req.user.id);
    store.remove('portfolios', portfolio.id);
    return res.json({ ok: true });
  });

  /* --------------------------------------------------- portfolio comparison */
  router.get('/finance/compare', (req, res) => {
    const portfolios = store.where('portfolios', (row) => row.userId === req.user.id);
    const comparison = portfolios.map((portfolio) => {
      const positions = positionsOf(store, portfolio.id, req.user.id);
      const valuation = valuePortfolio(portfolio, positions);
      return {
        id: portfolio.id,
        name: portfolio.name,
        totalValueCents: valuation.totalValueCents,
        returnPct: valuation.returnPct,
        unrealisedCents: valuation.unrealisedCents,
        concentrationHhi: valuation.concentrationHhi,
        positionCount: positions.length,
      };
    });
    return res.json({
      comparison: comparison.sort((a, b) => b.returnPct - a.returnPct),
      formattedTotal: comparison.map((entry) => money(entry.totalValueCents)),
      simulated: true,
      disclaimer: DISCLAIMER,
    });
  });

  router.get('/finance/parse-check', (req, res) => {
    try {
      return res.json({ qty: parseQty(req.query.qty), cents: parseMoneyToCents(req.query.money) });
    } catch (error) {
      return badRequest(res, error.message);
    }
  });

  return router;
}
