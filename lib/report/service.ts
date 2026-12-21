import 'server-only';
// Glue between the report routes, the repo and the pure report modules.

import type { LanguageModel } from 'ai';
import { getTranscript } from '@/lib/db/repo/interviews';
import {
  ensureRubric,
  getReport,
  getRubric,
  listReportSubmissions,
  saveReport,
  type Report,
} from '@/lib/db/repo/reports';
import type { Feedback, Interview, RubricRow } from '@/lib/db/schema';
import { scoredFromTurn } from '@/lib/interview/round';
import { codingProblems } from './coding';
import { buildEvidence, type Evidence, type SubmissionInput } from './evidence';
import { generateReport } from './generate';
import { rubricFor } from './rubrics';
import { toReportView, type ReportView } from './view';

type Loaded = {
  turns: Awaited<ReturnType<typeof getTranscript>>;
  submissions: SubmissionInput[];
  problems: { title: string; description: string }[];
};

async function loadSession(userId: string, interviewId: string): Promise<Loaded> {
  const [turns, subs] = await Promise.all([
    getTranscript(userId, interviewId),
    listReportSubmissions(userId, interviewId),
  ]);
  const problems = new Map<string, { title: string; description: string }>();
  for (const s of subs) {
    if (s.problem_id && s.problem_title && !problems.has(s.problem_id)) {
      problems.set(s.problem_id, {
        title: s.problem_title,
        description: s.problem_description ?? '',
      });
    }
  }
  return { turns, submissions: subs, problems: [...problems.values()] };
}

/** Grades the interview and stores the report. Returns the stored report. */
export async function createReport(
  userId: string,
  interview: Interview,
  opts: { model?: LanguageModel } = {},
): Promise<Report | null> {
  const rubric = rubricFor(interview.type);
  const session = await loadSession(userId, interview.id);
  // Warm-up answers are not graded (T12); an interview that ended during the
  // warm-up has nothing to grade.
  const plan = interview.context_pack?.plan;
  const from = plan ? scoredFromTurn(plan, interview.round_state) : 0;
  const turns = from === null ? [] : session.turns.filter((t) => t.turn_index >= from);
  const { report, model } = await generateReport(
    {
      rubric,
      interviewType: interview.type,
      role: interview.role,
      turns,
      submissions: session.submissions,
      problems: session.problems,
    },
    opts,
  );

  await ensureRubric(rubric);
  const strengths = report.items.flatMap((i) =>
    i.claims.filter((c) => c.kind === 'strength').map((c) => c.text),
  );
  const weaknesses = report.items.flatMap((i) =>
    i.claims.filter((c) => c.kind === 'weakness').map((c) => c.text),
  );
  return saveReport(
    userId,
    {
      interview_id: interview.id,
      rubric_id: rubric.id,
      score: report.total,
      summary: report.summary,
      strengths: strengths.slice(0, 5),
      weaknesses: weaknesses.slice(0, 5),
      weak_tags: report.weakTags,
      suggestions: report.suggestions,
      model,
      insufficient_evidence: report.insufficientEvidence,
      injection_suspected: report.injectionSuspected,
      claims_total: report.claimsTotal,
      claims_dropped: report.claimsDropped,
    },
    report.items.map((i) => ({
      item_key: i.key,
      score: i.score,
      scored_by: i.scoredBy,
      claims: i.claims,
    })),
  );
}

export type ReportPayload = { feedback: Feedback; report: ReportView | null };

/** The API payload: the header row, plus the rubric view for v2 reports. */
export async function reportPayload(
  userId: string,
  interviewId: string,
): Promise<ReportPayload | null> {
  const stored = await getReport(userId, interviewId);
  if (!stored) return null;
  const rubricId = stored.feedback.rubric_id;
  const rubric = rubricId ? await getRubric(rubricId) : null;
  if (!rubric) return { feedback: stored.feedback, report: null };
  const session = await loadSession(userId, interviewId);
  return {
    feedback: stored.feedback,
    report: toReportView({
      ...stored,
      rubric,
      evidence: buildEvidence(session.turns, session.submissions),
      problems: codingProblems(session.submissions),
    }),
  };
}

/** Evidence and stored report for the chat route, or null. */
export async function chatContext(
  userId: string,
  interviewId: string,
): Promise<{ stored: Report; rubric: RubricRow; evidence: Evidence[] } | null> {
  const stored = await getReport(userId, interviewId);
  const rubric = stored?.feedback.rubric_id ? await getRubric(stored.feedback.rubric_id) : null;
  if (!stored || !rubric) return null;
  const session = await loadSession(userId, interviewId);
  return { stored, rubric, evidence: buildEvidence(session.turns, session.submissions) };
}
