import { findDuplicates } from './duplicates';
import { centsDiffer, daysBetween, formatMoney, isAmbiguousNumericDate, isIsoDate } from './normalize';
import {
  FIELD_KEYS,
  type Check,
  type FieldKey,
  type FieldStatus,
  type Invoice,
  type Review,
  type ReviewContext,
  type Severity,
  type Verdict,
} from './types';

/**
 * The trust layer. The AI only reads the page; these rules decide what is safe.
 * Nothing in here calls the AI, so the same invoice always gets the same verdict,
 * and text printed on an invoice cannot talk its way to "safe to approve".
 */

const LINE_TOLERANCE_CENTS = 1;
const TOTAL_TOLERANCE_CENTS = 2;
const STALE_AFTER_DAYS = 365;

const ALL_READ_FIELDS: FieldKey[] = [
  'vendor_name', 'invoice_number', 'invoice_date', 'due_date', 'line_items', 'subtotal', 'tax_amount', 'total',
];

export function reviewInvoice(invoice: Invoice, context: ReviewContext): Review {
  const checks: Check[] = [
    ...checkDocumentType(invoice),
    ...checkRequiredFields(invoice),
    ...checkLineMaths(invoice),
    ...checkLinesAddUp(invoice),
    ...checkTotalAddsUp(invoice),
    ...checkTaxRate(invoice),
    ...checkDates(invoice, context.today),
    ...checkCurrency(invoice),
    ...checkLegibility(invoice),
    ...findDuplicates(invoice, context.fileHash, context.ledger),
    ...checkSourceKind(context.sourceKind),
    ...checkClerkEdits(context.editedFields ?? []),
  ];
  return { verdict: verdictFor(checks), checks, fieldStatus: fieldStatusFor(checks) };
}

function verdictFor(checks: Check[]): Verdict {
  if (checks.some((c) => c.severity === 'fail')) return 'blocked';
  if (checks.some((c) => c.severity === 'warn')) return 'review';
  return 'ready';
}

const RANK: Record<Severity, number> = { pass: 1, warn: 2, fail: 3 };

function fieldStatusFor(checks: Check[]): Record<FieldKey, FieldStatus> {
  const status = Object.fromEntries(FIELD_KEYS.map((key) => [key, 'unchecked'])) as Record<FieldKey, FieldStatus>;
  for (const check of checks) {
    for (const field of check.fields) {
      const current = status[field];
      if (current === 'unchecked' || RANK[check.severity] > RANK[current]) status[field] = check.severity;
    }
  }
  return status;
}

/**
 * Scans, photos and handwriting are where misreads happen, and a misread vendor name or invoice
 * number cannot be caught by arithmetic. Whether the AI admits a document was hard to read is not
 * something to rely on, so every image upload needs a human look regardless of what the AI says.
 */
function checkSourceKind(sourceKind: 'pdf' | 'image' | undefined): Check[] {
  if (sourceKind !== 'image') return [];
  return [{
    id: 'source.image',
    severity: 'warn',
    title: 'This is a scan or photo, not a digital PDF',
    detail: 'Text in an image is read less reliably. The sums are checked by the tool, but the vendor name and invoice number can only be confirmed by comparing them with the document.',
    fields: ['vendor_name', 'invoice_number'],
  }];
}

/**
 * A clerk can correct a misread value, but could also type over a figure until the sums pass.
 * So an edited invoice is never "ready" on its own: it needs the clerk's explicit confirmation,
 * and the edited fields are stored with the approval.
 */
function checkClerkEdits(editedFields: string[]): Check[] {
  if (editedFields.length === 0) return [];
  return [{
    id: 'clerk.edited',
    severity: 'warn',
    title: 'Values were changed by hand',
    detail: `Changed: ${editedFields.map((f) => f.replace(/_/g, ' ')).join(', ')}. Only correct a value to match what is printed. If the document itself is wrong, set it aside. These changes are recorded with the approval.`,
    fields: [],
  }];
}

