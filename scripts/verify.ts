// Runs every sample invoice through the real AI reader and the real checks, compares the result
// with the answer key, and writes the raw outcome to docs/verification-run.md and .json.
// Run with: npm run verify   (needs GEMINI_API_KEY in .env.local)
//
// Nothing in the output is edited by hand. The written-up analysis lives in VERIFICATION_LOG.md.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { coerceInvoice } from '../lib/coerce';
import { extractInvoice, sniffMimeType } from '../lib/extract';
import { toCents, vendorKey } from '../lib/normalize';
import type { Invoice, LedgerEntry, LineItem } from '../lib/types';
import { reviewInvoice } from '../lib/validate';

try {
  process.loadEnvFile('.env.local');
} catch {
  // No .env.local; the key may already be in the environment.
}

interface Truth {
  file: string;
  label: string;
  expected_verdict: string;
  expect_checks: string[];
  truth: (Partial<Invoice> & {
    line_items: LineItem[];
    printed_invoice_date?: string | null;
    printed_due_date?: string | null;
  }) | null;
}

/**
 * --answer-key mode: skip the AI and feed the checks a perfect reading of each sample.
 * This separates two questions: "do the rules give the right verdict when the reading is right?"
 * (answered here, no API key needed) and "does the AI read correctly?" (answered by the normal run).
 */
const ANSWER_KEY_MODE = process.argv.includes('--answer-key');

function perfectReading(truth: Truth['truth']): Invoice {
  if (!truth) return coerceInvoice({ document_type: 'other', legibility: 'clear' });
  return coerceInvoice({
    ...truth,
    document_type: 'invoice',
    legibility: 'clear',
    as_printed: {
      invoice_number: truth.invoice_number ?? null,
      invoice_date: truth.printed_invoice_date ?? null,
      due_date: truth.printed_due_date ?? null,
      total: null,
    },
  });
}

interface FieldResult {
  field: string;
  expected: string;
  got: string;
  correct: boolean;
}

const PAUSE_MS = Number(process.env.VERIFY_PAUSE_MS ?? 6000);
const show = (value: unknown) => (value === null || value === undefined ? '(none)' : String(value));
const sameMoney = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? a == null && b == null : toCents(a) === toCents(b);

function compare(truth: NonNullable<Truth['truth']>, got: Invoice): FieldResult[] {
  const results: FieldResult[] = [];
  const add = (field: string, expected: unknown, actual: unknown, correct: boolean) =>
    results.push({ field, expected: show(expected), got: show(actual), correct });

  add('vendor_name', truth.vendor_name, got.vendor_name, vendorKey(truth.vendor_name) === vendorKey(got.vendor_name));
  add('invoice_number', truth.invoice_number, got.invoice_number, (truth.invoice_number ?? null) === (got.invoice_number ?? null));
  add('invoice_date', truth.invoice_date, got.invoice_date, (truth.invoice_date ?? null) === got.invoice_date);
  add('due_date', truth.due_date, got.due_date, (truth.due_date ?? null) === got.due_date);
  add('currency', truth.currency, got.currency, (truth.currency ?? null) === got.currency);
  add('subtotal', truth.subtotal, got.subtotal, sameMoney(truth.subtotal, got.subtotal));
  add('tax_amount', truth.tax_amount, got.tax_amount, sameMoney(truth.tax_amount, got.tax_amount));
  add('total', truth.total, got.total, sameMoney(truth.total, got.total));
  add('line count', truth.line_items.length, got.line_items.length, truth.line_items.length === got.line_items.length);
  const amountsRight = truth.line_items.filter((line, i) => sameMoney(line.amount, got.line_items[i]?.amount)).length;
  add('line amounts', `${truth.line_items.length} correct`, `${amountsRight} correct`, amountsRight === truth.line_items.length);
  return results;
}

