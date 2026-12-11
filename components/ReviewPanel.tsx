'use client';

import { useMemo, useState } from 'react';
import { reviewInvoice } from '@/lib/validate';
import type { Check, FieldKey, FieldStatus, Invoice, LedgerEntry, LineItem, Verdict } from '@/lib/types';

interface Props {
  fileName: string;
  fileUrl: string;
  isPdf: boolean;
  fileHash: string;
  today: string;
  model: string;
  extracted: Invoice;
  ledger: LedgerEntry[];
  onApprove: (invoice: Invoice, verdict: Verdict, editedFields: string[]) => void;
  onSetAside: () => void;
}

type TextField = 'vendor_name' | 'vendor_tax_id' | 'invoice_number' | 'po_number' | 'currency';
type DateField = 'invoice_date' | 'due_date';
type MoneyField = 'subtotal' | 'tax_amount' | 'other_charges' | 'discount' | 'total';

const STATUS_LABEL: Record<FieldStatus, { icon: string; text: string; help: string }> = {
  pass: { icon: '✓', text: 'Checked', help: 'A rule confirmed this value.' },
  warn: { icon: '!', text: 'Look at this', help: 'Compare this with the document.' },
  fail: { icon: '✕', text: 'Problem', help: 'This must be resolved before approval.' },
  unchecked: { icon: '–', text: 'Not checked', help: 'Read from the document. No rule can confirm it.' },
};

const VERDICT_TEXT: Record<Verdict, { title: string; body: string }> = {
  ready: { title: 'Ready to approve', body: 'Every check passed. Glance at the vendor name, then approve.' },
  review: { title: 'Needs a human look', body: 'Nothing is definitely wrong, but some values could not be confirmed. Compare the flagged fields with the document.' },
  blocked: { title: 'Do not approve', body: 'At least one check failed. Correct a misread value if that is the cause, or set the invoice aside.' },
};

function StatusChip({ status }: { status: FieldStatus }) {
  const label = STATUS_LABEL[status];
  return (
    <span className={`chip chip-${status}`} title={label.help}>
      <span aria-hidden="true">{label.icon}</span> {label.text}
    </span>
  );
}

