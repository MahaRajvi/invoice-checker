'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ledgerSnapshot, parseLedger, saveLedger, serverLedgerSnapshot, sha256Hex, subscribeToLedger,
} from '@/lib/ledger';
import type { Invoice, LedgerEntry, Verdict } from '@/lib/types';
import { LedgerPanel } from './LedgerPanel';
import { ReviewPanel } from './ReviewPanel';

const MAX_BYTES = 4 * 1024 * 1024;

interface Sample {
  file: string;
  label: string;
  hint: string;
}

interface Loaded {
  fileName: string;
  fileUrl: string;
  isPdf: boolean;
  fileHash: string;
  today: string;
  model: string;
  extracted: Invoice;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'reading'; fileName: string }
  | { kind: 'error'; message: string }
  | { kind: 'done' };

export function Workbench() {
  const snapshot = useSyncExternalStore(subscribeToLedger, ledgerSnapshot, serverLedgerSnapshot);
  const ledger = useMemo(() => parseLedger(snapshot), [snapshot]);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [lastDecision, setLastDecision] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/samples/manifest.json')
      .then((response) => (response.ok ? response.json() : []))
      .then((list: Sample[]) => { if (!cancelled) setSamples(list); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Free the previous document preview when a new one replaces it.
  const fileUrl = loaded?.fileUrl;
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  async function readFile(file: File) {
    setLastDecision(null);
    if (file.size > MAX_BYTES) {
      setStatus({ kind: 'error', message: 'That file is larger than 4 MB. Scan at a lower resolution or split it.' });
      return;
    }
    setLoaded(null);
    setStatus({ kind: 'reading', fileName: file.name });
    try {
      const bytes = await file.arrayBuffer();
      const fileHash = await sha256Hex(bytes);
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/extract', { method: 'POST', body });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.invoice) {
        setStatus({ kind: 'error', message: data?.error ?? 'The document could not be read. Try again.' });
        return;
      }
      setLoaded({
        fileName: file.name,
        fileUrl: URL.createObjectURL(file),
        isPdf: file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'),
        fileHash,
        today: new Date().toISOString().slice(0, 10),
        model: data.model,
        extracted: data.invoice,
      });
      setStatus({ kind: 'done' });
    } catch {
      setStatus({ kind: 'error', message: 'Could not reach the server. Check your connection and try again.' });
    }
  }

  async function readSample(sample: Sample) {
    try {
      const response = await fetch(`/samples/${sample.file}`);
      if (!response.ok) throw new Error('missing sample');
      const blob = await response.blob();
      await readFile(new File([blob], sample.file, { type: blob.type }));
    } catch {
      setStatus({ kind: 'error', message: 'That sample could not be loaded.' });
    }
  }

  function approve(invoice: Invoice, verdict: Verdict, editedFields: string[]) {
    if (!loaded) return;
    const entry: LedgerEntry = {
      id: crypto.randomUUID(),
      file_hash: loaded.fileHash,
      file_name: loaded.fileName,
      vendor_name: invoice.vendor_name,
      invoice_number: invoice.invoice_number,
      invoice_date: invoice.invoice_date,
      total: invoice.total,
      currency: invoice.currency,
      approved_at: new Date().toISOString(),
      verdict_at_approval: verdict,
      clerk_edited_fields: editedFields,
    };
    saveLedger([entry, ...ledger]);
    setLastDecision(`Approved and recorded: ${invoice.vendor_name ?? 'unknown vendor'}, invoice ${invoice.invoice_number ?? '(no number)'}.`);
    setLoaded(null);
    setStatus({ kind: 'idle' });
  }

  function setAside() {
    if (!loaded) return;
    setLastDecision(`Not approved: ${loaded.fileName} was set aside. Nothing was recorded.`);
    setLoaded(null);
    setStatus({ kind: 'idle' });
  }

  const busy = status.kind === 'reading';

  return (
    <>
      {lastDecision && <p className="notice notice-info" role="status">{lastDecision}</p>}

      {!loaded && (
        <section className="card" aria-labelledby="upload-heading">
          <h2 id="upload-heading">Read an invoice</h2>
          <div
            className={`dropzone${dragging ? ' dropzone-active' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file && !busy) void readFile(file);
            }}
          >
            <p>Drop a PDF or scan here, or</p>
            <button type="button" className="button button-primary" disabled={busy} onClick={() => fileInput.current?.click()}>
              Choose a file
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void readFile(file);
              }}
            />
            <p className="muted">PDF, PNG, JPEG or WebP, up to 4 MB.</p>
          </div>

          {busy && <p className="notice notice-info" role="status">Reading {status.fileName}… this usually takes 5 to 20 seconds.</p>}
          {status.kind === 'error' && <p className="notice notice-fail" role="alert">{status.message}</p>}

          {samples.length > 0 && (
            <div className="samples">
              <h3>Or try a sample invoice</h3>
              <p className="muted">
                These are made-up invoices used to test the tool. Approve the first one, then open the scanned copy to see the duplicate check.
              </p>
              <ul>
                {samples.map((sample) => (
                  <li key={sample.file}>
                    <button type="button" className="button" disabled={busy} onClick={() => void readSample(sample)}>
                      {sample.label}
                    </button>
                    <span className="muted">{sample.hint}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {loaded && (
        <ReviewPanel
          key={loaded.fileHash + loaded.today + loaded.fileUrl}
          fileName={loaded.fileName}
          fileUrl={loaded.fileUrl}
          isPdf={loaded.isPdf}
          fileHash={loaded.fileHash}
          today={loaded.today}
          model={loaded.model}
          extracted={loaded.extracted}
          ledger={ledger}
          onApprove={approve}
          onSetAside={setAside}
        />
      )}

      <LedgerPanel ledger={ledger} onClear={() => saveLedger([])} />
    </>
  );
}
