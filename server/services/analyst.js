/**
 * QORVEX AI — data analyst engine.
 *
 * Parses delimited data and computes real descriptive statistics, groupings,
 * correlations and trends. Every number returned here is computed from the
 * uploaded rows; nothing is estimated or invented.
 */

export class AnalysisError extends Error {
  constructor(message) {
    super(message);
    this.code = 'ANALYSIS_ERROR';
    this.status = 400;
  }
}

/** RFC 4180-ish parser handling quotes, escaped quotes and CRLF. */
export function parseDelimited(input, delimiter) {
  const text = String(input || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return { header: [], rows: [] };
  const detected = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === detected) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char === '\r') {
      /* skip */
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const cleaned = rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ''));
  if (!cleaned.length) return { header: [], rows: [] };
  const header = cleaned[0].map((cell, index) => String(cell).trim() || `column_${index + 1}`);
  const body = cleaned.slice(1).map((cells) => {
    const record = {};
    header.forEach((key, index) => {
      record[key] = cells[index] === undefined ? '' : String(cells[index]).trim();
    });
    return record;
  });
  return { header, rows: body, delimiter: detected };
}

export function detectDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const candidate of candidates) {
    const count = sample.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

const NUMBER_RE = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value ?? '').replace(/[,\s$€£%]/g, '');
  if (cleaned === '' || !NUMBER_RE.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isDateLike(value) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(value)) && !/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(String(value))) return false;
  return !Number.isNaN(Date.parse(String(value)));
}

export function inferColumnType(values) {
  const present = values.filter((value) => value !== '' && value !== null && value !== undefined);
  if (!present.length) return 'empty';
  const numeric = present.filter((value) => toNumber(value) !== null).length;
  if (numeric === present.length) return 'number';
  if (present.every(isDateLike)) return 'date';
  const unique = new Set(present).size;
  if (unique <= Math.max(2, Math.min(12, present.length * 0.4))) return 'category';
  return 'text';
}

export function mean(values) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function stdev(values) {
  if (values.length < 2) return null;
  const m = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  if (sorted[base + 1] !== undefined) return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  return sorted[base];
}

export function pearson(xs, ys) {
  const pairs = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => x !== null && y !== null);
  if (pairs.length < 3) return null;
  const mx = mean(pairs.map(([x]) => x));
  const my = mean(pairs.map(([, y]) => y));
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (const [x, y] of pairs) {
    num += (x - mx) * (y - my);
    dx += (x - mx) ** 2;
    dy += (y - my) ** 2;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

export function linearTrend(values) {
  const points = values.map((value, index) => [index, value]).filter(([, value]) => value !== null);
  if (points.length < 2) return null;
  const mx = mean(points.map(([x]) => x));
  const my = mean(points.map(([, y]) => y));
  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  const intercept = my - slope * mx;
  return { slope, intercept, direction: slope > 0 ? 'increasing' : slope < 0 ? 'decreasing' : 'flat' };
}

/** Full descriptive profile of a parsed dataset. */
export function profile({ header, rows }, { topValues = 5 } = {}) {
  const columns = header.map((name) => {
    const values = rows.map((row) => row[name] ?? '');
    const type = inferColumnType(values);
    const nonEmpty = values.filter((value) => value !== '');
    const base = {
      name,
      type,
      count: nonEmpty.length,
      missing: values.length - nonEmpty.length,
      missingRate: values.length ? (values.length - nonEmpty.length) / values.length : 0,
      distinct: new Set(nonEmpty).size,
    };
    if (type === 'number') {
      const numbers = nonEmpty.map(toNumber).filter((value) => value !== null);
      const trend = linearTrend(numbers);
      return {
        ...base,
        min: numbers.length ? Math.min(...numbers) : null,
        max: numbers.length ? Math.max(...numbers) : null,
        mean: mean(numbers),
        median: median(numbers),
        stdev: stdev(numbers),
        q1: quantile(numbers, 0.25),
        q3: quantile(numbers, 0.75),
        sum: numbers.reduce((sum, value) => sum + value, 0),
        trend: trend ? { slope: trend.slope, direction: trend.direction } : null,
      };
    }
    const counts = new Map();
    for (const value of nonEmpty) counts.set(value, (counts.get(value) || 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, topValues);
    return { ...base, topValues: top.map(([value, count]) => ({ value, count })) };
  });

  const numericColumns = columns.filter((column) => column.type === 'number');
  const correlations = [];
  for (let i = 0; i < numericColumns.length; i += 1) {
    for (let j = i + 1; j < numericColumns.length; j += 1) {
      const a = numericColumns[i].name;
      const b = numericColumns[j].name;
      const value = pearson(rows.map((row) => toNumber(row[a])), rows.map((row) => toNumber(row[b])));
      if (value !== null) correlations.push({ a, b, r: Number(value.toFixed(4)), strength: Math.abs(value) > 0.7 ? 'strong' : Math.abs(value) > 0.4 ? 'moderate' : 'weak' });
    }
  }
  return {
    rowCount: rows.length,
    columnCount: header.length,
    columns,
    correlations: correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 8),
  };
}

export function aggregate({ header, rows }, { groupBy, metric, operation = 'sum', limit = 12 }) {
  if (!header.includes(groupBy)) throw new AnalysisError(`Unknown group column "${groupBy}".`);
  if (!header.includes(metric)) throw new AnalysisError(`Unknown metric column "${metric}".`);
  const buckets = new Map();
  for (const row of rows) {
    const key = row[groupBy] || '(blank)';
    const value = toNumber(row[metric]);
    if (value === null) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(value);
  }
  const reducer = {
    sum: (values) => values.reduce((sum, value) => sum + value, 0),
    mean: (values) => mean(values),
    count: (values) => values.length,
    min: (values) => Math.min(...values),
    max: (values) => Math.max(...values),
  }[operation];
  if (!reducer) throw new AnalysisError(`Unsupported operation "${operation}". Use sum, mean, count, min or max.`);
  const result = [...buckets.entries()]
    .map(([key, values]) => ({ key, value: reducer(values), n: values.length }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
  return { groupBy, metric, operation, rows: result };
}

export function filterRows({ rows }, { column, operator = 'contains', value = '' }) {
  if (!rows.length) return [];
  const sample = rows[0];
  if (!(column in sample)) throw new AnalysisError(`Unknown filter column "${column}".`);
  const needle = String(value).toLowerCase();
  return rows.filter((row) => {
    const cell = String(row[column] ?? '');
    const numeric = toNumber(cell);
    const target = toNumber(needle);
    switch (operator) {
      case 'equals':
        return cell.toLowerCase() === needle;
      case 'contains':
        return cell.toLowerCase().includes(needle);
      case 'gt':
        return numeric !== null && target !== null && numeric > target;
      case 'gte':
        return numeric !== null && target !== null && numeric >= target;
      case 'lt':
        return numeric !== null && target !== null && numeric < target;
      case 'lte':
        return numeric !== null && target !== null && numeric <= target;
      default:
        throw new AnalysisError(`Unsupported operator "${operator}".`);
    }
  });
}

/** Chart-ready series for the UI (first N rows of a chosen metric). */
export function series({ rows }, { column, limit = 24 }) {
  const values = rows.map((row) => ({ label: String(row[Object.keys(row)[0]] ?? ''), value: toNumber(row[column]) }));
  return values.filter((point) => point.value !== null).slice(0, limit);
}
