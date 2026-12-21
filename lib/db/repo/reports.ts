// Rubric reports (T8): the feedback header row, per-item rubric_scores and
// report_flags. Like the other child tables these have no user_id; every
// read joins interviews and every write checks interview ownership first.
// A foreign or unknown interview looks the same as a missing one.

import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import type { Rubric } from '@/lib/report/rubrics';
import { getDb } from '../client';
import {
  codeSubmissions,
  feedback,
  interviews,
  problems,
  reportFlags,
  reportRatings,
  rubricScores,
  rubrics,
  type Feedback,
  type NewFeedback,
  type ReportFlag,
  type ReportRating,
  type RubricRow,
  type RubricScore,
  type StoredClaim,
  type StoredRubricItem,
} from '../schema';
import { isUuid } from './ids';
import { getFeedback, getInterview } from './interviews';

/** Copies a rubric version into the table if it isn't there yet. */
export async function ensureRubric(rubric: Rubric): Promise<void> {
  await getDb()
    .insert(rubrics)
    .values({
      id: rubric.id,
      interview_type: rubric.interviewType,
      version: rubric.version,
      title: rubric.title,
      items: rubric.items.map<StoredRubricItem>((i) => ({
        key: i.key,
        label: i.label,
        description: i.description,
        weight: i.weight,
        scoredBy: i.scoredBy,
        anchors: { '1': i.anchors[1], '2': i.anchors[2], '3': i.anchors[3], '4': i.anchors[4] },
      })),
    })
    .onConflictDoNothing();
}

/** A stored rubric version (not user-owned), or null. */
export async function getRubric(id: string): Promise<RubricRow | null> {
  const [row] = await getDb().select().from(rubrics).where(eq(rubrics.id, id)).limit(1);
  return row ?? null;
}

export type ReportScoreInput = {
  item_key: string;
  score: number | null;
  scored_by: 'model' | 'judge';
  claims: StoredClaim[];
};

export type Report = { feedback: Feedback; scores: RubricScore[]; flags: ReportFlag[] };

/**
 * Stores a report (feedback header + item scores) in one transaction and
 * sets the interview's score to the total. If a report already exists (two
 * requests raced), the stored one wins and is returned. Null if the
 * interview isn't the user's.
 */
export async function saveReport(
  userId: string,
  header: NewFeedback & { rubric_id: string },
  scores: ReportScoreInput[],
): Promise<Report | null> {
  if (!(await getInterview(userId, header.interview_id))) return null;
  await getDb().transaction(async (tx) => {
    const [row] = await tx.insert(feedback).values(header).onConflictDoNothing().returning();
    if (!row) return;
    if (scores.length > 0) {
      await tx.insert(rubricScores).values(
        scores.map((s) => ({
          interview_id: header.interview_id,
          rubric_id: header.rubric_id,
          ...s,
        })),
      );
    }
    await tx
      .update(interviews)
      .set({ score: header.score ?? null })
      .where(and(eq(interviews.id, header.interview_id), eq(interviews.user_id, userId)));
  });
  return getReport(userId, header.interview_id);
}

