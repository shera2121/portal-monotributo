/**
 * Helper único y determinístico de fechas y períodos en zona horaria oficial
 * de Argentina (`America/Argentina/Buenos_Aires`, UTC-3).
 *
 * Evita desfasajes de +1 día / cambio de mes entre las 21:00 y 23:59 hora AR
 * cuando Postgres devuelve `TIMESTAMPTZ` en UTC o al usar `toISOString()`.
 */

export const AR_TIMEZONE = 'America/Argentina/Buenos_Aires';

const MESES_ES_TITULO = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

function toValidDate(input) {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const s = String(input).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T12:00:00Z`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function getArParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: AR_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
  const rawHour = get('hour');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: rawHour === '24' ? '00' : rawHour,
    minute: get('minute'),
    second: get('second')
  };
}

/**
 * Devuelve `YYYY-MM-DD` en hora Argentina (UTC-3).
 * Ej.: `2027-01-01T01:30:00Z` -> `'2026-12-31'`.
 */
export function toArDateIso(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const dt = toValidDate(input) ?? new Date();
  const p = getArParts(dt);
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Devuelve `HH:mm` en hora Argentina (UTC-3).
 */
export function toArTimeHm(input = new Date()) {
  const dt = toValidDate(input) ?? new Date();
  const p = getArParts(dt);
  return `${p.hour}:${p.minute}`;
}

/**
 * Devuelve `YYYY-MM` en hora Argentina (UTC-3).
 */
export function toArYearMonth(input = new Date()) {
  if (typeof input === 'string') {
    const s = input.trim();
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return s;
    const mmYyyy = s.match(/^(0?[1-9]|1[0-2])[/-](\d{4})$/);
    if (mmYyyy) return `${mmYyyy[2]}-${mmYyyy[1].padStart(2, '0')}`;
  }
  return toArDateIso(input).slice(0, 7);
}

/**
 * Devuelve `MM/YYYY` en hora Argentina (UTC-3).
 */
export function toArMmYyyy(input = new Date()) {
  const ym = toArYearMonth(input);
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[2]}/${m[1]}` : ym;
}

/**
 * Formatea `YYYY-MM` o `MM/YYYY` a texto humano: `Enero 2027 (01/2027)`.
 */
export function formatArMonthLabel(periodoRaw) {
  const ym = toArYearMonth(periodoRaw);
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return String(periodoRaw || '');
  const idx = Number.parseInt(m[2], 10) - 1;
  const mesNombre = MESES_ES_TITULO[idx] || m[2];
  return `${mesNombre} ${m[1]} (${m[2]}/${m[1]})`;
}
