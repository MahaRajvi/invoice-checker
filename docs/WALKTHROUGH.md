# Walkthrough: how to approach a task like this

Written for someone new to this kind of exercise. It explains what the brief is really asking, the order to work in, how to use AI tools well, and what was built here and why.

## 1. Read the brief twice: once for the task, once for the test

The first reading tells you what to build: upload an invoice, show extracted fields.

The second reading tells you what is being judged. Look at the sentences that are not about features:

| Sentence in the brief | What it is really testing |
|---|---|
| "produce structured data a clerk can **trust**" | Do you know AI output is sometimes wrong, and did you design for that? |
| "Last month one invoice was **paid twice**" | Did you notice the one concrete problem and solve it? |
| "tell what is **safe to approve** and what needs a human look" | Can you turn uncertainty into a clear decision for a non-technical user? |
| "Decide what you need to know, and **write down the questions**" | Do you think about the customer before coding? |
| "state your **assumptions** and carry on" | Can you make progress without being told everything? |
| "You are **responsible for every line**" | If asked about any line, can you explain it? |
| "what the tool got **wrong**, and how you checked it" | Are you honest, and do you test with evidence instead of saying "it works"? |

A submission that extracts fields beautifully but has no duplicate check, no questions and a log saying "all tests passed" has missed most of the marks. A plain-looking tool that handles those points well will beat it.

## 2. Write the questions before the code

Spend the first half hour on [QUESTIONS_AND_ASSUMPTIONS.md](../QUESTIONS_AND_ASSUMPTIONS.md). Imagine a meeting with the council and ask:

- **Data:** may invoices be sent to an outside AI service? (For a council this can decide the whole design.)
- **The incident:** how exactly was the invoice paid twice?
- **The decision:** who approves, and what does "safe" mean to them?
- **The documents:** scans, handwriting, languages, how many pages?
- **The surroundings:** which payment system, who signs in, how many invoices?

For each question write the assumption you will work with. This file then drives the design, and it is one of the four things you must submit anyway.

## 3. Find the one idea that makes the design

Here it is: **the AI reads; ordinary code decides.**

Why not just ask the AI "is this invoice safe?" Because a language model can misread a digit, and it will not know it did. It also cannot be unit-tested, and text printed on an invoice could influence it.

So the work is split:

| Job | Who does it | Why |
|---|---|---|
| Read vendor, number, dates, lines, totals off the page | AI | It is good at reading messy documents |
| Check lines add up to the subtotal | Code | Arithmetic must be exact and repeatable |
| Check subtotal + tax = total | Code | Same |
| Check dates are sensible, required fields exist | Code | Simple rules |
| Check it has not been approved before | Code | This is the double-payment check |
| Final decision | The clerk | A person stays accountable |

A useful side effect: if the AI misreads a number, the sums usually stop adding up, so the arithmetic check catches many reading errors without anyone having to know which digit was wrong.

## 4. Choose boring tools

| Need | Choice | Reason |
|---|---|---|
| Web app + a server to hide the API key | Next.js (TypeScript) | One project gives both the page and the server endpoint |
| Free hosting | Vercel | Deploys a Next.js repo with a few clicks |
| AI that reads PDFs and images | Google Gemini, free tier | Free, and reads documents directly |
| Tests | Vitest | Fast, no setup |

The API key must never reach the browser. That is why there is a server endpoint (`app/api/extract/route.ts`): the browser sends the file to your server, and your server talks to the AI.

## 5. Build in this order

1. **Data shapes first** (`lib/types.ts`): what an invoice is, what a check is, what a verdict is.
2. **The rules, with tests** (`lib/validate.ts`, `lib/duplicates.ts`, `tests/`). These need no AI and no screen, so they are quick to write and prove. Write a test, watch it fail, write the rule, watch it pass.
3. **The AI call** (`lib/prompt.ts`, `lib/extract.ts`, `lib/coerce.ts`). Tell the AI to copy, never to calculate. Treat its reply as untrusted input.
4. **The upload endpoint** (`app/api/extract/route.ts`). Check file size and type.
5. **The screen** (`components/`). Document on one side, fields on the other, verdict on top.
6. **Test invoices** (`scripts/make-samples.mjs`). Include messy ones on purpose.
7. **Verification** (`scripts/verify.ts`). Compare the tool's output with the known answers and write down what was wrong.
8. **Documents.** README, questions, verification log, AI usage.
9. **Publish.** GitHub, then deploy.

