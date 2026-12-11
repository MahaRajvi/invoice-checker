# How AI tools were used

The brief welcomes AI tools and asks for an honest account. This is it.

## Tools

| Tool | Used for |
|---|---|
| **Claude Code** (Anthropic's coding agent, desktop app) | Planning, writing the code, tests and documents, running commands, driving a browser to test the screen |
| **Google Gemini API** (`gemini-3.5-flash-lite`, free tier) | The invoice reader inside the product (written, not yet run live; see the verification log) |
| Chrome via `playwright-core` | Rendering the made-up test invoices to PDF and to scan-like images |

## How the work was split

**Agreed before any code was written** (proposed by the agent as a short design, approved by a person)

- The core principle: AI reads, code decides.
- That the double payment is the main requirement.
- The three verdicts and what each one allows the clerk to do.
- The stack and the provider.

**Decided by a person**

- To go ahead with that design.
- That the repository is public, and under which account.

**Done by the coding agent, then checked**

- Scaffolding the Next.js project and writing the TypeScript.
- Writing the unit tests alongside the rules.
- Generating the ten test invoices from data objects, so the correct answer for each is known exactly.
- Driving the running app in a browser to test upload, editing, approval and the duplicate check.
- Drafting these documents.

**Not delegated to the AI's judgment**

- Whether an invoice is safe. That is decided by tested code.
- Whether the tool works. That is decided by `npm test` and `npm run verify`, whose raw output is committed unedited.

## What the AI got wrong while building, and how it was caught

Being responsible for every line means knowing where the tool slipped. Each of these happened during the build.

| What went wrong | How it was caught | Fix |
|---|---|---|
| The first commit was authored with the wrong (work) email address, picked up from the machine's global git settings | Inspecting the commit before anything was pushed | Repository-level git identity set; commit re-authored |
| Currency clean-up cut text to three letters first, so the word "pounds" became the "currency code" `POU` | A unit test written for malformed AI replies | Validate the whole string, then accept only three letters |
| The first number parser would have turned the text `1.234,56` into `1.23456` | Re-reading the function before writing its test | Ambiguous separators are now rejected, not guessed |
| The VAT-rate check raised a false alarm on invoices with a discount | A unit test for delivery charges and discounts | Accept the common taxable bases; the rule only warns |
| A zero-or-negative total was reported twice | Reading the code against its test | One code path |
| A clerk could type over the printed total until the sums passed, and the tool then said "Ready to approve" | Using the app in a browser | Any hand-edit now forces confirmation and is recorded; test added |
| The handwritten invoice was only flagged if the AI itself reported it as hard to read, the kind of self-report the design says not to rely on | Running the rules against the answer key for all ten samples | New rule: every scan or photo needs a human look, whatever the AI says |
| One `git add` failed on a wrong path and a commit silently missed two folders | Checking `git status` after committing | Commits redone before pushing |
| A web summary of the Gemini documentation gave conflicting model names and method names | Reading the installed SDK's own type definitions instead of trusting the summary | Code written against the installed version |

Mistakes made by the invoice reader itself are in [VERIFICATION_LOG.md](VERIFICATION_LOG.md).

## Checks that were run

- `npm test`: 45 unit tests on the rules, duplicate detection and input clean-up.
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: all clean.
- Manual browser test of the full flow: upload, blocked verdict, correcting a value, confirmation, approval, duplicate on re-upload.
- `npm run verify -- --answer-key`: the rules run against all ten sample invoices using their known-correct values.
- **Not yet run:** `npm run verify` with the real AI reader. It needs a Gemini API key. The code that calls Gemini is type-checked against the installed library but has not made a live call.

## What a reviewer should still be sceptical about

- The test invoices were generated, not collected. Real invoices are messier.
- The same AI family that wrote the code also helped choose the test cases, so the tests may share its blind spots. The verification log lists the cases I think are still missing.
