// Rubric definitions for interview reports (plan §7.3). Each item has
// written 1–4 anchors, so a score means the same thing on every report.
//
// The code here is the source of truth. A rubric is copied into the
// `rubrics` table the first time a report uses it, and every
// rubric_scores row points at that copy. Changing anchors, weights or
// items changes what a score means: bump `version` (which changes the id)
// instead of editing a published rubric in place.

import type { InterviewType } from '@/lib/db/schema';

export type Score = 1 | 2 | 3 | 4;

export type RubricItem = {
  key: string;
  label: string;
  /** What the item measures, shown to the model and on the report. */
  description: string;
  /** Relative weight in the total. */
  weight: number;
  /** Who scores it: the report model, or code from the judge results. */
  scoredBy: 'model' | 'judge';
  anchors: Record<Score, string>;
};

export type Rubric = {
  id: string;
  interviewType: InterviewType;
  version: number;
  title: string;
  items: RubricItem[];
};

const technicalScreen: Rubric = {
  id: 'technical_screen.v1',
  interviewType: 'technical_screen',
  version: 1,
  title: 'Technical screen',
  items: [
    {
      key: 'project_depth',
      label: 'Project depth and ownership',
      description:
        'How well the candidate explains their own projects: what they built, why, the design choices and what they would change.',
      weight: 3,
      scoredBy: 'model',
      anchors: {
        1: 'Names projects or tools only. Cannot say what they personally did or how it works.',
        2: 'Describes what the project does, but stays general. Little on their own part or on design choices.',
        3: 'Explains their own part and at least one design choice with a reason. Answers follow-ups with some detail.',
        4: 'Explains the architecture, trade-offs they weighed, problems they hit and how they fixed them, with specifics such as numbers or failure cases.',
      },
    },
    {
      key: 'technical_accuracy',
      label: 'Technical accuracy',
      description:
        'Whether the CS fundamentals and technical statements the candidate makes are correct.',
      weight: 3,
      scoredBy: 'model',
      anchors: {
        1: 'Key statements are wrong, or the candidate cannot answer basic questions in the area.',
        2: 'Gets the basic idea but makes noticeable errors or stays at definition level.',
        3: 'Correct on the questions asked, with minor gaps when probed.',
        4: 'Correct and precise, and explains why, including edge cases or how it works underneath.',
      },
    },
    {
      key: 'problem_solving',
      label: 'Reasoning and trade-offs',
      description:
        'How the candidate reasons through an open question: breaking it down, comparing options and justifying a choice.',
      weight: 2,
      scoredBy: 'model',
      anchors: {
        1: 'Jumps to an answer without reasoning, or cannot make progress even with hints.',
        2: 'Some reasoning, but considers only one option or needs heavy hints.',
        3: 'Breaks the problem down and compares at least two options with reasons.',
        4: 'Structured reasoning, weighs trade-offs (cost, scale, failure) and checks their own answer.',
      },
    },
    {
      key: 'communication',
      label: 'Clarity of explanation',
      description:
        'Whether answers are clear, structured and to the point. Accent, grammar and Hinglish never count against this.',
      weight: 2,
      scoredBy: 'model',
      anchors: {
        1: 'Answers are hard to follow or do not address the question.',
        2: 'Addresses the question but rambles or skips steps.',
        3: 'Clear and mostly structured answers that stay on the question.',
        4: 'Concise, well-structured answers, with examples where they help.',
      },
    },
  ],
};

const coding: Rubric = {
  id: 'coding.v1',
  interviewType: 'coding',
  version: 1,
  title: 'Coding round',
  items: [
    {
      key: 'correctness',
      label: 'Correctness',
      description: 'Share of tests passed on submitted solutions, including hidden tests.',
      weight: 3,
      scoredBy: 'judge',
      anchors: {
        1: 'Submitted solutions pass fewer than 30% of tests.',
        2: 'Submitted solutions pass 30–69% of tests.',
        3: 'Submitted solutions pass 70–99% of tests.',
        4: 'Every submitted solution passes all tests.',
      },
    },
    {
      key: 'approach',
      label: 'Approach and algorithm',
      description:
        'Whether the chosen algorithm and data structures fit the problem, as seen in the code and the explanation.',
      weight: 2,
      scoredBy: 'model',
      anchors: {
        1: 'No workable approach, or an approach that cannot solve the problem.',
        2: 'A brute-force or partly correct approach without noticing better options.',
        3: 'A suitable approach for the constraints, with minor inefficiencies.',
        4: 'A clean, efficient approach, chosen deliberately over alternatives.',
      },
    },
    {
      key: 'complexity',
      label: 'Complexity analysis',
      description: 'Whether the candidate states and reasons about time and space complexity.',
      weight: 1,
      scoredBy: 'model',
      anchors: {
        1: 'No complexity stated, or a wrong one.',
        2: 'States a complexity without reasoning, or only for time.',
        3: 'Correct time and space complexity with brief reasoning.',
        4: 'Correct analysis, and explains how to improve it or why it is optimal.',
      },
    },
    {
      key: 'code_quality',
      label: 'Code quality',
      description: 'Readability of the submitted code: names, structure, edge cases handled.',
      weight: 1,
      scoredBy: 'model',
      anchors: {
        1: 'Hard to read; edge cases ignored.',
        2: 'Works but is messy: unclear names, repeated logic.',
        3: 'Readable, sensible names, main edge cases handled.',
        4: 'Clean and idiomatic, with edge cases handled deliberately.',
      },
    },
    {
      key: 'communication',
      label: 'Explaining while coding',
      description:
        'Whether the candidate explains their plan and decisions out loud. Accent, grammar and Hinglish never count against this.',
      weight: 1,
      scoredBy: 'model',
      anchors: {
        1: 'Codes silently or cannot explain the code when asked.',
        2: 'Explains only when prompted, briefly.',
        3: 'Explains the plan before coding and answers questions clearly.',
        4: 'Talks through the plan, trade-offs and testing without being asked.',
      },
    },
  ],
};

export const RUBRICS: Record<InterviewType, Rubric> = {
  technical_screen: technicalScreen,
  coding,
};

export function rubricFor(type: InterviewType): Rubric {
  return RUBRICS[type];
}
