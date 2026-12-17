'use client';
// Problem statement for the coding round (IDE left pane and the phone notice).
// Linked problems (LeetCode, Codeforces) never show statement text, only a link.
import { ArrowSquareOut } from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { Badge } from '@/app/src/components/ui/badge';

export interface CodingProblem {
  id: string;
  source: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  tags: string[];
  description: string;
  url: string;
  examples?: { input: string; output: string }[];
}

const DIFF_BADGE = { easy: 'lime', medium: 'yellow', hard: 'pink' } as const;
const LINKED: Record<string, string> = { leetcode: 'LeetCode', codeforces: 'Codeforces' };

function sourceLabel(p: CodingProblem): string {
  if (LINKED[p.source]) return LINKED[p.source];
  if (p.source === 'custom') return 'Original problem';
  if (p.url.includes('donnemartin/interactive-coding-challenges'))
    return 'interactive-coding-challenges by Donne Martin (Apache-2.0)';
  if (p.source === 'github') return 'GitHub dataset';
  return p.source;
}

export function ProblemBody({ problem: p }: { problem: CodingProblem }) {
  const linked = LINKED[p.source];
  return (
    <div>
      <h2 className="font-display text-2xl font-bold tracking-tight">{p.title}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge variant={DIFF_BADGE[p.difficulty] ?? 'yellow'} className="capitalize">
          {p.difficulty}
        </Badge>
        {p.tags.slice(0, 5).map((t) => (
          <Badge key={t} variant="outline">
            {t}
          </Badge>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-3">
        Source:{' '}
        {p.url ? (
          <a
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-ink-3/40 underline-offset-2 hover:text-ink"
          >
            {sourceLabel(p)}
          </a>
        ) : (
          sourceLabel(p)
        )}
      </p>

      {linked ? (
        <div className="mt-4 rounded-2xl border bg-secondary/60 p-4 text-sm text-ink-2">
          This problem lives on {linked}. Read the statement there, then solve it here.
          {p.url && (
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex items-center gap-1 font-semibold text-ink"
            >
              Open on {linked} <ArrowSquareOut weight="bold" className="size-4" />
            </a>
          )}
        </div>
      ) : (
        <>
          <p className="mt-4 leading-relaxed whitespace-pre-wrap text-ink-2">
            {p.description || 'No description available. Visit the problem link for full details.'}
          </p>
          <p className="mt-3 text-sm text-ink-3">
            Read input from stdin and print the answer to stdout.
          </p>

          {p.examples?.map((ex, i) => (
            <div key={i} className="mt-5">
              <div className="mb-1.5 text-sm font-semibold">Example {i + 1}</div>
              <div className="space-y-2 rounded-2xl border bg-secondary/60 p-3 font-mono text-[12.5px]">
                <IoBlock label="Input:" value={ex.input} />
                <IoBlock label="Output:" value={ex.output} />
              </div>
            </div>
          ))}

          {p.url && (
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink"
            >
              View original problem <ArrowSquareOut weight="bold" className="size-4" />
            </a>
          )}
        </>
      )}
    </div>
  );
}

export function IoBlock({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'pass' | 'fail';
}) {
  return (
    <div className="min-w-0">
      <div className="font-sans text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
        {label}
      </div>
      <pre
        className={cn(
          'mt-0.5 break-words whitespace-pre-wrap text-ink',
          tone === 'pass' && 'text-pass',
          tone === 'fail' && 'text-fail',
        )}
      >
        {value}
      </pre>
    </div>
  );
}