/** The report with its item scores and flags, or null. */
export async function getReport(userId: string, interviewId: string): Promise<Report | null> {
  const fb = await getFeedback(userId, interviewId);
  if (!fb) return null;
  const db = getDb();
  const scores = await db
    .select(getTableColumns(rubricScores))
    .from(rubricScores)
    .innerJoin(interviews, eq(interviews.id, rubricScores.interview_id))
    .where(and(eq(rubricScores.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(rubricScores.created_at));
  const flags = await db
    .select(getTableColumns(reportFlags))
    .from(reportFlags)
    .innerJoin(interviews, eq(interviews.id, reportFlags.interview_id))
    .where(and(eq(reportFlags.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(reportFlags.created_at));
  return { feedback: fb, scores, flags };
}

/**
 * Records that the user thinks a claim is wrong. Flagging again updates the
 * reason. Null if the interview isn't the user's, or the score or claim
 * doesn't belong to it.
 */
export async function flagClaim(
  userId: string,
  interviewId: string,
  input: { rubricScoreId: string; claimIndex: number; reason?: string | null },
): Promise<ReportFlag | null> {
  if (!isUuid(interviewId) || !isUuid(input.rubricScoreId)) return null;
  const db = getDb();
  const [score] = await db
    .select({ id: rubricScores.id, claims: rubricScores.claims })
    .from(rubricScores)
    .innerJoin(interviews, eq(interviews.id, rubricScores.interview_id))
    .where(
      and(
        eq(rubricScores.id, input.rubricScoreId),
        eq(rubricScores.interview_id, interviewId),
        eq(interviews.user_id, userId),
      ),
    )
    .limit(1);
  const claim = score?.claims[input.claimIndex];
  if (!score || !claim) return null;
  const reason = input.reason?.trim() || null;
  const [row] = await db
    .insert(reportFlags)
    .values({
      interview_id: interviewId,
      rubric_score_id: score.id,
      claim_index: input.claimIndex,
      claim_text: claim.text,
      reason,
    })
    .onConflictDoUpdate({
      target: [reportFlags.rubric_score_id, reportFlags.claim_index],
      set: { reason },
    })
    .returning();
  return row;
}

export type ReportSubmission = {
  problem_id: string | null;
  problem_title: string | null;
  problem_description: string | null;
  kind: 'run' | 'submit';
  language: string;
  code: string;
  tests_passed: number | null;
  tests_total: number | null;
  eval_summary: string | null;
  created_at: Date;
};

/** The interview's runs and submits with their problem's title, oldest first; [] if not the user's. */
export async function listReportSubmissions(
  userId: string,
  interviewId: string,
): Promise<ReportSubmission[]> {
  if (!isUuid(interviewId)) return [];
  return getDb()
    .select({
      problem_id: codeSubmissions.problem_id,
      problem_title: problems.title,
      problem_description: problems.description,
      kind: codeSubmissions.kind,
      language: codeSubmissions.language,
      code: codeSubmissions.code,
      tests_passed: codeSubmissions.tests_passed,
      tests_total: codeSubmissions.tests_total,
      eval_summary: codeSubmissions.eval_summary,
      created_at: codeSubmissions.created_at,
    })
    .from(codeSubmissions)
    .innerJoin(interviews, eq(interviews.id, codeSubmissions.interview_id))
    .leftJoin(problems, eq(problems.id, codeSubmissions.problem_id))
    .where(and(eq(codeSubmissions.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(codeSubmissions.created_at));
}

// ─── session ratings ────────────────────────────────────────────────────

/** The candidate's rating of the session, or null if none (or not theirs). */
export async function getRating(userId: string, interviewId: string): Promise<ReportRating | null> {
  if (!isUuid(interviewId)) return null;
  const [row] = await getDb()
    .select(getTableColumns(reportRatings))
    .from(reportRatings)
    .innerJoin(interviews, eq(interviews.id, reportRatings.interview_id))
    .where(and(eq(reportRatings.interview_id, interviewId), eq(interviews.user_id, userId)))
    .limit(1);
  return row ?? null;
}

/** Saves (or replaces) the rating. Null if the interview isn't the user's. */
export async function rateReport(
  userId: string,
  interviewId: string,
  input: { rating: number; comment?: string | null },
): Promise<ReportRating | null> {
  const interview = await getInterview(userId, interviewId);
  if (!interview) return null;
  const comment = input.comment?.trim() || null;
  const [row] = await getDb()
    .insert(reportRatings)
    .values({ interview_id: interviewId, rating: input.rating, comment })
    .onConflictDoUpdate({
      target: reportRatings.interview_id,
      set: { rating: input.rating, comment, updated_at: new Date() },
    })
    .returning();
  return row;
}