function checkDocumentType(invoice: Invoice): Check[] {
  if (invoice.document_type === 'invoice') return [];
  const isCredit = invoice.document_type === 'credit_note';
  return [{
    id: 'document.not_an_invoice',
    severity: 'fail',
    title: isCredit ? 'This is a credit note, not an invoice' : 'This does not look like an invoice',
    detail: isCredit
      ? 'A credit note reduces what is owed. It must not be entered as a payment.'
      : 'It may be a statement, delivery note, quote or reminder. Paying from it risks paying twice.',
    fields: ['document'],
  }];
}

function checkRequiredFields(invoice: Invoice): Check[] {
  const required: Array<[FieldKey, string, unknown]> = [
    ['vendor_name', 'Vendor name', invoice.vendor_name],
    ['invoice_number', 'Invoice number', invoice.invoice_number],
    ['invoice_date', 'Invoice date', invoice.invoice_date],
    ['total', 'Total', invoice.total],
  ];
  const missing = required.filter(([, , value]) => value === null || value === '');
  if (missing.length === 0) {
    return [{
      id: 'required.present',
      severity: 'pass',
      title: 'Vendor, invoice number, date and total were all found',
      detail: 'These four are needed to pay an invoice and to spot a duplicate.',
      fields: ['vendor_name'],
    }];
  }
  return missing.map(([field, label]) => ({
    id: `required.${field}`,
    severity: 'fail',
    title: `${label} is missing`,
    detail: `No ${label.toLowerCase()} could be read from the document. Type it in from the document if it is there.`,
    fields: [field],
  }));
}

function nonPositiveTotal(invoice: Invoice): Check {
  return {
    id: 'total.not_positive',
    severity: 'fail',
    title: 'Total is zero or negative',
    detail: `The total reads as ${formatMoney(invoice.total, invoice.currency)}. That is not a payable invoice.`,
    fields: ['total'],
  };
}

function checkLineMaths(invoice: Invoice): Check[] {
  const checkable = invoice.line_items
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => line.quantity !== null && line.unit_price !== null && line.amount !== null);
  if (checkable.length === 0) return [];
  const wrong = checkable.filter(({ line }) =>
    centsDiffer(line.quantity! * line.unit_price!, line.amount!, LINE_TOLERANCE_CENTS));
  if (wrong.length === 0) {
    return [{
      id: 'lines.maths',
      severity: 'pass',
      title: `Quantity × unit price matches the amount on ${checkable.length} line${checkable.length === 1 ? '' : 's'}`,
      detail: 'Recalculated by the tool, not by the AI.',
      fields: ['line_items'],
    }];
  }
  return [{
    id: 'lines.maths',
    severity: 'fail',
    title: `Line ${wrong.map((w) => w.number).join(', ')}: quantity × unit price does not equal the amount`,
    detail: wrong
      .map(({ line, number }) =>
        `Line ${number}: ${line.quantity} × ${line.unit_price} = ${(line.quantity! * line.unit_price!).toFixed(2)}, but the amount reads ${line.amount!.toFixed(2)}.`)
      .join(' '),
    fields: ['line_items'],
  }];
}

function sumOfLines(invoice: Invoice): number | null {
  if (invoice.line_items.length === 0) return null;
  if (invoice.line_items.some((line) => line.amount === null)) return null;
  return invoice.line_items.reduce((sum, line) => sum + line.amount!, 0);
}

function checkLinesAddUp(invoice: Invoice): Check[] {
  if (invoice.line_items.length === 0) {
    return [{
      id: 'lines.none',
      severity: 'warn',
      title: 'No line items were read',
      detail: 'Without line items the total cannot be cross-checked against what was supplied.',
      fields: ['line_items'],
    }];
  }
  const linesTotal = sumOfLines(invoice);
  if (linesTotal === null) {
    return [{
      id: 'lines.incomplete',
      severity: 'warn',
      title: 'Some line amounts could not be read',
      detail: 'The lines cannot be added up, so the subtotal is unconfirmed.',
      fields: ['line_items', 'subtotal'],
    }];
  }
  if (invoice.subtotal === null) return [];
  if (centsDiffer(linesTotal, invoice.subtotal, TOTAL_TOLERANCE_CENTS)) {
    return [{
      id: 'lines.sum',
      severity: 'fail',
      title: 'Line items do not add up to the subtotal',
      detail: `The lines add up to ${linesTotal.toFixed(2)}, but the subtotal reads ${invoice.subtotal.toFixed(2)}. A line may be missing or misread.`,
      fields: ['line_items', 'subtotal'],
    }];
  }
  return [{
    id: 'lines.sum',
    severity: 'pass',
    title: 'Line items add up to the subtotal',
    detail: `${invoice.line_items.length} line${invoice.line_items.length === 1 ? '' : 's'} = ${invoice.subtotal.toFixed(2)}.`,
    fields: ['line_items', 'subtotal'],
  }];
}

