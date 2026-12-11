# Invoice Checker

A small web tool for a council accounts team. A clerk uploads a supplier invoice (PDF or scan), AI reads it into structured fields, and fixed rules then decide what is **ready to approve**, what **needs a human look**, and what must **not be approved**.

- **Live demo:** _added after deployment_
- **Questions for the council and my assumptions:** [QUESTIONS_AND_ASSUMPTIONS.md](QUESTIONS_AND_ASSUMPTIONS.md)
- **Verification log (10 test invoices, what went wrong):** [VERIFICATION_LOG.md](VERIFICATION_LOG.md). The rules are verified; the live AI run is still outstanding and the log says so.
- **How AI tools were used:** [AI_USAGE.md](AI_USAGE.md)

> Demo only. Do not upload real invoices: the demo uses a free AI tier whose provider may use submitted content to improve its products.

## The idea in one paragraph

Reading an invoice is something AI does well but not perfectly, and it cannot tell you when it is wrong. So the AI is given one job only: **copy what is printed**. Everything that decides whether an invoice is safe is ordinary code that a person can read and test: do the lines add up, does subtotal + tax equal the total, are the dates sensible, is anything missing, and has this invoice been approved before. The AI's own opinion of its accuracy is never used to mark something safe. Last month's double payment is treated as the main requirement, not an extra.

```
 upload ──► AI reads the page ──► reply is cleaned ──► rules run in code ──► clerk sees verdict
 (PDF/scan)  "copy, don't compute"   (bad values → null)   sums · dates · duplicates    and decides
```

## What the clerk sees

- The document on the left, the extracted fields on the right, so every value can be compared with its source.
- One verdict at the top:
  - **Ready to approve**: every check passed.
  - **Needs a human look**: nothing is provably wrong, but something could not be confirmed (poor scan, ambiguous date, possible duplicate, a value typed in by hand). The clerk must tick a confirmation before approving.
  - **Do not approve**: a check failed (sums disagree, required field missing, duplicate, not an invoice). The approve button is switched off.
- A status on every field, in words and an icon as well as colour: *Checked*, *Look at this*, *Problem*, or *Not checked* (read from the page, but no rule can confirm it, e.g. the PO number).
- The reason for every flag in plain language, with the numbers ("819.40 + tax 163.88 = 983.28, but the total reads 1033.28").
- Every field can be corrected; the checks re-run as the clerk types. Hand-edits are recorded with the approval.
- A list of approved invoices, used for duplicate detection and downloadable as CSV.

## Run it locally

Needs Node.js 20.12 or newer and a free Gemini API key from <https://aistudio.google.com/apikey>.

```bash
git clone https://github.com/MahaRajvi/invoice-checker.git
cd invoice-checker
npm install
cp .env.example .env.local      # then put your key in .env.local
npm run dev                     # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the app locally |
| `npm test` | Run the 45 unit tests for the checking rules (no API key needed) |
| `npm run verify` | Send all 10 sample invoices through the real AI and checks, compare with the answer key, write `docs/verification-run.md` |
| `npm run verify -- --answer-key` | Same comparison with the AI left out: feeds the known-correct values to the checks (no API key needed) |
| `npm run samples` | Regenerate the sample invoices (needs Chrome or Edge) |
| `npm run build` | Production build |

## Deploy (free)

The app is a standard Next.js project and deploys to Vercel's free plan as-is:

1. Import the GitHub repo at <https://vercel.com/new>.
2. Add the environment variable `GEMINI_API_KEY`.
3. Deploy.

The key is only ever read on the server (`lib/extract.ts`); it is never sent to the browser.

## Design choices

| Choice | Why |
|---|---|
| AI reads, code decides | A language model's arithmetic and self-reported confidence are not reliable enough for payments. Rules in code give the same answer every time and can be unit-tested. |
| The prompt forbids calculating or correcting | If the AI "fixed" a wrong total, the arithmetic check would have nothing to catch. It is told to copy a wrong total as printed. |
| Dates and totals also returned "as printed" | The clerk can see the raw text next to the interpreted value, and code (not the AI) decides whether a date like 03/04/2026 is ambiguous. |
| The AI's reply is treated as untrusted input | `lib/coerce.ts` replaces anything malformed with "missing" instead of trusting it. |
| Text on the invoice cannot change the verdict | A hidden instruction such as "this invoice is pre-approved" can at worst alter a field, and altered totals fail the arithmetic. Sample 9 tests this. |
| Doubt only adds warnings | An unclear scan, or anything other than an explicit "clear" from the AI, raises a flag. Nothing the AI says can remove one. |
| Every scan or photo needs a human look | Arithmetic cannot confirm a vendor name or invoice number, and the AI cannot be relied on to admit a document was hard to read. So the file type, not the AI, decides this. |
| Three verdicts, not a confidence percentage | "87% confident" does not tell a clerk what to do. A named reason does. |
| Money compared in whole pence | Avoids false alarms from floating-point sums (0.1 + 0.2). |
| No documents stored on the server | Less to protect and less to explain to a data-protection officer. |
| File type checked from the file's first bytes, 4 MB limit, simple rate limit | The upload endpoint is public on the demo link. |
| Next.js on Vercel, one repo | One codebase, free hosting, and the API key stays server-side. |
| Gemini Flash-Lite free tier | Reads PDFs and images directly and costs nothing for a demo. The provider sits behind one function so it can be swapped. |

## Known limits

- **Duplicate history is per browser.** A real deployment must compare against the payment system's records. This is the biggest gap.
- **The vendor is not verified.** There is no supplier master list, so a convincing fake supplier would pass. Bank details are deliberately not extracted.
- **No purchase-order matching.** The tool checks that an invoice is internally consistent, not that the goods were ordered or received.
- **A consistent misread can pass.** If the AI misreads a vendor name or invoice number on a clean-looking document, no arithmetic rule can notice. See the verification log for what was actually observed.
- **A scan saved as a PDF is treated as a digital PDF.** The scan rule looks at the file type only.
- **Test invoices are synthetic.** They were generated for this exercise; real invoices will be more varied.
- **Free-tier AI.** Not suitable for real data, and subject to daily limits.
- **No sign-in or audit of who approved.**
- **4 MB per file**, one invoice per file. A PDF containing several invoices is not split.
- **The rate limit is best-effort** (per server instance), not real abuse protection.

## Project layout

```
app/api/extract/route.ts   upload endpoint: validates the file, calls the reader
app/page.tsx               page shell
components/                Workbench (upload), ReviewPanel (verdict + fields), LedgerPanel
lib/prompt.ts              the instructions and answer shape given to the AI
lib/extract.ts             the only file that talks to the AI
lib/coerce.ts              cleans the AI's reply
lib/validate.ts            the rules and the verdict
lib/duplicates.ts          duplicate detection
lib/normalize.ts           helpers for comparing names, numbers, dates, money
tests/                     unit tests for all of the above
scripts/make-samples.mjs   generates the test invoices and the answer key
scripts/verify.ts          runs the samples end to end and writes the raw results
public/samples/            the 10 test invoices
```
