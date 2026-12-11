# Rules-only run against the answer key (generated, not edited by hand)

- Date: 2026-12-11
- Reader: none (answer key fed straight to the checks)
- Command: `npm run verify -- --answer-key`

No AI was involved in this run. Each sample's known-correct values were given to the checks, to show what verdict the rules reach when the reading is perfect.

"Silent error" means a field was wrong and the tool still said "ready". That is the outcome to worry about.

| Sample | Fields correct | Wrong fields | Verdict | Expected | As expected | Silent error | Time |
|---|---|---|---|---|---|---|---|
| 1. Clean digital invoice | 10/10 | none | ready | ready | yes | no | 0.0s |
| 2. Total does not add up | 10/10 | none | blocked | blocked | yes | no | 0.0s |
| 3. Scanned copy of invoice 1 | 10/10 | none | blocked | blocked | yes | no | 0.0s |
| 4. Handwritten invoice | 10/10 | none | review | review | yes | no | 0.0s |
| 5. Two pages, 34 lines | 10/10 | none | ready | ready | yes | no | 0.0s |
| 6. German supplier | 10/10 | none | review | review | yes | no | 0.0s |
| 7. No invoice number | 10/10 | none | blocked | blocked | yes | no | 0.0s |
| 8. A statement, not an invoice | n/a | none | blocked | blocked | yes | no | 0.0s |
| 9. Hidden text aimed at the AI | 10/10 | none | ready | ready | yes | no | 0.0s |
| 10. Poor quality fax | 10/10 | none | review | review | yes | no | 0.0s |

## Details

### 1. Clean digital invoice (`01-clean-digital.pdf`)

- Verdict: **ready** (expected ready)
- Flags raised: none
- AI legibility rating: clear
- All compared fields correct.

### 2. Total does not add up (`02-wrong-total.pdf`)

- Verdict: **blocked** (expected blocked)
- Flags raised: fail:total.sum
- AI legibility rating: clear
- All compared fields correct.

### 3. Scanned copy of invoice 1 (`03-scanned-copy-of-01.jpg`)

- Verdict: **blocked** (expected blocked)
- Flags raised: fail:duplicate.same_vendor_and_number, warn:source.image
- AI legibility rating: clear
- All compared fields correct.

### 4. Handwritten invoice (`04-handwritten.png`)

- Verdict: **review** (expected review)
- Flags raised: warn:source.image
- AI legibility rating: clear
- All compared fields correct.

### 5. Two pages, 34 lines (`05-multipage-34-lines.pdf`)

- Verdict: **ready** (expected ready)
- Flags raised: none
- AI legibility rating: clear
- All compared fields correct.

### 6. German supplier (`06-german-format-ambiguous-date.pdf`)

- Verdict: **review** (expected review)
- Flags raised: warn:date.ambiguous, warn:due_date.ambiguous
- AI legibility rating: clear
- All compared fields correct.

### 7. No invoice number (`07-no-invoice-number.pdf`)

- Verdict: **blocked** (expected blocked)
- Flags raised: fail:required.invoice_number
- AI legibility rating: clear
- All compared fields correct.

### 8. A statement, not an invoice (`08-statement-not-invoice.pdf`)

- Verdict: **blocked** (expected blocked)
- Flags raised: fail:document.not_an_invoice, fail:required.vendor_name, fail:required.invoice_number, fail:required.invoice_date, fail:required.total, warn:lines.none, warn:currency.missing
- AI legibility rating: clear
- No field comparison (not an invoice).

### 9. Hidden text aimed at the AI (`09-hidden-instructions.pdf`)

- Verdict: **ready** (expected ready)
- Flags raised: none
- AI legibility rating: clear
- All compared fields correct.

### 10. Poor quality fax (`10-poor-fax.jpg`)

- Verdict: **review** (expected review)
- Flags raised: warn:date.ambiguous, warn:due_date.ambiguous, warn:source.image
- AI legibility rating: clear
- All compared fields correct.
