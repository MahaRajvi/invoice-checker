import type { LedgerEntry } from './types';

// Browser-only storage of approved invoices. A demo stand-in for the council's payment system:
// it is per browser, so two clerks on two machines would not see each other's approvals.

const STORAGE_KEY = 'invoice-checker.ledger.v1';
const CHANGE_EVENT = 'invoice-checker-ledger-changed';

/** The three functions below plug into React's useSyncExternalStore. */
export function subscribeToLedger(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function ledgerSnapshot(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

export function serverLedgerSnapshot(): string {
  return '[]';
}

export function parseLedger(snapshot: string): LedgerEntry[] {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    return Array.isArray(parsed) ? (parsed as LedgerEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLedger(entries: LedgerEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage can be full or disabled; nothing more can be done from here.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // A cell that starts with = + - or @ is run as a formula by Excel. Vendor names come from
  // untrusted documents, so they are neutralised before export.
  const cell = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

export function ledgerToCsv(entries: LedgerEntry[]): string {
  const header = ['vendor_name', 'invoice_number', 'invoice_date', 'total', 'currency', 'approved_at', 'verdict_at_approval', 'clerk_edited_fields', 'file_name'];
  const rows = entries.map((e) =>
    [e.vendor_name, e.invoice_number, e.invoice_date, e.total, e.currency, e.approved_at, e.verdict_at_approval, e.clerk_edited_fields.join(' '), e.file_name]
      .map(csvCell)
      .join(','));
  return [header.join(','), ...rows].join('\r\n');
}
