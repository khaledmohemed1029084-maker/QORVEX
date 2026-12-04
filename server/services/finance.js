/**
 * QORVEX FINANCE — simulated portfolio maths and optional real market quotes.
 *
 * All money is handled in integer minor units (cents) to avoid float drift.
 * A trade is always tagged with the source of its price so the UI can never
 * present a simulated price as a live market price.
 */
import { config, capabilities } from '../config.js';

export class FinanceError extends Error {
  constructor(message, { status = 400 } = {}) {
    super(message);
    this.code = 'FINANCE_ERROR';
    this.status = status;
  }
}

export const DEFAULT_FEE_BPS = 0;

export function money(cents) {
  return Math.round(cents) / 100;
}

export function parseMoneyToCents(input) {
  const value = typeof input === 'number' ? input : Number(String(input ?? '').replace(/[,\s]/g, ''));
  if (!Number.isFinite(value) || value < 0) throw new FinanceError('Amount must be a positive number.');
  return Math.round(value * 100);
}

export function parseQty(input) {
  const value = typeof input === 'number' ? input : Number(String(input ?? '').replace(/[,\s]/g, ''));
  if (!Number.isFinite(value) || value <= 0) throw new FinanceError('Quantity must be a positive number.');
  if (value > 1e9) throw new FinanceError('Quantity is unreasonably large.');
  return value;
}

/**
 * Apply a simulated trade to a portfolio and its positions.
 * @returns {{ portfolio: object, positions: object[], trade: object }}
 */
export function applyTrade({ portfolio, positions, side, symbol, qty, priceCents, feeCents = 0, priceSource = 'manual-simulation', note = '' }) {
  if (!['buy', 'sell'].includes(side)) throw new FinanceError('Side must be "buy" or "sell".');
  const cleanSymbol = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(cleanSymbol)) throw new FinanceError('Symbol must be 1–12 characters (A–Z, 0–9, dot or dash).');
  const quantity = parseQty(qty);
  if (!Number.isInteger(priceCents) || priceCents <= 0) throw new FinanceError('Price must be greater than zero.');
  const fee = Math.max(0, Math.round(feeCents || 0));

  const existing = positions.find((position) => position.symbol === cleanSymbol) || null;
  const gross = Math.round(priceCents * quantity);
  const nextPositions = positions.map((position) => ({ ...position }));
  const target = nextPositions.find((position) => position.symbol === cleanSymbol);

  if (side === 'buy') {
    const cost = gross + fee;
    if (cost > portfolio.cashCents) {
      throw new FinanceError(`Insufficient simulated cash: need ${money(cost).toFixed(2)} ${portfolio.currency}, available ${money(portfolio.cashCents).toFixed(2)}.`, {
        status: 400,
      });
    }
    portfolio.cashCents -= cost;
    if (target) {
      const totalQty = target.qty + quantity;
      target.avgCostCents = Math.round((target.avgCostCents * target.qty + gross) / totalQty);
      target.qty = totalQty;
    } else {
      nextPositions.push({
        symbol: cleanSymbol,
        qty: quantity,
        avgCostCents: priceCents,
        openedAt: new Date().toISOString(),
      });
    }
  } else {
    if (!target || target.qty < quantity) {
      throw new FinanceError(`Cannot sell ${quantity} ${cleanSymbol}: position holds ${target ? target.qty : 0}.`);
    }
    const proceeds = gross - fee;
    portfolio.cashCents += proceeds;
    target.qty -= quantity;
  }

  const cleanedPositions = nextPositions.filter((position) => position.qty > 0.0000001);
  return {
    portfolio,
    positions: cleanedPositions,
    trade: {
      side,
      symbol: cleanSymbol,
      qty: quantity,
      priceCents,
      feeCents: fee,
      grossCents: gross,
      cashAfterCents: portfolio.cashCents,
      priceSource,
      note,
      simulated: true,
    },
  };
}

/**
 * Mark-to-market valuation.
 * @param {{ cashCents: number, currency: string }} portfolio
 * @param {object[]} positions
 * @param {Record<string, {priceCents: number, source: string, asOf?: string}>} priceMap
 */