function CheckList({ checks, severity }: { checks: Check[]; severity: Check['severity'] }) {
  const matching = checks.filter((check) => check.severity === severity);
  if (matching.length === 0) return null;
  return (
    <ul className="checks">
      {matching.map((check, index) => (
        <li key={`${check.id}-${index}`} className={`check check-${severity}`}>
          <strong>{check.title}</strong>
          <span>{check.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function parseNumber(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function ReviewPanel(props: Props) {
  const [invoice, setInvoice] = useState<Invoice>(props.extracted);
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [confirmed, setConfirmed] = useState(false);

  // Re-run on every edit, so a correction is checked exactly as strictly as the AI's reading was.
  const review = useMemo(
    () => reviewInvoice(invoice, {
      ledger: props.ledger, fileHash: props.fileHash, today: props.today, editedFields: [...edited],
      sourceKind: props.isPdf ? 'pdf' : 'image',
    }),
    [invoice, edited, props.ledger, props.fileHash, props.today, props.isPdf],
  );

  function update<K extends keyof Invoice>(key: K, value: Invoice[K], editedKey: string = key) {
    setInvoice((current) => ({ ...current, [key]: value }));
    setEdited((current) => new Set(current).add(editedKey));
    setConfirmed(false);
  }

  function updateLine(index: number, patch: Partial<LineItem>) {
    update('line_items', invoice.line_items.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  const fails = review.checks.filter((c) => c.severity === 'fail').length;
  const warns = review.checks.filter((c) => c.severity === 'warn').length;
  const passes = review.checks.filter((c) => c.severity === 'pass').length;
  const canApprove = review.verdict === 'ready' || (review.verdict === 'review' && confirmed);
  const verdict = VERDICT_TEXT[review.verdict];

  const fieldRow = (key: FieldKey, label: string, input: React.ReactNode, printed?: string | null) => (
    <div className={`field field-${review.fieldStatus[key]}`} key={key}>
      <label htmlFor={`field-${key}`}>{label}</label>
      <div className="field-input">
        {input}
        {printed && <span className="muted printed">Printed as “{printed}”</span>}
        {edited.has(key) && <span className="muted printed">Changed by you</span>}
      </div>
      <StatusChip status={review.fieldStatus[key]} />
    </div>
  );

  const textInput = (key: TextField) => (
    <input
      id={`field-${key}`}
      type="text"
      value={invoice[key] ?? ''}
      onChange={(event) => update(key, event.target.value.trim() === '' ? null : event.target.value)}
    />
  );
  const dateInput = (key: DateField) => (
    <input
      id={`field-${key}`}
      type="date"
      value={invoice[key] ?? ''}
      onChange={(event) => update(key, event.target.value || null)}
    />
  );
  const moneyInput = (key: MoneyField) => (
    <input
      id={`field-${key}`}
      type="number"
      step="0.01"
      inputMode="decimal"
      value={invoice[key] ?? ''}
      onChange={(event) => update(key, parseNumber(event.target.value))}
    />
  );

  return (
    <section className="review" aria-label="Invoice review">
      <div className="card document">
        <h2>{props.fileName}</h2>
        {props.isPdf ? (
          <iframe src={`${props.fileUrl}#navpanes=0&view=FitH`} title="Uploaded invoice" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview of the clerk's own upload
          <img src={props.fileUrl} alt="Uploaded invoice" />
        )}
      </div>

      <div className="card results">
        <div className={`verdict verdict-${review.verdict}`} role="status">
          <h2>{verdict.title}</h2>
          <p>{verdict.body}</p>
          <p className="verdict-counts">
            {fails} problem{fails === 1 ? '' : 's'} · {warns} to look at · {passes} check{passes === 1 ? '' : 's'} passed
          </p>
        </div>

        <CheckList checks={review.checks} severity="fail" />
        <CheckList checks={review.checks} severity="warn" />
        {passes > 0 && (
          <details>
            <summary>What was checked and passed ({passes})</summary>
            <CheckList checks={review.checks} severity="pass" />
          </details>
        )}
        {invoice.notes && <p className="notice notice-info"><strong>Note from the reader:</strong> {invoice.notes}</p>}

        <h3>Extracted fields</h3>
        <p className="muted">Every value can be corrected. The checks re-run as you type.</p>
        <div className="fields">
          {fieldRow('vendor_name', 'Vendor', textInput('vendor_name'))}
          {fieldRow('invoice_number', 'Invoice number', textInput('invoice_number'),
            invoice.as_printed.invoice_number !== invoice.invoice_number ? invoice.as_printed.invoice_number : null)}
          {fieldRow('invoice_date', 'Invoice date', dateInput('invoice_date'), invoice.as_printed.invoice_date)}
          {fieldRow('due_date', 'Due date', dateInput('due_date'), invoice.as_printed.due_date)}
          {fieldRow('po_number', 'PO number', textInput('po_number'))}
          {fieldRow('vendor_tax_id', 'Vendor VAT / tax ID', textInput('vendor_tax_id'))}
          {fieldRow('currency', 'Currency', textInput('currency'))}
        </div>

        <h3>
          Line items <StatusChip status={review.fieldStatus.line_items} />
        </h3>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Description</th>
                <th scope="col" className="num">Qty</th>
                <th scope="col" className="num">Unit price</th>
                <th scope="col" className="num">Amount</th>
                <th scope="col"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {invoice.line_items.map((line, index) => (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>
                    <input type="text" aria-label={`Line ${index + 1} description`} value={line.description ?? ''}
                      onChange={(event) => updateLine(index, { description: event.target.value || null })} />
                  </td>
                  <td className="num">
                    <input type="number" step="any" aria-label={`Line ${index + 1} quantity`} value={line.quantity ?? ''}
                      onChange={(event) => updateLine(index, { quantity: parseNumber(event.target.value) })} />
                  </td>
                  <td className="num">
                    <input type="number" step="0.01" aria-label={`Line ${index + 1} unit price`} value={line.unit_price ?? ''}
                      onChange={(event) => updateLine(index, { unit_price: parseNumber(event.target.value) })} />
                  </td>
                  <td className="num">
                    <input type="number" step="0.01" aria-label={`Line ${index + 1} amount`} value={line.amount ?? ''}
                      onChange={(event) => updateLine(index, { amount: parseNumber(event.target.value) })} />
                  </td>
                  <td>
                    <button type="button" className="button button-small" aria-label={`Remove line ${index + 1}`}
                      onClick={() => update('line_items', invoice.line_items.filter((_, i) => i !== index))}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
              {invoice.line_items.length === 0 && (
                <tr><td colSpan={6} className="muted">No line items were read.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <button type="button" className="button button-small"
          onClick={() => update('line_items', [...invoice.line_items, { description: null, quantity: null, unit_price: null, amount: null }])}>
          Add a line
        </button>

        <h3>Totals</h3>
        <div className="fields">
          {fieldRow('subtotal', 'Subtotal', moneyInput('subtotal'))}
          {fieldRow('tax_amount', invoice.tax_rate_percent !== null ? `Tax (${invoice.tax_rate_percent}%)` : 'Tax', moneyInput('tax_amount'))}
          {fieldRow('other_charges', 'Delivery / other charges', moneyInput('other_charges'))}
          {fieldRow('discount', 'Discount', moneyInput('discount'))}
          {fieldRow('total', 'Total', moneyInput('total'), invoice.as_printed.total)}
        </div>

        <div className="actions">
          {review.verdict === 'review' && (
            <label className="confirm">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              I have compared the flagged and changed fields with the document and they are correct.
            </label>
          )}
          {review.verdict === 'blocked' && (
            <p className="muted">Approval is switched off while a check is failing.</p>
          )}
          <div className="action-buttons">
            <button type="button" className="button button-primary" disabled={!canApprove}
              onClick={() => props.onApprove(invoice, review.verdict, [...edited])}>
              Approve and record
            </button>
            <button type="button" className="button" onClick={props.onSetAside}>Set aside, do not approve</button>
          </div>
          <p className="muted">Read by {props.model}. Checks are run by this tool, not by the AI.</p>
        </div>
      </div>
    </section>
  );
}
