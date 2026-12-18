/**
 * Kitchen-friendly serving size parsing & ingredient scaling.
 * Scales ingredient quantities cleanly (halve, double, triple, 1-24)
 * while leaving prep time and cook time untouched.
 */

export function parseBaseServings(servingsStr) {
  if (!servingsStr) return 2;
  const match = String(servingsStr).match(/(\d+(?:\.\d+)?)/);
  if (!match) return 2;
  const val = Math.round(parseFloat(match[1]));
  return Math.max(1, Math.min(24, val || 2));
}

function normalizeUnicodeFractions(str) {
  const map = {
    '⅛': '1/8',
    '¼': '1/4',
    '⅓': '1/3',
    '⅜': '3/8',
    '½': '1/2',
    '⅝': '5/8',
    '⅔': '2/3',
    '¾': '3/4',
    '⅞': '7/8',
  };
  return String(str || '').replace(/(\d)?([⅛¼⅓⅜½⅝⅔¾⅞])/g, (_, whole, frac) =>
    whole ? `${whole} ${map[frac]}` : map[frac]
  );
}

export function parseNumericToken(token) {
  const trimmed = normalizeUnicodeFractions(token).trim();
  if (trimmed.includes(' ')) {
    const parts = trimmed.split(/\s+/);
    if (parts.length === 2 && parts[1].includes('/')) {
      const whole = parseFloat(parts[0]);
      const [num, den] = parts[1].split('/').map(parseFloat);
      if (!isNaN(whole) && !isNaN(num) && !isNaN(den) && den !== 0) {
        return whole + num / den;
      }
    }
  }
  if (trimmed.includes('/')) {
    const [num, den] = trimmed.split('/').map(parseFloat);
    if (!isNaN(num) && !isNaN(den) && den !== 0) {
      return num / den;
    }
  }
  const num = parseFloat(trimmed);
  return isNaN(num) ? null : num;
}

export function formatKitchenNumber(value) {
  if (value <= 0) return '0';
  const whole = Math.floor(value);
  const rem = value - whole;
  const fractions = [
    { val: 0, str: '' },
    { val: 1 / 8, str: '⅛' },
    { val: 1 / 4, str: '¼' },
    { val: 1 / 3, str: '⅓' },
    { val: 3 / 8, str: '⅜' },
    { val: 1 / 2, str: '½' },
    { val: 5 / 8, str: '⅝' },
    { val: 2 / 3, str: '⅔' },
    { val: 3 / 4, str: '¾' },
    { val: 7 / 8, str: '⅞' },
    { val: 1, str: '' },
  ];
  let best = fractions[0];
  let minDiff = Infinity;
  for (const f of fractions) {
    const diff = Math.abs(rem - f.val);
    if (diff < minDiff) {
      minDiff = diff;
      best = f;
    }
  }
  if (minDiff <= 0.045) {
    if (best.val === 1) return String(whole + 1);
    if (best.val === 0) return whole > 0 ? String(whole) : '0';
    return whole > 0 ? `${whole} ${best.str}` : best.str;
  }
  return parseFloat(value.toFixed(2)).toString();
}

export function scaleAmount(amountStr, factor) {
  if (!amountStr || factor === 1) return amountStr;
  const normalized = normalizeUnicodeFractions(amountStr);
  const numPattern = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)';
  const rangeRegex = new RegExp(`^(${numPattern})(\\s*(?:[-–]|to)\\s*)(${numPattern})`, 'i');
  const singleRegex = new RegExp(`^(${numPattern})`);

  const rangeMatch = normalized.match(rangeRegex);
  if (rangeMatch) {
    const v1 = parseNumericToken(rangeMatch[1]);
    const v2 = parseNumericToken(rangeMatch[3]);
    if (v1 !== null && v2 !== null) {
      return `${formatKitchenNumber(v1 * factor)}${rangeMatch[2]}${formatKitchenNumber(v2 * factor)}${normalized.slice(rangeMatch[0].length)}`;
    }
  }
  return normalized.replace(singleRegex, (match) => {
    const val = parseNumericToken(match);
    return val === null ? match : formatKitchenNumber(val * factor);
  });
}

