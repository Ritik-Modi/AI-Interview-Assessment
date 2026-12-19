// POST /api/problems/evaluate — "Submit" in the coding round.
//
// The problem and its tests come from the bank by problemId; the client
// sends only code. The judge runs every test (visible and hidden) and the
// score is the share passed, computed in code. The LLM adds quality notes
// and never sees hidden tests. If the LLM fails, the judge result and
// score still come back, with notes: null. Hidden tests are returned as
// pass/fail and status only.

import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import {
  judgeSummaryForModel,
  redactJudgeResult,
  scoreFromJudge,
  toPromptProblem,
  type Evaluation,
} from '@/lib/coding/tests';
import { getInterview, insertCodeSubmission } from '@/lib/db/repo/interviews';
import { getProblemForGrading } from '@/lib/db/repo/problems';
import { ExecutorUnavailableError } from '@/lib/executor/errors';
import { LIMITS } from '@/lib/executor/piston';
import { isSupportedLanguage, judgeFor } from '@/lib/executor/select';
import { reviewSubmission } from '@/lib/services/ai-interview';
import { recordProblemAttempt } from '@/lib/services/problem-selector';

export const runtime = 'nodejs';

const bodySchema = z.object({
  problemId: z.string().min(1, 'problemId is required'),
  code: z.string().min(1, 'code is required').max(LIMITS.maxCodeBytes, 'code is too large'),
  language: z.string().default('python'),
  interviewId: z.string().optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireUserId();

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
        { status: 400 },
      );
    }
    const { problemId, code, language, interviewId } = parsed.data;

    if (!isSupportedLanguage(language)) {
      return Response.json({ error: `Unsupported language: ${language}` }, { status: 400 });
    }

    const problem = await getProblemForGrading(problemId);
    if (!problem) return Response.json({ error: 'Problem not found' }, { status: 404 });

    if (interviewId) {
      const interview = await getInterview(userId, interviewId);
      if (!interview) return Response.json({ error: 'Interview not found' }, { status: 404 });
      if (interview.status !== 'in_progress') {
        return Response.json({ error: 'Interview is not in progress' }, { status: 400 });
      }
    }

    const cases = problem.test_cases;
    const raw = cases.length > 0 ? await judgeFor(language, code, cases) : null;
    const judge = raw ? redactJudgeResult(raw, cases) : null;
    const score = raw ? scoreFromJudge(raw) : null;

    const notes = await reviewSubmission({
      problem: toPromptProblem(problem),
      userCode: code,
      language,
      judgeSummary: judgeSummaryForModel(judge),
    }).catch((err: unknown) => {
      console.error('[/api/problems/evaluate] Review notes failed:', (err as Error).message);
      return null;
    });

    if (interviewId) {
      // stdout/stderr are left empty: they would include hidden-test output.
      await insertCodeSubmission(userId, {
        interview_id: interviewId,
        kind: 'submit',
        problem_id: problem.id,
        language,
        code,
        passed: raw ? raw.allPassed : null,
        tests_passed: raw?.testsPassed ?? null,
        tests_total: raw?.testsTotal ?? null,
        eval_summary: notes?.codeQuality ?? null,
      });
    }

    await recordProblemAttempt(userId, problem.id, score);

    const evaluation: Evaluation = { score, judge, notes };
    return Response.json({ evaluation });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (err instanceof ExecutorUnavailableError) {
      console.error('[/api/problems/evaluate] Executor unavailable:', message);
      return Response.json(
        { error: 'Code runner is unavailable right now. Try again shortly.' },
        { status: 503 },
      );
    }
    console.error('[/api/problems/evaluate] Error:', message);
    return Response.json({ error: 'Evaluation failed' }, { status: 500 });
  }
}
