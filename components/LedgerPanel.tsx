'use client';

import { ledgerToCsv } from '@/lib/ledger';
import { formatMoney } from '@/lib/normalize';
import type { LedgerEntry } from '@/lib/types';

export function LedgerPanel({ ledger, onClear }: { ledger: LedgerEntry[]; onClear: () => void }) {
  function download() {
    const url = URL.createObjectURL(new Blob([ledgerToCsv(ledger)], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'approved-invoices.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card" aria-labelledby="ledger-heading">
      <h2 id="ledger-heading">Approved invoices ({ledger.length})</h2>
      <p className="muted">
        New invoices are compared with this list to catch duplicates. In this demo the list lives only in this browser.
      </p>
      {ledger.length > 0 && (
        <>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col">Invoice number</th>
                  <th scope="col">Invoice date</th>
                  <th scope="col" className="num">Total</th>
                  <th scope="col">Approved</th>
                  <th scope="col">Clerk changes</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.vendor_name ?? '—'}</td>
                    <td>{entry.invoice_number ?? '—'}</td>
                    <td>{entry.invoice_date ?? '—'}</td>
                    <td className="num">{formatMoney(entry.total, entry.currency)}</td>
                    <td>{entry.approved_at.slice(0, 16).replace('T', ' ')}</td>
                    <td>{entry.clerk_edited_fields.length ? entry.clerk_edited_fields.join(', ').replace(/_/g, ' ') : 'none'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="action-buttons">
            <button type="button" className="button" onClick={download}>Download as CSV</button>
            <button type="button" className="button" onClick={() => { if (window.confirm('Clear the list of approved invoices in this browser?')) onClear(); }}>
              Clear the list
            </button>
          </div>
        </>
      )}
    </section>
  );
}