export function valuePortfolio(portfolio, positions, priceMap = {}) {
  const holdings = positions.map((position) => {
    const quote = priceMap[position.symbol] || null;
    const priceCents = quote ? quote.priceCents : position.avgCostCents;
    const source = quote ? quote.source : 'cost-basis-fallback';
    const marketValueCents = Math.round(priceCents * position.qty);
    const costBasisCents = Math.round(position.avgCostCents * position.qty);
    return {
      symbol: position.symbol,
      qty: position.qty,
      avgCostCents: position.avgCostCents,
      priceCents,
      priceSource: source,
      asOf: quote?.asOf || null,
      marketValueCents,
      costBasisCents,
      unrealisedCents: marketValueCents - costBasisCents,
      unrealisedPct: costBasisCents ? (marketValueCents - costBasisCents) / costBasisCents : 0,
    };
  });
  const holdingsValue = holdings.reduce((sum, holding) => sum + holding.marketValueCents, 0);
  const costBasis = holdings.reduce((sum, holding) => sum + holding.costBasisCents, 0);
  const totalValue = portfolio.cashCents + holdingsValue;
  const unrealised = holdingsValue - costBasis;

  const weights = holdings.map((holding) => ({
    symbol: holding.symbol,
    weight: totalValue ? holding.marketValueCents / totalValue : 0,
  }));
  const hhi = weights.reduce((sum, entry) => sum + entry.weight ** 2, 0);
  const cashWeight = totalValue ? portfolio.cashCents / totalValue : 1;

  return {
    cashCents: portfolio.cashCents,
    holdingsValueCents: holdingsValue,
    totalValueCents: totalValue,
    costBasisCents: costBasis,
    unrealisedCents: unrealised,
    unrealisedPct: costBasis ? unrealised / costBasis : 0,
    holdings: holdings.sort((a, b) => b.marketValueCents - a.marketValueCents),
    weights: weights.sort((a, b) => b.weight - a.weight),
    concentration: {
      hhi: Number(hhi.toFixed(4)),
      positions: holdings.length,
      largestWeight: weights.length ? Number(Math.max(...weights.map((w) => w.weight)).toFixed(4)) : 0,
      cashWeight: Number(cashWeight.toFixed(4)),
      label: hhi > 0.4 ? 'highly concentrated' : hhi > 0.2 ? 'moderately concentrated' : 'diversified',
    },
    pricesFromMarketProvider: holdings.some((holding) => holding.priceSource === 'market-provider'),
  };
}

/** Deterministic scenario analysis — arithmetic, not a forecast. */
export function scenarioAnalysis(valuation) {
  const scenarios = [
    { id: 'adverse', label: 'Adverse market (−20%)', shock: -0.2 },
    { id: 'neutral', label: 'Neutral market (0%)', shock: 0 },
    { id: 'favourable', label: 'Favourable market (+20%)', shock: 0.2 },
  ].map((scenario) => {
    const holdingsValue = Math.round(valuation.holdingsValueCents * (1 + scenario.shock));
    const total = holdingsValue + valuation.cashCents;
    return {
      ...scenario,
      totalValueCents: total,
      changeCents: total - valuation.totalValueCents,
      changePct: valuation.totalValueCents ? (total - valuation.totalValueCents) / valuation.totalValueCents : 0,
    };
  });
  return {
    scenarios,
    notes: [
      'These figures are arithmetic applied to your current holdings, not predictions.',
      'Investments can lose value. Past performance does not indicate future results.',
      'Fees, taxes and currency movements are not modelled here.',
    ],
  };
}

/** Optional real quote lookup through an official market-data API. */
export async function fetchQuote(symbol) {
  const cap = capabilities().market;
  if (!cap.configured) {
    return {
      configured: false,
      symbol,
      reason: cap.reason,
      requiredEnv: cap.requiredEnv,
    };
  }
  const clean = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) throw new FinanceError('Invalid symbol.');
  try {
    if (config.market.provider === 'alphavantage') {
      const url = new URL('https://www.alphavantage.co/query');
      url.searchParams.set('function', 'GLOBAL_QUOTE');
      url.searchParams.set('symbol', clean);
      url.searchParams.set('apikey', config.market.key);
      const response = await fetch(url, { signal: AbortSignal.timeout(config.market.timeoutMs) });
      const json = await response.json();
      const quote = json?.['Global Quote'];
      const price = Number(quote?.['05. price']);
      if (!Number.isFinite(price) || price <= 0) throw new FinanceError(`No quote returned for ${clean}.`, { status: 404 });
      return {
        configured: true,
        symbol: clean,
        priceCents: Math.round(price * 100),
        currency: 'USD',
        source: 'alphavantage',
        asOf: quote?.['07. latest trading day'] || new Date().toISOString(),
        delayed: true,
      };
    }
    const url = new URL('https://finnhub.io/api/v1/quote');
    url.searchParams.set('symbol', clean);
    url.searchParams.set('token', config.market.key);
    const response = await fetch(url, { signal: AbortSignal.timeout(config.market.timeoutMs) });
    const json = await response.json();
    const price = Number(json?.c);
    if (!Number.isFinite(price) || price <= 0) throw new FinanceError(`No quote returned for ${clean}.`, { status: 404 });
    return {
      configured: true,
      symbol: clean,
      priceCents: Math.round(price * 100),
      currency: 'USD',
      source: 'finnhub',
      asOf: json?.t ? new Date(json.t * 1000).toISOString() : new Date().toISOString(),
      delayed: true,
    };
  } catch (error) {
    if (error instanceof FinanceError) throw error;
    throw new FinanceError(`Market-data request failed: ${error.message}`, { status: 502 });
  }
}

