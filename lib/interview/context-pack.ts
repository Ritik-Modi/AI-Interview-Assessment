// =====================================================================
// context-pack.ts — what the interviewer knows before the session starts.
//
// Assembled once per interview (plan §4.4, "Not RAG"): a resume digest of
// about 800 tokens, 3–5 project cards, the top 5 weak skills and the round
// plan. Stored on interviews.context_pack and rendered into the stable
// system prompt, so it is the same on every turn (prompt caching).
// Pure: limits are applied here, not trusted from the model.
// =====================================================================

import { z } from 'zod';
import type { InterviewType } from '@/lib/db/schema';
import { buildRoundPlan, type RoundPlan } from './round';

/** ~4 characters per token, so about 800 tokens. */
export const DIGEST_MAX_CHARS = 3200;
export const MAX_PROJECT_CARDS = 5;
export const MAX_WEAK_SKILLS = 5;

// Plain types only: provider structured-output modes don't all support
// length limits. normalizeProjectCards() applies them.
export const projectCardSchema = z.object({
  name: z.string(),
  summary: z.string().describe('1-2 sentences: what it does and for whom'),
  stack: z.array(z.string()),
  role: z.string().describe("The candidate's own role or contribution, or empty"),
  highlights: z.array(z.string()).describe('Concrete numbers, results or hard parts'),
});

export type ProjectCard = z.infer<typeof projectCardSchema>;

const cut = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Trim, cap and dedupe project cards from the parse model (or from stored JSON). */
export function normalizeProjectCards(raw: unknown): ProjectCard[] {
  const parsed = z.array(projectCardSchema).safeParse(raw);
  if (!parsed.success) return [];
  const seen = new Set<string>();
  const cards: ProjectCard[] = [];
  for (const c of parsed.data) {
    const name = cut(c.name, 80);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    cards.push({
      name,
      summary: cut(c.summary, 300),
      stack: [...new Set(c.stack.map((s) => cut(s, 40)).filter(Boolean))].slice(0, 8),
      role: cut(c.role, 160),
      highlights: c.highlights
        .map((h) => cut(h, 160))
        .filter(Boolean)
        .slice(0, 3),
    });
    if (cards.length === MAX_PROJECT_CARDS) break;
  }
  return cards;
}

/** The resume summary plus skills, cut at a sentence boundary to about 800 tokens. */
export function resumeDigest(summary: string | null, skills: string[] | null): string | null {
  const text = (summary ?? '').replace(/\s+/g, ' ').trim();
  const skillLine = skills?.length ? `Skills: ${skills.join(', ')}.` : '';
  if (!text && !skillLine) return null;
  const room = DIGEST_MAX_CHARS - (skillLine ? skillLine.length + 1 : 0);
  let body = text;
  if (body.length > room) {
    const head = body.slice(0, room);
    const stop = head.lastIndexOf('. ');
    body = stop > room / 2 ? head.slice(0, stop + 1) : `${head.slice(0, room - 1)}…`;
  }
  return [body, skillLine].filter(Boolean).join('\n');
}

export type ContextPack = {
  v: 1;
  type: InterviewType;
  role: string;
  resumeDigest: string | null;
  projects: ProjectCard[];
  weakSkills: string[];
  plan: RoundPlan;
};

export function buildContextPack(input: {
  type: InterviewType;
  role: string;
  resume: { summary: string | null; skills: string[] | null } | null;
  projects: unknown;
  weakSkills: string[];
  /** Start with the 3-minute warm-up (round.ts WARM_UP_PHASE). */
  warmUp?: boolean;
}): ContextPack {
  const projects = normalizeProjectCards(input.projects);
  const weakSkills = [...new Set(input.weakSkills.map((s) => s.trim()).filter(Boolean))].slice(
    0,
    MAX_WEAK_SKILLS,
  );
  return {
    v: 1,
    type: input.type,
    role: input.role,
    resumeDigest: input.resume ? resumeDigest(input.resume.summary, input.resume.skills) : null,
    projects,
    weakSkills,
    plan: buildRoundPlan(input.type, {
      projectNames: projects.map((p) => p.name),
      weakSkills,
      warmUp: input.warmUp,
    }),
  };
}