function checkTotalAddsUp(invoice: Invoice): Check[] {
  if (invoice.total === null) return [];
  if (invoice.total <= 0) return [nonPositiveTotal(invoice)];
  const base = invoice.subtotal ?? sumOfLines(invoice);
  if (base === null) {
    return [{
      id: 'total.unverifiable',
      severity: 'warn',
      title: 'Total could not be cross-checked',
      detail: 'There is no subtotal and no complete set of line items to add up.',
      fields: ['total'],
    }];
  }
  const tax = invoice.tax_amount ?? 0;
  const other = invoice.other_charges ?? 0;
  const discount = invoice.discount ?? 0;
  const expected = base + tax + other - discount;
  const sum =
    `${base.toFixed(2)} + tax ${tax.toFixed(2)}` +
    (other ? ` + charges ${other.toFixed(2)}` : '') +
    (discount ? ` − discount ${discount.toFixed(2)}` : '') +
    ` = ${expected.toFixed(2)}`;
  const fields: FieldKey[] = ['subtotal', 'tax_amount', 'total'];
  if (invoice.other_charges !== null) fields.push('other_charges');
  if (invoice.discount !== null) fields.push('discount');
  if (centsDiffer(expected, invoice.total, TOTAL_TOLERANCE_CENTS)) {
    return [{
      id: 'total.sum',
      severity: 'fail',
      title: 'Subtotal, tax and total do not agree',
      detail: `${sum}, but the total reads ${invoice.total.toFixed(2)} (difference ${(invoice.total - expected).toFixed(2)}).`,
      fields,
    }];
  }
  return [{
    id: 'total.sum',
    severity: 'pass',
    title: 'Subtotal + tax = total',
    detail: `${sum}.`,
    fields,
  }];
}

function checkTaxRate(invoice: Invoice): Check[] {
  const base = invoice.subtotal ?? sumOfLines(invoice);
  if (invoice.tax_rate_percent === null || invoice.tax_amount === null || base === null) return [];
  const rate = invoice.tax_rate_percent / 100;
  const discount = invoice.discount ?? 0;
  const other = invoice.other_charges ?? 0;
  // Invoices differ on whether delivery is taxed and whether a discount comes off before tax,
  // so any of these bases is accepted. This rule only warns; it never blocks.
  const taxableBases = [base, base - discount, base + other, base + other - discount];
  const tolerance = Math.max(5, invoice.line_items.length);
  const taxAmount = invoice.tax_amount;
  if (taxableBases.some((taxable) => !centsDiffer(taxable * rate, taxAmount, tolerance))) return [];
  const expected = base * rate;
  return [{
    id: 'tax.rate',
    severity: 'warn',
    title: 'Tax amount does not match the printed tax rate',
    detail: `${invoice.tax_rate_percent}% of ${base.toFixed(2)} is ${expected.toFixed(2)}, but the tax reads ${invoice.tax_amount.toFixed(2)}. Some lines may be zero-rated, or a figure may be misread.`,
    fields: ['tax_amount'],
  }];
}