Commit after each step with a message that says why, so the history tells the story of the work.

## 6. Using AI tools well

You are allowed to use them, and you should. The skill being judged is directing and checking them.

**Tools you could use**

| Kind | Examples | Good for |
|---|---|---|
| Coding agents that edit files and run commands | Claude Code, Cursor, GitHub Copilot agent, Gemini CLI, OpenAI Codex | Building the whole project step by step |
| Chat assistants | Claude, ChatGPT, Gemini | Talking through the brief, drafting questions for the council, reviewing a design |
| App generators | v0, Bolt, Lovable | A quick first screen (you still have to understand and own the code) |
| Agent add-ons | Planning and test-first workflows, code-review and security-review commands, browser automation | Making the agent plan before coding, test as it goes, and check its own work |

**How to work with a coding agent**

1. **Give it the brief and ask what is being tested** before asking for code.
2. **Make it plan first.** Ask for the design in a few lines and approve it. Do not accept "I'll just start coding".
3. **Ask for tests with the code**, and run them yourself.
4. **Work in small steps** and read each change. If you cannot explain a line, ask the agent to explain it, then decide whether to keep it.
5. **Ask it to attack its own work**: "How could a clerk get a wrong invoice approved with this?" That question is how the hand-edit loophole in this project was found.
6. **Check facts it states about outside services** (model names, limits, prices) against the real documentation or the installed library. AI memory of these goes stale quickly.
7. **Never paste secrets into a chat.** Put the API key in `.env.local` yourself.
8. **Keep a note of what it got wrong.** That becomes your AI-usage note and shows you were in control. See [AI_USAGE.md](../AI_USAGE.md).

**What not to do**

- Do not submit code you have not read.
- Do not let the AI write the verification log from imagination. Run the tests and record what happened.
- Do not hide that you used AI. The brief asks you to say how.

## 7. Verification: prove it, including the failures

A verification log is evidence, not a claim. For each test invoice record: what it was, what the right answer is, what the tool produced, what was wrong, and whether the tool flagged it.

Choose test invoices to break the tool:

| Sample | What it tries to break |
|---|---|
| Clean digital PDF | Baseline: should pass with no flags |
| Total does not add up | The arithmetic check |
| Scanned copy of the first invoice | The duplicate check, and reading a skewed scan |
| Handwritten | Reading handwriting, missing VAT and unit prices |
| Two pages, 34 lines | Skipped lines |
| German format, date 03/04/2026 | Decimal commas, ambiguous dates |
| No invoice number | Missing required field |
| A statement, not an invoice | Paying from the wrong kind of document |
| Hidden text aimed at the AI | Text on the document trying to change the result |
| Poor quality fax | Misread characters |

The most important number is not "fields correct". It is **silent errors**: cases where a value was wrong and the tool still said "ready". Wrong-but-flagged is acceptable; wrong-and-silent is the dangerous case.

Here the answers are known exactly because each test invoice is generated from data, so a script can compare field by field (`npm run verify`).

## 8. Publishing

**GitHub**

```bash
git init                        # create-next-app already does this
git add .
git commit -m "message"
gh repo create invoice-checker --public --source . --push
```

Before pushing, check three things:

- `.env.local` is not in the repo (`git status` should not list it).
- The commits use the email you want public (`git log --format="%an %ae"`).
- The lockfile points only at the public npm registry.

**Deployment (Vercel free plan)**

1. Sign in at vercel.com with the GitHub account.
2. Import the repository.
3. Add the environment variable `GEMINI_API_KEY`.
4. Deploy, open the link, and try a sample invoice.

If deployment is not possible, record a short screen video of the same flow instead.

## 9. The submission checklist

- [ ] GitHub repo, with a README covering setup, design choices, assumptions and known limits
- [ ] Live link (or a screen recording)
- [ ] Questions & Assumptions note
- [ ] Verification log: five or more invoices, messy ones included, what went wrong, how it was checked
- [ ] A note on how AI tools were used

## 10. What an interviewer will probably ask

Be ready to answer these without looking at the code:

- Why does the AI not decide whether an invoice is safe?
- What happens if the AI misreads the total? The vendor name?
- How does the duplicate check work, and where does it fall short?
- What would you need from the council to make this production-ready?
- Show me a mistake the AI made while you were building. How did you catch it?
- What is the worst thing that could still go wrong with this tool?
