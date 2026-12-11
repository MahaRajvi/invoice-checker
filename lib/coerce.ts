import { isIsoDate } from './normalize';
import type { Invoice, LineItem } from './types';

/**
 * The AI's reply is untrusted input, like anything else that arrives over a network.
 * This turns whatever came back into a well-formed Invoice, replacing anything
 * malformed with null so the checks report it as missing instead of crashing.
 */

const MAX_LINE_ITEMS = 500;

function text(value: unknown, maxLength = 300): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}

function money(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  // The AI is asked for plain numbers. If it sends text anyway, accept only unambiguous forms;
  // "1.234,56" is rejected here on purpose, because guessing the separator could be out by 1000x.
  const cleaned = value.replace(/[\s£$€]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return Number(cleaned.replace(/,/g, ''));
  return null;
}

function isoDate(value: unknown): string | null {
  const candidate = text(value, 10);
  return isIsoDate(candidate) ? candidate : null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function lineItem(value: unknown): LineItem {
  const raw = record(value);
  return {
    description: text(raw.description),
    quantity: money(raw.quantity),
    unit_price: money(raw.unit_price),
    amount: money(raw.amount),
  };
}

export function coerceInvoice(input: unknown): Invoice {
  const raw = record(input);
  const printed = record(raw.as_printed);
  const documentType = raw.document_type;
  const legibility = raw.legibility;
  const currency = text(raw.currency)?.toUpperCase() ?? null;
  return {
    document_type: documentType === 'invoice' || documentType === 'credit_note' ? documentType : 'other',
    vendor_name: text(raw.vendor_name),
    vendor_tax_id: text(raw.vendor_tax_id, 40),
    invoice_number: text(raw.invoice_number, 60),
    invoice_date: isoDate(raw.invoice_date),
    due_date: isoDate(raw.due_date),
    po_number: text(raw.po_number, 60),
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    line_items: Array.isArray(raw.line_items) ? raw.line_items.slice(0, MAX_LINE_ITEMS).map(lineItem) : [],
    subtotal: money(raw.subtotal),
    tax_amount: money(raw.tax_amount),
    tax_rate_percent: money(raw.tax_rate_percent),
    other_charges: money(raw.other_charges),
    discount: money(raw.discount),
    total: money(raw.total),
    as_printed: {
      invoice_number: text(printed.invoice_number, 60),
      invoice_date: text(printed.invoice_date, 40),
      due_date: text(printed.due_date, 40),
      total: text(printed.total, 40),
    },
    // Anything other than an explicit "clear" is treated as unclear: doubt adds warnings, never removes them.
    legibility: legibility === 'clear' || legibility === 'poor' ? legibility : 'partly_unclear',
    unclear_fields: Array.isArray(raw.unclear_fields)
      ? raw.unclear_fields.filter((f): f is string => typeof f === 'string').slice(0, 20)
      : [],
    notes: text(raw.notes, 500),
  };
}
