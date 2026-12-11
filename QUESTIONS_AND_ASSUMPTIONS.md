# Questions & Assumptions

The brief leaves a lot open. These are the questions I would put to the council before building for real, in the order that would change the design most. Next to each is what I assumed so I could carry on.

## 1. Data protection and where the invoices may go

| Question | Why it matters | What I assumed |
|---|---|---|
| May supplier invoices be sent to a third-party AI service at all? Which countries may the data be processed in? | Invoices carry bank details, names and sometimes personal data of sole traders. A council is bound by UK GDPR and its own data-protection officer. | **Not for the demo.** The demo uses Gemini's free tier, where Google says content is used to improve its products. That is unacceptable for real invoices, so the page tells users not to upload real ones and all test invoices are made up. |
| Is there an approved AI supplier or a requirement to host in the UK? | Decides the provider, the contract (paid tier with no training on data) and possibly a self-hosted model. | The AI call sits behind one function (`lib/extract.ts`), so the provider can be swapped without touching the checks or the screen. |
| How long must invoices and the approval record be kept, and who may see them? | Councils have retention schedules and audit duties. | The demo stores **no** documents. The server passes the file to the AI and drops it. Only the approved fields are kept, in the clerk's own browser. |

## 2. The double payment

| Question | Why it matters | What I assumed |
|---|---|---|
| How did last month's double payment happen? Same PDF entered twice, a PDF and a paper copy, a statement paid as an invoice, or two clerks? | Each cause needs a different check. | I covered the four I think most likely: identical file, same vendor + invoice number from a different file, look-alike number (O/0, I/1, leading zeros), and same vendor + date + amount under a new number. A statement is recognised as "not an invoice" and blocked. |
| Can the tool read the payment system's history of paid invoices? | Duplicate detection is only as good as the history it compares against. | **No access.** The demo compares against invoices approved in the same browser. This is the biggest gap between the demo and a real deployment. |
| What counts as "the same invoice"? Is an invoice number unique per supplier, or do suppliers reuse them each year? | Decides whether a number match is a hard block or a warning. | Same vendor + same number is a hard block. |

## 3. What "safe to approve" means

| Question | Why it matters | What I assumed |
|---|---|---|
| Who approves, and is there a value above which a second person must sign? | "Safe" is a policy decision, not a technical one. | One clerk decides. No value threshold. The tool never approves anything by itself. |
| Must every invoice match a purchase order and a goods-received note (three-way match)? | This is the standard control against paying for things not ordered or not delivered. | **Out of scope.** The PO number is extracted and shown as "not checked". |
| Is there a supplier master list with bank details and VAT numbers? | Checking the vendor against it would catch fake suppliers and changed bank details, the most common invoice fraud. | **No list available.** The vendor name is read but cannot be verified. Bank details are deliberately not extracted, so the tool cannot become a route for bank-detail fraud. |
| What rounding tolerance is acceptable on totals? | A penny of rounding should not block an invoice; £50 should. | 1p per line, 2p on totals. |
| When a clerk corrects a value, does that need a second check? | A clerk could type over a figure until the sums pass. | Any hand-edit forces an explicit confirmation and is recorded with the approval. |

## 4. The invoices themselves

| Question | Why it matters | What I assumed |
|---|---|---|
| What mix arrives: digital PDFs, scans, phone photos, handwriting? How many pages at most? | Drives accuracy expectations and file-size limits. | All of them. Limit of 4 MB per file (a free-hosting limit). |
| Which currencies and languages? | Decimal commas and foreign words change how numbers are read. | Mostly GBP and English, occasionally EUR. Tested with one German invoice. |
| How do you want ambiguous dates such as 03/04/2026 handled? | It can be 3 April or 4 March. | Read day-first (UK), and always flagged for a human look. |
| Are credit notes and statements sent to the same inbox? | Paying a statement is a classic cause of double payment. | Yes. Both are recognised and blocked from approval. |
| Do some invoices carry several VAT rates or zero-rated lines? | A single-rate check would raise false alarms. | Possible, so a VAT-rate mismatch only warns; it never blocks. |

## 5. Fitting into the council's work

| Question | Why it matters | What I assumed |
|---|---|---|
| Which payment system is used, and how should approved data reach it (file import, API)? | Retyping from this tool into another screen would reintroduce the typing errors. | Unknown. Approved invoices can be downloaded as CSV. |
| How do staff sign in, and is an audit trail of who approved what required? | Needed for any real finance tool. | **No sign-in in the demo.** It records what was approved, when, and which fields were hand-edited, but not by whom. |
| What volume and speed are expected? "Hundreds a week" is about 60 to 100 a day. | Free AI tiers have daily limits. | One invoice at a time, 5 to 20 seconds each. Fine for a demo, not sized for production. |
| Accessibility standard? | UK public bodies must meet WCAG 2.2 AA. | Status is never shown by colour alone (icon + words), all inputs are labelled and keyboard-reachable. Not formally audited. |
| What happens when the AI service is down? | Payments cannot stop. | The tool says so plainly and the clerk falls back to manual entry. |

## What I deliberately did not build

- No automatic approval. The tool sorts invoices into "ready", "needs a look" and "do not approve"; a person always presses the button.
- No use of the AI's own confidence to mark anything as safe. It is only ever used to add warnings.
- No extraction of bank details.
- No sign-in, database or payment-system link. Each needs an answer from the council first.
