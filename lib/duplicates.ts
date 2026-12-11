import { invoiceNumberKey, lookalikeKey, toCents, vendorKey, formatMoney } from './normalize';
import type { Check, Invoice, LedgerEntry } from './types';

/**
 * Compares one invoice with everything already approved.
 * This is the rule that would have stopped last month's double payment.
 */
export function findDuplicates(invoice: Invoice, fileHash: string | null, ledger: LedgerEntry[]): Check[] {
  const checks: Check[] = [];
  const vendor = vendorKey(invoice.vendor_name);
  const number = invoiceNumberKey(invoice.invoice_number);
  const loose = lookalikeKey(invoice.invoice_number);

  for (const entry of ledger) {
    const when = entry.approved_at.slice(0, 10);
    const sameVendor = vendor !== '' && vendor === vendorKey(entry.vendor_name);
    const entryNumber = invoiceNumberKey(entry.invoice_number);
    const sameNumber = number !== '' && number === entryNumber;
    const sameTotal =
      invoice.total !== null && entry.total !== null && toCents(invoice.total) === toCents(entry.total);

    if (fileHash && entry.file_hash === fileHash) {
      checks.push({
        id: 'duplicate.same_file',
        severity: 'fail',
        title: 'This exact file was already approved',
        detail: `"${entry.file_name}" was approved on ${when}. Paying it again would be a double payment.`,
        fields: ['document', 'invoice_number'],
      });
    } else if (sameVendor && sameNumber) {
      checks.push({
        id: 'duplicate.same_vendor_and_number',
        severity: 'fail',
        title: 'Duplicate invoice number for this vendor',
        detail: `Invoice ${entry.invoice_number} from ${entry.vendor_name} was approved on ${when} (${formatMoney(entry.total, entry.currency)}).`,
        fields: ['invoice_number', 'vendor_name'],
      });
    } else if (sameVendor && loose !== '' && loose === lookalikeKey(entry.invoice_number)) {
      checks.push({
        id: 'duplicate.lookalike_number',
        severity: 'warn',
        title: 'Possible duplicate: invoice number looks like one already approved',
        detail: `This reads as "${invoice.invoice_number}"; "${entry.invoice_number}" from the same vendor was approved on ${when}. Letters and digits such as O/0 and I/1 are easily confused on scans.`,
        fields: ['invoice_number'],
      });
    } else if (sameVendor && sameTotal && invoice.invoice_date !== null && invoice.invoice_date === entry.invoice_date) {
      checks.push({
        id: 'duplicate.same_vendor_date_amount',
        severity: 'warn',
        title: 'Possible duplicate: same vendor, date and amount',
        detail: `Invoice ${entry.invoice_number ?? '(no number)'} approved on ${when} has the same vendor, date and total.`,
        fields: ['invoice_number', 'total', 'invoice_date'],
      });
    } else if (sameNumber && sameTotal && !sameVendor) {
      checks.push({
        id: 'duplicate.same_number_and_amount',
        severity: 'warn',
        title: 'Possible duplicate: same invoice number and amount under a different vendor name',
        detail: `Invoice ${entry.invoice_number} for the same total was approved on ${when} under "${entry.vendor_name}". The vendor name may have been read differently.`,
        fields: ['invoice_number', 'vendor_name'],
      });
    }
  }

  if (checks.length === 0 && number !== '' && vendor !== '') {
    checks.push({
      id: 'duplicate.none',
      severity: 'pass',
      title: 'Not a duplicate',
      detail:
        ledger.length === 0
          ? 'No invoices have been approved in this browser yet, so there was nothing to compare with.'
          : `No match among ${ledger.length} approved invoice${ledger.length === 1 ? '' : 's'}.`,
      fields: ['invoice_number'],
    });
  }
  return checks;
}
