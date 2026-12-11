// Shared data shapes. Everything else in the app is built around these.

export interface LineItem {
  description: string | null;
  quantity: number | null;
  unit_price: number | null;
  amount: number | null;
}

/** What the AI reads off the page. Every value is "as printed"; nothing is calculated by the AI. */
export interface Invoice {
  document_type: 'invoice' | 'credit_note' | 'other';
  vendor_name: string | null;
  vendor_tax_id: string | null;
  invoice_number: string | null;
  /** ISO yyyy-mm-dd */
  invoice_date: string | null;
  /** ISO yyyy-mm-dd */
  due_date: string | null;
  po_number: string | null;
  /** ISO 4217 code, e.g. GBP */
  currency: string | null;
  line_items: LineItem[];
  subtotal: number | null;
  tax_amount: number | null;
  tax_rate_percent: number | null;
  /** Delivery, carriage and similar charges added to the total. */
  other_charges: number | null;
  /** A positive number that is subtracted from the total. */
  discount: number | null;
  total: number | null;
  /** The exact characters on the page, so a clerk can compare them with the interpreted value. */
  as_printed: {
    invoice_number: string | null;
    invoice_date: string | null;
    due_date: string | null;
    total: string | null;
  };
  legibility: 'clear' | 'partly_unclear' | 'poor';
  /** Field names the AI said it struggled to read. Only ever used to add warnings, never to remove them. */
  unclear_fields: string[];
  notes: string | null;
}

export const FIELD_KEYS = [
  'document',
  'vendor_name',
  'vendor_tax_id',
  'invoice_number',
  'invoice_date',
  'due_date',
  'po_number',
  'currency',
  'line_items',
  'subtotal',
  'tax_amount',
  'other_charges',
  'discount',
  'total',
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export type Severity = 'pass' | 'warn' | 'fail';

/** One rule the code ran, and what it found. */
export interface Check {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  fields: FieldKey[];
}

export type Verdict = 'ready' | 'review' | 'blocked';

/** 'unchecked' means the value was read but no rule can confirm it. */
export type FieldStatus = Severity | 'unchecked';

export interface Review {
  verdict: Verdict;
  checks: Check[];
  fieldStatus: Record<FieldKey, FieldStatus>;
}

/** An invoice a clerk has already approved. Used to catch duplicates. */
export interface LedgerEntry {
  id: string;
  file_hash: string;
  file_name: string;
  vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  total: number | null;
  currency: string | null;
  approved_at: string;
  verdict_at_approval: Verdict;
  clerk_edited_fields: string[];
}

export interface ReviewContext {
  ledger: LedgerEntry[];
  fileHash: string | null;
  /** ISO yyyy-mm-dd. Passed in so the rules are testable. */
  today: string;
  /** 'image' for a scan or photo. Known from the file itself, so it does not depend on the AI's honesty. */
  sourceKind?: 'pdf' | 'image';
  /** Fields the clerk has typed over. Any edit means the result is no longer purely what was read. */
  editedFields?: string[];
}
