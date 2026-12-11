import { describe, expect, it } from 'vitest';
import { coerceInvoice } from '../lib/coerce';
import { sniffMimeType } from '../lib/extract';
import { isAmbiguousNumericDate, isIsoDate, lookalikeKey, vendorKey } from '../lib/normalize';

describe('normalize', () => {
  it('vendorKey ignores case, punctuation and company suffixes', () => {
    expect(vendorKey('Smith & Sons (Builders) Ltd.')).toBe(vendorKey('SMITH AND SONS BUILDERS LIMITED'));
  });

  it('lookalikeKey keeps genuinely different numbers apart', () => {
    expect(lookalikeKey('INV-2041')).not.toBe(lookalikeKey('INV-2042'));
    expect(lookalikeKey('INV-1001')).not.toBe(lookalikeKey('INV-101'));
  });

  it('isIsoDate rejects dates that do not exist', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('28/02/2026')).toBe(false);
  });

  it('isAmbiguousNumericDate only fires when both readings are valid and different', () => {
    expect(isAmbiguousNumericDate('03/04/2026')).toBe(true);
    expect(isAmbiguousNumericDate('3-4-26')).toBe(true);
    expect(isAmbiguousNumericDate('13/04/2026')).toBe(false);
    expect(isAmbiguousNumericDate('04/04/2026')).toBe(false);
    expect(isAmbiguousNumericDate('3 April 2026')).toBe(false);
  });
});

describe('coerceInvoice treats the AI reply as untrusted input', () => {
  it('survives a reply that is not an object', () => {
    const invoice = coerceInvoice('not json at all');
    expect(invoice.document_type).toBe('other');
    expect(invoice.line_items).toEqual([]);
    expect(invoice.total).toBeNull();
  });

  it('nulls out malformed values instead of passing them on', () => {
    const invoice = coerceInvoice({
      document_type: 'invoice',
      invoice_date: '31/12/2026',
      due_date: '2026-02-30',
      total: 'about 400',
      currency: 'pounds',
      line_items: 'none',
      legibility: 'excellent',
    });
    expect(invoice.invoice_date).toBeNull();
    expect(invoice.due_date).toBeNull();
    expect(invoice.total).toBeNull();
    expect(invoice.currency).toBeNull();
    expect(invoice.line_items).toEqual([]);
    expect(invoice.legibility).toBe('partly_unclear');
  });

  it('accepts numbers sent as unambiguous text, and refuses ambiguous separators', () => {
    expect(coerceInvoice({ total: '£1,234.56' }).total).toBe(1234.56);
    expect(coerceInvoice({ total: '377.98' }).total).toBe(377.98);
    expect(coerceInvoice({ total: '1.234,56' }).total).toBeNull();
  });
});

describe('sniffMimeType', () => {
  it('recognises files by their first bytes and rejects everything else', () => {
    expect(sniffMimeType(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf');
    expect(sniffMimeType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(sniffMimeType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffMimeType(new TextEncoder().encode('MZ this is an exe'))).toBeNull();
    expect(sniffMimeType(new TextEncoder().encode('<html>'))).toBeNull();
  });
});