async function main() {
  if (!ANSWER_KEY_MODE && !process.env.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not set. Put it in .env.local and run again.');
    process.exit(1);
  }
  const root = process.cwd();
  const truths: Truth[] = JSON.parse(await readFile(path.join(root, 'samples', 'truth.json'), 'utf8'));
  const only = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const today = new Date().toISOString().slice(0, 10);
  const ledger: LedgerEntry[] = [];
  const run: unknown[] = [];
  const rows: string[] = [];
  const details: string[] = [];
  let model = '';

  for (const sample of truths) {
    if (only.length && !only.some((name) => sample.file.includes(name))) continue;
    const bytes = new Uint8Array(await readFile(path.join(root, 'public', 'samples', sample.file)));
    const fileHash = createHash('sha256').update(bytes).digest('hex');
    const mimeType = sniffMimeType(bytes);
    if (!mimeType) throw new Error(`Unsupported sample file: ${sample.file}`);

    process.stdout.write(`${sample.file} ... `);
    let outcome: Record<string, unknown>;
    try {
      const { invoice, model: usedModel, elapsed_ms } = ANSWER_KEY_MODE
        ? { invoice: perfectReading(sample.truth), model: 'none (answer key fed straight to the checks)', elapsed_ms: 0 }
        : await extractInvoice(bytes, mimeType);
      model = usedModel;
      const sourceKind = mimeType === 'application/pdf' ? 'pdf' : 'image';
      const review = reviewInvoice(invoice, { ledger, fileHash, today, sourceKind });
      const fields = sample.truth ? compare(sample.truth, invoice) : [];
      const wrong = fields.filter((f) => !f.correct);
      const flagged = review.checks.filter((c) => c.severity !== 'pass').map((c) => `${c.severity}:${c.id}`);
      const missingChecks = sample.expect_checks.filter((id) => !review.checks.some((c) => c.id === id && c.severity !== 'pass'));
      const verdictAsExpected = review.verdict === sample.expected_verdict;
      // The outcome that matters most: a wrong value that the tool would have let through as "ready".
      const silentError = wrong.length > 0 && review.verdict === 'ready';

      outcome = {
        file: sample.file, fields, verdict: review.verdict, expected_verdict: sample.expected_verdict,
        verdictAsExpected, flagged, missingChecks, silentError, elapsed_ms, invoice,
      };
      rows.push(
        `| ${sample.label} | ${fields.length ? `${fields.length - wrong.length}/${fields.length}` : 'n/a'} | ` +
        `${wrong.length ? wrong.map((w) => w.field).join(', ') : 'none'} | ${review.verdict} | ${sample.expected_verdict} | ` +
        `${verdictAsExpected && missingChecks.length === 0 ? 'yes' : 'NO'} | ${silentError ? 'YES' : 'no'} | ${(elapsed_ms / 1000).toFixed(1)}s |`,
      );
      details.push(
        `### ${sample.label} (\`${sample.file}\`)\n\n` +
        `- Verdict: **${review.verdict}** (expected ${sample.expected_verdict})\n` +
        `- Flags raised: ${flagged.length ? flagged.join(', ') : 'none'}\n` +
        (missingChecks.length ? `- Expected flags NOT raised: ${missingChecks.join(', ')}\n` : '') +
        `- AI legibility rating: ${invoice.legibility}${invoice.unclear_fields.length ? ` (unclear: ${invoice.unclear_fields.join(', ')})` : ''}\n` +
        (invoice.notes ? `- AI note: ${invoice.notes}\n` : '') +
        (wrong.length
          ? `- Wrong fields:\n${wrong.map((w) => `  - ${w.field}: expected \`${w.expected}\`, got \`${w.got}\``).join('\n')}\n`
          : sample.truth ? '- All compared fields correct.\n' : '- No field comparison (not an invoice).\n'),
      );
      console.log(`${review.verdict}${wrong.length ? `, wrong: ${wrong.map((w) => w.field).join(', ')}` : ''}`);

      // Simulate the clerk approving anything that was not blocked, so later samples can be duplicates of it.
      if (review.verdict !== 'blocked') {
        ledger.push({
          id: sample.file, file_hash: fileHash, file_name: sample.file, vendor_name: invoice.vendor_name,
          invoice_number: invoice.invoice_number, invoice_date: invoice.invoice_date, total: invoice.total,
          currency: invoice.currency, approved_at: new Date().toISOString(), verdict_at_approval: review.verdict,
          clerk_edited_fields: [],
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      outcome = { file: sample.file, error: message };
      rows.push(`| ${sample.label} | error | ${message} | – | ${sample.expected_verdict} | NO | – | – |`);
      console.log(`ERROR: ${message}`);
    }
    run.push(outcome);
    if (!ANSWER_KEY_MODE) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }

  const markdown =
    `# ${ANSWER_KEY_MODE ? 'Rules-only run against the answer key' : 'Verification run'} (generated, not edited by hand)\n\n` +
    `- Date: ${today}\n- Reader: ${model || 'n/a'}\n- Command: \`npm run verify${ANSWER_KEY_MODE ? ' -- --answer-key' : ''}\`\n\n` +
    (ANSWER_KEY_MODE
      ? 'No AI was involved in this run. Each sample\'s known-correct values were given to the checks, to show what verdict the rules reach when the reading is perfect.\n\n'
      : '') +
    `"Silent error" means a field was wrong and the tool still said "ready". That is the outcome to worry about.\n\n` +
    `| Sample | Fields correct | Wrong fields | Verdict | Expected | As expected | Silent error | Time |\n` +
    `|---|---|---|---|---|---|---|---|\n${rows.join('\n')}\n\n## Details\n\n${details.join('\n')}`;
  await mkdir(path.join(root, 'docs'), { recursive: true });
  const suffix = (ANSWER_KEY_MODE ? '-answer-key' : '') + (only.length ? '-partial' : '');
  await writeFile(path.join(root, 'docs', `verification-run${suffix}.md`), markdown);
  await writeFile(path.join(root, 'docs', `verification-run${suffix}.json`), JSON.stringify(run, null, 2) + '\n');
  console.log(`\nWrote docs/verification-run${suffix}.md and .json`);
}

void main();
