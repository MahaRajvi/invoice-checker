// Small pure helpers for comparing values that are written differently but mean the same thing.

const COMPANY_SUFFIXES = new Set([
  'ltd', 'limited', 'inc', 'incorporated', 'llc', 'llp', 'plc', 'co', 'corp', 'corporation',
  'company', 'gmbh', 'pvt', 'private', 'the',
]);

/** "Northgate Supplies Ltd." and "NORTHGATE SUPPLIES LIMITED" give the same key. */
export function vendorKey(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !COMPANY_SUFFIXES.has(word))
    .join(' ');
}

/** "INV-2041", "inv 2041" and "INV/2041" give the same key. */
export function invoiceNumberKey(value: string | null | undefined): string {
  if (!value) return '';
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, '');
}

const LOOKALIKES: Record<string, string> = { O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' };

/**
 * A looser key for scans, where O/0 and I/1 get confused and leading zeros get dropped.
 * A match on this key is only ever a "possible duplicate" warning.
 */
export function lookalikeKey(value: string | null | undefined): string {
  const exact = invoiceNumberKey(value);
  const digitsOnly = exact.replace(/[OILSBZ]/g, (ch) => LOOKALIKES[ch]);
  return digitsOnly.replace(/(^|[^0-9])0+(?=[0-9])/g, '$1');
}

/** Money is compared in whole pence/cents so 0.1 + 0.2 never causes a false alarm. */
export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function centsDiffer(a: number, b: number, toleranceCents: number): boolean {
  return Math.abs(toCents(a) - toCents(b)) > toleranceCents;
}

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const ms = Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * True when a printed date such as 03/04/2026 could be read day-first or month-first.
 * 13/04/2026 is not ambiguous (there is no 13th month); 04/04/2026 is not either (same both ways).
 */
export function isAmbiguousNumericDate(printed: string | null | undefined): boolean {
  if (!printed) return false;
  const match = printed.trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  return first >= 1 && first <= 12 && second >= 1 && second <= 12 && first !== second;
}

export function formatMoney(value: number | null, currency: string | null): string {
  if (value === null) return '—';
  const amount = value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${amount}` : amount;
}
