import type { Invoice, LedgerEntry, ReviewContext } from '../lib/types';

/** A clean invoice where everything adds up. Tests change one thing at a time from here. */
export function cleanInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    document_type: 'invoice',
    vendor_name: 'Northgate Office Supplies Ltd',
    vendor_tax_id: 'GB 123 4567 89',
    invoice_number: 'INV-2041',
    invoice_date: '2026-11-20',
    due_date: '2026-12-20',
    po_number: 'PO-7781',
    currency: 'GBP',
    line_items: [
      { description: 'A4 paper, box of 5 reams', quantity: 10, unit_price: 18.5, amount: 185 },
      { description: 'Toner cartridge', quantity: 2, unit_price: 64.99, amount: 129.98 },
    ],
    subtotal: 314.98,
    tax_amount: 63,
    tax_rate_percent: 20,
    other_charges: null,
    discount: null,
    total: 377.98,
    as_printed: {
      invoice_number: 'INV-2041',
      invoice_date: '20 November 2026',
      due_date: '20 December 2026',
      total: '£377.98',
    },
    legibility: 'clear',
    unclear_fields: [],
    notes: null,
    ...overrides,
  };
}

export function ledgerEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: 'entry-1',
    file_hash: 'hash-of-first-file',
    file_name: 'northgate-2041.pdf',
    vendor_name: 'Northgate Office Supplies Ltd',
    invoice_number: 'INV-2041',
    invoice_date: '2026-11-20',
    total: 377.98,
    currency: 'GBP',
    approved_at: '2026-11-25T10:00:00.000Z',
    verdict_at_approval: 'ready',
    clerk_edited_fields: [],
    ...overrides,
  };
}

export function context(overrides: Partial<ReviewContext> = {}): ReviewContext {
  return { ledger: [], fileHash: 'hash-of-this-file', today: '2026-12-11', ...overrides };
}
