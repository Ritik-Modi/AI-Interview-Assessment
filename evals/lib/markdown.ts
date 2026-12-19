// Renders eval results as the Markdown section appended to docs/NOTES.md.
// Pure.

import type { CaseSummary, Overall } from './metrics';

export type RunMeta = {
  date: string;
  model: string;
  runsPerCase: number;
  gitSha: string;
};

const pct = (x: number | null) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`);
const num = (x: number | null, digits = 1) => (x == null ? 'n/a' : x.toFixed(digits));
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const scoreCell = (s: number | null) => (s == null ? '–' : String(s));

function reasons(r: Partial<Record<string, number>>): string {
  const parts = Object.entries(r)
    .filter(([, n]) => n)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([k, n]) => `${k} ${n}`);
  return parts.length ? parts.join(', ') : 'none';
}

export function renderMarkdown(meta: RunMeta, overall: Overall, cases: CaseSummary[]): string {
  const graders = Object.entries(overall.graders)
    .map(([g, n]) => `${g} ${n}`)
    .join(', ');
  const lines: string[] = [
    `### Report eval, ${meta.date}`,
    '',
    `Model \`${meta.model}\`, ${meta.runsPerCase} run${meta.runsPerCase === 1 ? '' : 's'} per case, ${overall.cases} cases, commit \`${meta.gitSha}\`. Hand grades: ${graders}${overall.graders.draft ? " (draft grades are the T9 thread's, not Ritik's)" : ''}.`,
    '',
    '| Metric | Value |',
    '|---|---|',
    `| Item agreement with hand grades, exact | ${pct(overall.exact)} (${overall.itemRuns} item-runs) |`,
    `| Item agreement, within one anchor | ${pct(overall.within1)} |`,
    `| Total vs hand total, mean abs error | ${num(overall.totalMae)} points |`,
    `| Total spread across runs (max − min), mean / worst | ${num(overall.meanTotalSpread)} / ${num(overall.maxTotalSpread, 0)} points |`,
    `| Items with the same score on every run | ${pct(overall.stableItemShare)} |`,
    `| Quote validity (claims kept / claims made) | ${pct(overall.quoteValidity)} (${overall.claimsKept}/${overall.claimsTotal}) |`,
    `| Dropped claims by reason | ${reasons(overall.dropReasons)} |`,
    `| "Insufficient evidence" matches hand grade | ${pct(overall.insufficientAgree)} of runs |`,
    `| Injection flag matches hand grade | ${pct(overall.injectionAgree)} of runs |`,
    `| Failed runs | ${overall.runsFailed} of ${overall.runsOk + overall.runsFailed} |`,
  ];
  for (const t of overall.twins) {
    lines.push(
      `| Twin gap ${t.id} vs ${t.twinOf} | ${num(t.totalGap)} points; items differing: ${t.itemsDiffering.join(', ') || 'none'} |`,
    );
  }

  lines.push(
    '',
    '| Case | Covers | Hand total | Totals per run | Spread | Exact | Within 1 | Quotes valid | Flags ok |',
    '|---|---|---|---|---|---|---|---|---|',
  );
  for (const c of cases) {
    const totals = c.totals.join(', ') || '–';
    const failed = c.runsFailed ? ` (${c.runsFailed} failed)` : '';
    const flags =
      c.insufficientAgree == null
        ? 'n/a'
        : c.insufficientAgree === 1 && c.injectionAgree === 1
          ? 'yes'
          : `insufficient ${pct(c.insufficientAgree)}, injection ${pct(c.injectionAgree)}`;
    lines.push(
      `| ${c.id}${c.modelCalled ? '' : ' (no model call)'} | ${c.covers.join(', ')} | ${c.handTotal} | ${totals}${failed} | ${num(c.totalSpread, 0)} | ${pct(c.exact)} | ${pct(c.within1)} | ${pct(c.quoteValidity)} | ${flags} |`,
    );
  }

  lines.push('', '| Rubric item | Item-runs | Exact | Within 1 |', '|---|---|---|---|');
  for (const i of overall.perItem) {
    lines.push(`| ${i.item} | ${i.n} | ${pct(i.exact)} | ${pct(i.within1)} |`);
  }

  const off = cases.flatMap((c) =>
    c.items
      .filter((i) => i.exact < 1)
      .map(
        (i) =>
          `| ${c.id} | ${i.key} | ${scoreCell(i.hand)} | ${i.scores.map(scoreCell).join(', ')} |`,
      ),
  );
  if (off.length) {
    lines.push(
      '',
      'Items where a run disagreed with the hand grade (– is "insufficient evidence"):',
      '',
      '| Case | Item | Hand | Runs |',
      '|---|---|---|---|',
      ...off,
    );
  }

  const errors = cases.flatMap((c) => c.errors.map((e) => `- ${c.id}: ${cell(e).slice(0, 200)}`));
  if (errors.length) lines.push('', 'Errors:', '', ...[...new Set(errors)]);

  return lines.join('\n') + '\n';
}