export const FINANCE_LESSONS = [
  {
    id: 'investing-basics',
    title: 'What investing means',
    titleAr: 'ماذا يعني الاستثمار',
    summary: 'Investing is committing money to an asset in the expectation of a future return, accepting the risk that the value may fall.',
    summaryAr: 'الاستثمار هو تخصيص مال لأصل ما أملًا في عائد مستقبلي، مع تقبّل خطر انخفاض القيمة.',
    points: [
      'Return and risk are linked: higher expected return usually requires accepting more uncertainty.',
      'Investing differs from saving: savings aim at stability, investing accepts volatility.',
      'Nominal returns are not real returns; inflation reduces purchasing power.',
    ],
  },
  {
    id: 'shares',
    title: 'Shares and ownership',
    titleAr: 'الأسهم والملكية',
    summary: 'A share is a unit of ownership in a company. Shareholders may receive dividends and a claim on residual assets.',
    summaryAr: 'السهم وحدة ملكية في شركة، وقد يحصل حاملوه على توزيعات أرباح وحصة من الأصول المتبقية.',
    points: [
      'Share prices change because expectations about future cash flows and risk change.',
      'Dividends are not guaranteed and can be reduced or suspended.',
      'Shareholders rank behind creditors if a company is wound up.',
    ],
  },
  {
    id: 'etfs',
    title: 'Funds, ETFs and index funds',
    titleAr: 'الصناديق وصناديق المؤشرات',
    summary: 'A fund pools money from many investors. An index fund tracks a market index instead of picking individual securities.',
    summaryAr: 'الصندوق يجمع أموال مستثمرين كثر، وصندوق المؤشر يتبع مؤشر سوق بدل اختيار أوراق بعينها.',
    points: [
      'Diversification reduces company-specific risk but not overall market risk.',
      'Fund fees compound against the investor over long horizons.',
      'Tracking difference and tracking error describe how closely a fund follows its index.',
    ],
  },
  {
    id: 'risk-return',
    title: 'Risk, return and diversification',
    titleAr: 'الخطر والعائد والتنويع',
    summary: 'Diversification spreads exposure across assets so that a single failure does not dominate the outcome.',
    summaryAr: 'التنويع يوزّع التعرّض على أصول متعددة حتى لا يسيطر فشل واحد على النتيجة.',
    points: [
      'Concentration magnifies both gains and losses.',
      'Volatility measures how much a price moves, not whether an investment is suitable for you.',
      'Time horizon changes the probability of recovering from a drawdown.',
    ],
  },
  {
    id: 'compound',
    title: 'Compound growth',
    titleAr: 'النمو المركّب',
    summary: 'Compounding means returns are earned on previous returns as well as on the original amount.',
    summaryAr: 'التراكم المركّب يعني كسب عوائد على العوائد السابقة إضافة إلى أصل المبلغ.',
    points: [
      'Small differences in return become large differences over decades.',
      'Fees and taxes reduce the compounding base.',
      'Compounding works against borrowers as well as for investors.',
    ],
  },
  {
    id: 'financial-statements',
    title: 'Reading financial statements',
    titleAr: 'قراءة القوائم المالية',
    summary: 'Three statements matter: income statement, balance sheet and cash-flow statement.',
    summaryAr: 'ثلاث قوائم أساسية: قائمة الدخل، والميزانية العمومية، وقائمة التدفقات النقدية.',
    points: [
      'Profit is an accounting measure; cash flow shows liquidity.',
      'Debt levels determine how much a downturn hurts.',
      'Compare statements across years and against peers, not in isolation.',
    ],
  },
  {
    id: 'market-data',
    title: 'How market data works',
    titleAr: 'كيف تعمل بيانات السوق',
    summary: 'Quotes can be real-time, delayed or end-of-day. Every dataset has a source and a timestamp.',
    summaryAr: 'الأسعار قد تكون فورية أو متأخرة أو نهاية اليوم، ولكل بيانات مصدر ووقت تحديث.',
    points: [
      'Delayed data is not live data; the delay must be shown next to the price.',
      'Corporate actions such as splits and dividends change raw price history.',
      'Vendor coverage and licensing vary by exchange.',
    ],
  },
  {
    id: 'common-mistakes',
    title: 'Common financial mistakes',
    titleAr: 'أخطاء مالية شائعة',
    summary: 'Behavioural mistakes cost investors more than most market events.',
    summaryAr: 'الأخطاء السلوكية تكلّف المستثمرين أكثر من معظم أحداث السوق.',
    points: [
      'Investing money that will be needed soon.',
      'Concentrating in one company or one sector.',
      'Ignoring fees, taxes and inflation.',
      'Treating a forecast as a certainty.',
    ],
  },
];
