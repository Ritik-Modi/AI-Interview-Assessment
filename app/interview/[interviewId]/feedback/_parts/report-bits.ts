// Shapes and small helpers shared by the v1 and v2 report views.

import type { ReportView } from '@/lib/report/view';

/** GET/POST /api/interviews/[id]/feedback → feedback. */
export type Feedback = {
  id: string;
  interview_id: string;
  score: number | null;
  summary: string | null;
  strengths: string[] | null;
  weaknesses: string[] | null;
  weak_tags: string[];
  suggestions: string[] | null;
  model: string | null;
  created_at: string;
};

/** GET /api/interviews/[id] → interview. */
export type Interview = {
  id: string;
  type: 'technical_screen' | 'coding';
  role: string;
  started_at: string;
  ended_at: string | null;
};

export type { ReportView };

const ACRONYMS = new Set([
  'db',
  'api',
  'sql',
  'os',
  'oop',
  'dsa',
  'js',
  'llm',
  'rag',
  'css',
  'html',
]);

/** 'db-indexing' → 'DB indexing'; mid-sentence: 'time-complexity' → 'time complexity' */
export function tagLabel(tag: string, capitalise = true) {
  return tag
    .split('-')
    .filter(Boolean)
    .map((w, i) =>
      ACRONYMS.has(w)
        ? w.toUpperCase()
        : i === 0 && capitalise
          ? w[0].toUpperCase() + w.slice(1)
          : w,
    )
    .join(' ');
}

export const TAG_TINT = ['teal', 'pink', 'violet', 'orange', 'blue'] as const;

export function verdict(score: number) {
  if (score >= 75) return { label: 'Strong', cls: 'bg-brand-lime' };
  if (score >= 50) return { label: 'Getting there', cls: 'bg-brand-yellow' };
  return { label: 'Needs work', cls: 'bg-brand-pink' };
}

export function dateLine(interview: Interview | null) {
  if (!interview?.started_at) return null;
  const start = new Date(interview.started_at);
  const date = start.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (!interview.ended_at) return date;
  const mins = Math.round((new Date(interview.ended_at).getTime() - start.getTime()) / 60000);
  return mins > 0 ? `${date} · ${mins} min` : date;
}

/** "T4" → "Turn 4", "S1" → "Submission 1". */
export function refLabel(ref: string) {
  const n = ref.slice(1);
  return ref.startsWith('S') ? `Submission ${n}` : `Turn ${n}`;
}

export function sourceLabel(source: string | undefined) {
  if (source === 'candidate') return 'You';
  if (source === 'interviewer') return 'Interviewer';
  if (source === 'submission') return 'Your code';
  return 'App';
}