function checkDates(invoice: Invoice, today: string): Check[] {
  const checks: Check[] = [];
  const date = invoice.invoice_date;
  if (date === null) return checks; // already reported as a missing required field
  if (!isIsoDate(date)) {
    return [{
      id: 'date.invalid',
      severity: 'fail',
      title: 'Invoice date is not a real date',
      detail: `"${date}" could not be understood as a date.`,
      fields: ['invoice_date'],
    }];
  }
  if (isAmbiguousNumericDate(invoice.as_printed.invoice_date)) {
    checks.push({
      id: 'date.ambiguous',
      severity: 'warn',
      title: 'Invoice date could be read two ways',
      detail: `Printed as "${invoice.as_printed.invoice_date}" and read as ${date} (day first). If this vendor writes the month first, the date is wrong.`,
      fields: ['invoice_date'],
    });
  }
  const age = daysBetween(date, today);
  if (age < 0) {
    checks.push({
      id: 'date.future',
      severity: 'warn',
      title: 'Invoice is dated in the future',
      detail: `${date} is ${-age} day${age === -1 ? '' : 's'} after today (${today}).`,
      fields: ['invoice_date'],
    });
  } else if (age > STALE_AFTER_DAYS) {
    checks.push({
      id: 'date.old',
      severity: 'warn',
      title: 'Invoice is more than a year old',
      detail: `${date} is ${age} days ago. Old invoices are a common source of double payments.`,
      fields: ['invoice_date'],
    });
  }
  if (invoice.due_date !== null) {
    if (!isIsoDate(invoice.due_date)) {
      checks.push({
        id: 'due_date.invalid',
        severity: 'warn',
        title: 'Due date is not a real date',
        detail: `"${invoice.due_date}" could not be understood as a date.`,
        fields: ['due_date'],
      });
    } else if (daysBetween(date, invoice.due_date) < 0) {
      checks.push({
        id: 'due_date.before_invoice',
        severity: 'warn',
        title: 'Due date is before the invoice date',
        detail: `Due ${invoice.due_date}, invoiced ${date}. One of the two is probably misread.`,
        fields: ['due_date', 'invoice_date'],
      });
    } else if (isAmbiguousNumericDate(invoice.as_printed.due_date)) {
      checks.push({
        id: 'due_date.ambiguous',
        severity: 'warn',
        title: 'Due date could be read two ways',
        detail: `Printed as "${invoice.as_printed.due_date}" and read as ${invoice.due_date} (day first).`,
        fields: ['due_date'],
      });
    }
  }
  if (checks.length === 0) {
    checks.push({
      id: 'date.ok',
      severity: 'pass',
      title: 'Dates are sensible',
      detail: invoice.due_date
        ? `Invoiced ${date}, due ${invoice.due_date}; not in the future and under a year old.`
        : `Invoiced ${date}; not in the future and under a year old.`,
      fields: invoice.due_date ? ['invoice_date', 'due_date'] : ['invoice_date'],
    });
  }
  return checks;
}

function checkCurrency(invoice: Invoice): Check[] {
  if (invoice.currency) return [];
  return [{
    id: 'currency.missing',
    severity: 'warn',
    title: 'No currency was found',
    detail: 'The document shows no currency symbol or code. Confirm it before paying.',
    fields: ['currency'],
  }];
}

function checkLegibility(invoice: Invoice): Check[] {
  if (invoice.legibility === 'poor') {
    return [{
      id: 'legibility.poor',
      severity: 'warn',
      title: 'The document is hard to read',
      detail: 'Compare every field with the document before approving. Figures that add up are more likely to be right, but names and numbers can still be misread.',
      fields: ALL_READ_FIELDS,
    }];
  }
  const known = new Set<string>(FIELD_KEYS);
  const unclear = invoice.unclear_fields.filter((name): name is FieldKey => known.has(name));
  if (invoice.legibility === 'partly_unclear' || unclear.length > 0) {
    return [{
      id: 'legibility.partly_unclear',
      severity: 'warn',
      title: 'Parts of the document were unclear',
      detail: unclear.length
        ? `Check these against the document: ${unclear.map((f) => f.replace(/_/g, ' ')).join(', ')}.`
        : 'The AI reported that part of the document was hard to read but did not say which part.',
      fields: unclear.length ? unclear : ['document'],
    }];
  }
  return [];
}
