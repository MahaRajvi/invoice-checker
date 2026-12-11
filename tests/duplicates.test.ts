import { describe, expect, it } from 'vitest';
import { findDuplicates } from '../lib/duplicates';
import { cleanInvoice, ledgerEntry } from './fixtures';

const only = (checks: ReturnType<typeof findDuplicates>) => checks.map((c) => `${c.severity}:${c.id}`);

describe('findDuplicates', () => {
  it('passes when nothing matches', () => {
    const ledger = [ledgerEntry({ invoice_number: 'INV-1999', total: 50, invoice_date: '2026-10-01' })];
    expect(only(findDuplicates(cleanInvoice(), 'new-hash', ledger))).toEqual(['pass:duplicate.none']);
  });

  it('says so when the ledger is empty, instead of implying a real comparison', () => {
    const [check] = findDuplicates(cleanInvoice(), 'new-hash', []);
    expect(check.severity).toBe('pass');
    expect(check.detail).toContain('nothing to compare');
  });

  it('blocks the same file uploaded twice', () => {
    expect(only(findDuplicates(cleanInvoice(), 'hash-of-first-file', [ledgerEntry()]))).toEqual([
      'fail:duplicate.same_file',
    ]);
  });

  it('blocks the same invoice arriving as a different file (e.g. PDF, then a scan of the printout)', () => {
    expect(only(findDuplicates(cleanInvoice(), 'different-hash', [ledgerEntry()]))).toEqual([
      'fail:duplicate.same_vendor_and_number',
    ]);
  });

  it('matches despite spacing, case, punctuation and Ltd/Limited', () => {
    const invoice = cleanInvoice({ vendor_name: 'NORTHGATE OFFICE SUPPLIES LIMITED.', invoice_number: 'inv 2041' });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual([
      'fail:duplicate.same_vendor_and_number',
    ]);
  });

  it('warns when the number differs only by O/0 or I/1 confusion', () => {
    const invoice = cleanInvoice({ invoice_number: 'INV-2O41' });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual([
      'warn:duplicate.lookalike_number',
    ]);
  });

  it('warns when the number differs only by leading zeros', () => {
    const invoice = cleanInvoice({ invoice_number: 'INV-002041' });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual([
      'warn:duplicate.lookalike_number',
    ]);
  });

  it('warns on same vendor, date and amount under a new number', () => {
    const invoice = cleanInvoice({ invoice_number: 'INV-2042' });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual([
      'warn:duplicate.same_vendor_date_amount',
    ]);
  });

  it('warns on same number and amount when the vendor name was read differently', () => {
    const invoice = cleanInvoice({ vendor_name: 'Northgate Supplies' });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual([
      'warn:duplicate.same_number_and_amount',
    ]);
  });

  it('does not match a different vendor that happens to reuse the number with a different amount', () => {
    const invoice = cleanInvoice({ vendor_name: 'Riverside Plumbing', total: 80 });
    expect(only(findDuplicates(invoice, 'different-hash', [ledgerEntry()]))).toEqual(['pass:duplicate.none']);
  });

  it('gives no "not a duplicate" pass when there is no invoice number to compare', () => {
    expect(findDuplicates(cleanInvoice({ invoice_number: null }), 'new-hash', [])).toEqual([]);
  });
});
