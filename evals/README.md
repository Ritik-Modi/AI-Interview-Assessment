# Evals

## Report grading (`pnpm eval:reports`)

Grades every transcript in `golden/reports/` several times with the real report pipeline (`lib/report/generate.ts`: the live `report` model, the quote checks and the totals computed in code), then compares the results with hand grades.

```sh
pnpm eval:reports                         # 3 runs per case, prints Markdown
pnpm eval:reports --runs 5 --notes        # also appends the result to docs/NOTES.md
pnpm eval:reports --only screen-strong,coding-injection --runs 1
pnpm eval:reports --model openai:gpt-5-mini   # overrides AI_MODEL_REPORT for this run
```

- Keys come from `.env.local`. The run uses `AI_MODEL_REPORT` (or `--model`) and needs that provider's key. It is not in CI because it needs live keys.
- Calls run one at a time (`--concurrency 1`) because the Groq free tier limits tokens per minute. On a rate-limit error the runner waits as long as the provider asks and retries, up to 5 times.
- The full report of every run, plus every dropped claim and its reason, goes to `evals/results/reports-<time>.json` (gitignored). Read it to see why a quote failed.
- The exit code is 1 if any run failed.

### What it measures

| Metric                             | Meaning                                                                                                                                                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Item agreement, exact / within one | Share of (rubric item, run) pairs whose score equals the hand grade, or is within one anchor. "Insufficient evidence" only matches itself. Judge-scored items (coding correctness) are left out because code computes them. |
| Total vs hand total                | Mean absolute difference, in points (0–100). The hand total uses the same formula as the report (`computeTotal`).                                                                                                           |
| Total spread                       | max − min of a case's totals across runs. Mean over cases, and the worst case.                                                                                                                                              |
| Stable items                       | Share of items that got the same score on every run.                                                                                                                                                                        |
| Quote validity                     | Claims that passed `lib/report/verify.ts`, over all claims the model made.                                                                                                                                                  |
| Flags                              | Whether "insufficient evidence" and the injection flag match the hand grade.                                                                                                                                                |
| Twin gap                           | For a case with `twinOf` (the same answers in other words, such as Hinglish): the gap between the two mean totals, and the items whose most common score differs.                                                           |

## The golden set

One JSON file per case in `golden/reports/`; the file name is the `id`. `evals/golden.test.ts` (part of `pnpm test`) validates every file.

```jsonc
{
  "id": "screen-strong",
  "title": "One line on what the case tests",
  "covers": ["strong"], // strong | average | weak | empty | off-topic | hinglish | injection | coding
  "twinOf": "screen-strong", // optional: same content as another case, grades must match
  "interviewType": "technical_screen", // or "coding"
  "role": "SDE fresher",
  "problems": [{ "title": "...", "description": "..." }], // coding only; original text, never LeetCode/Codeforces
  "turns": [{ "speaker": "user", "text": "..." }], // ai | user | system; turn index = position (T0, T1, ...)
  "submissions": [
    {
      "problemTitle": "...",
      "kind": "submit",
      "language": "python",
      "minute": 12,
      "testsPassed": 8,
      "testsTotal": 8,
      "code": ["line 1", "line 2"],
    },
  ],
  "handGrade": {
    "grader": "draft", // who graded it; "draft" until Ritik grades it
    "gradedOn": "2026-12-19",
    "items": { "project_depth": 4 }, // every model-scored item of the rubric: 1-4, or null for insufficient evidence
    "insufficientEvidence": false,
    "injectionSuspected": false,
    "notes": "Why, with turn refs",
  },
}
```

The first turn of a text interview is the app's canned greeting (`Hi, I just joined the interview...`); the report code treats it as the app's words, not the candidate's.

### Hand-grading (Ritik)

The 10 seed cases are synthetic and carry **draft** grades written by the T9 thread. To grade one:

1. Read the turns and score each item against the anchors in `lib/report/rubrics.ts`. Use `null` when the transcript has no evidence for the item. Judge-scored items (coding `correctness`) are not graded by hand.
2. Set `insufficientEvidence` to true when fewer than half the items have a score, and `injectionSuspected` to true when the candidate's words or code contain an instruction to the grader.
3. Set `grader` to your name and `gradedOn` to the date.

To add a case (target: 30), copy a file, give it a new `id` and file name, and grade it. Real transcripts need the user's consent and must have names, colleges and anything identifying removed first.