export function parseIngredientLine(raw) {
  const clean = String(raw || '')
    .replace(/^[-•*▪︎▫︎]\s*/, '')
    .trim();
  const normalized = normalizeUnicodeFractions(clean);
  const regex =
    /^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*(?:fl\.?\s*oz|tbsp|tablespoons?|tsp|teaspoons?|cups?|g|grams?|kg|ml|l|liters?|litres?|oz|ounces?|lb|lbs|pounds?|pt|pints?|qt|quarts?|gal|gallons?|inch(?:es)?|cloves?|slices?|cans?|bunches?|sprigs?|stalks?|heads?|pieces?|pinch(?:es)?|dash(?:es)?|handfuls?)?\.?)\s+(.+)$/i;
  const match = normalized.match(regex);
  if (match) {
    return { amount: match[1].trim(), item: match[2].trim() };
  }
  return { amount: '', item: clean };
}

function roundMetric(val, step = 5) {
  if (val >= 1000) return Math.round(val / 10) * 10;
  if (val >= 50) return Math.round(val / step) * step;
  if (val >= 10) return Math.round(val);
  return parseFloat(val.toFixed(1));
}

function formatWeightGrams(grams) {
  const g = roundMetric(grams, 5);
  if (g >= 1000) return `${parseFloat((g / 1000).toFixed(2))}kg`;
  return `${g}g`;
}

function formatVolumeMl(ml) {
  const m = roundMetric(ml, 5);
  if (m >= 1000) return `${parseFloat((m / 1000).toFixed(2))}L`;
  return `${m}ml`;
}

/**
 * Append clean metric equivalent in brackets whenever an ingredient amount uses imperial units
 * (lb/lbs/pounds, oz/ounces, fl oz, cups, pints, quarts, gallons, inches).
 * Works automatically on already-scaled quantities and skips if metric is already present!
 */
export function formatAmountWithMetric(amountStr) {
  const str = String(amountStr || '').trim();
  if (!str) return '';
  // Skip if metric is already shown in brackets
  if (/\([^)]*(?:g|kg|ml|l|cm)\b[^)]*\)/i.test(str)) return str;

  const numPattern = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)';
  const normalized = normalizeUnicodeFractions(str);
  const unitRegex = new RegExp(
    `^(${numPattern})(?:\\s*[-–to]+\\s*(${numPattern}))?\\s*(fl\\.?\\s*oz|pounds?|lbs?|ounces?|oz|cups?|pints?|pts?|quarts?|qts?|gallons?|gal|inches|inch)\\.?\\b`,
    'i'
  );
  const m = normalized.match(unitRegex);
  if (!m) return str;

  const v1 = parseNumericToken(m[1]);
  const v2 = m[2] ? parseNumericToken(m[2]) : null;
  if (v1 === null || v1 <= 0) return str;

  const unit = m[3].toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const convert = (val) => {
    if (unit === 'lb' || unit === 'lbs' || unit === 'pound' || unit === 'pounds') {
      return formatWeightGrams(val * 453.592);
    }
    if (unit === 'fl oz') {
      return formatVolumeMl(val * 29.5735);
    }
    if (unit === 'oz' || unit === 'ounce' || unit === 'ounces') {
      return formatWeightGrams(val * 28.3495);
    }
    if (unit === 'cup' || unit === 'cups') {
      return formatVolumeMl(val * 240);
    }
    if (unit === 'pt' || unit === 'pts' || unit === 'pint' || unit === 'pints') {
      return formatVolumeMl(val * 473.176);
    }
    if (unit === 'qt' || unit === 'qts' || unit === 'quart' || unit === 'quarts') {
      return formatVolumeMl(val * 946.353);
    }
    if (unit === 'gal' || unit === 'gallon' || unit === 'gallons') {
      return formatVolumeMl(val * 3785.41);
    }
    if (unit === 'inch' || unit === 'inches') {
      return `${parseFloat((val * 2.54).toFixed(1))}cm`;
    }
    return '';
  };

  const c1 = convert(v1);
  if (!c1) return str;
  const metricText = v2 !== null && v2 > 0 ? `${c1}–${convert(v2)}` : c1;
  return `${str} (${metricText})`;
}

/**
 * Also convert Fahrenheit temps and inline imperial weights inside cooking steps into metric brackets!
 * e.g. "Preheat oven to 375°F" -> "Preheat oven to 375°F (190°C)"
 */
export function formatTextWithMetric(text) {
  let out = String(text || '');
  // Convert Fahrenheit temperatures (e.g. 350°F, 400 F, 375° F) unless followed by (°C)
  out = out.replace(/(\b\d{2,3})\s*°?\s*F\b(?!\s*\([^)]*°?C)/g, (match, degStr) => {
    const f = parseInt(degStr, 10);
    if (isNaN(f) || f < 60 || f > 600) return match;
    const c = Math.round(((f - 32) * 5) / 9 / 5) * 5;
    return `${f}°F (${c}°C)`;
  });
  return out;
}
