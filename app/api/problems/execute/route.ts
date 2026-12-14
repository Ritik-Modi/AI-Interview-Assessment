import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { getInterview, insertCodeSubmission } from '@/lib/db/repo/interviews';
import { isUuid } from '@/lib/db/repo/ids';
import { getProblemForGrading } from '@/lib/db/repo/problems';
import { visibleTests } from '@/lib/coding/tests';
import type { TestCase } from '@/lib/executor/judge';
import { ExecutorUnavailableError } from '@/lib/executor/errors';
import { LIMITS } from '@/lib/executor/piston';
import { isSupportedLanguage, judgeFor, runnerFor } from '@/lib/executor/select';
import { analyticsLanguage } from '@/lib/analytics/events';
import { captureServerEvent } from '@/lib/analytics/server';

export const runtime = 'nodejs';

const bodySchema = z.object({
  code: z.string().min(1, 'code is required').max(LIMITS.maxCodeBytes, 'code is too large'),
  language: z.string().default('python'),
  problemId: z.string().optional(),
  interviewId: z.string().optional(),
  stdin: z.string().max(LIMITS.maxStdinBytes, 'stdin is too large').default(''),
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
    const { code, language, stdin } = parsed.data;
    // Problems from external banks have non-UUID ids and no stored tests.
    const problemId =
      parsed.data.problemId && isUuid(parsed.data.problemId) ? parsed.data.problemId : undefined;
    const interviewId = parsed.data.interviewId;

    if (!isSupportedLanguage(language)) {
      return Response.json({ error: `Unsupported language: ${language}` }, { status: 400 });
    }

    // Only record submissions against the caller's own, in-progress interview.
    if (interviewId) {
      const interview = await getInterview(userId, interviewId);
      if (!interview) {
        return Response.json({ error: 'Interview not found' }, { status: 404 });
      }
      if (interview.status !== 'in_progress') {
        return Response.json({ error: 'Interview is not in progress' }, { status: 400 });
      }
    }

    // "Run" checks the visible tests only. Hidden tests run on Submit
    // (/api/problems/evaluate), which returns only pass/fail for them.
    let testCases: TestCase[] = [];
    if (problemId) {
      const problem = await getProblemForGrading(problemId);
      if (!problem) return Response.json({ error: 'Problem not found' }, { status: 404 });
      testCases = visibleTests(problem.test_cases);
    }

    if (testCases.length > 0) {
      const results = await judgeFor(language, code, testCases);

      if (interviewId && problemId) {
        await insertCodeSubmission(userId, {
          interview_id: interviewId,
          problem_id: problemId,
          language,
          code,
          stdout: results.stdout,
          stderr: results.stderr,
          passed: results.allPassed,
          tests_passed: results.testsPassed,
          tests_total: results.testsTotal,
        });
      }

      captureServerEvent(userId, 'code_run', {
        language: analyticsLanguage(language),
        mode: 'tests',
        tests_total: results.testsTotal,
        tests_passed: results.testsPassed,
        all_passed: results.allPassed,
        in_interview: Boolean(interviewId),
      });
      return Response.json(results);
    }

    const result = await runnerFor(language, code)(stdin);

    if (interviewId) {
      await insertCodeSubmission(userId, {
        interview_id: interviewId,
        problem_id: problemId ?? null,
        language,
        code,
        stdout: result.stdout,
        stderr: result.stderr,
      });
    }

    captureServerEvent(userId, 'code_run', {
      language: analyticsLanguage(language),
      mode: 'stdin',
      in_interview: Boolean(interviewId),
    });
    return Response.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 });
    }
    if (err instanceof ExecutorUnavailableError) {
      console.error('[/api/problems/execute] Executor unavailable:', message);
      return Response.json(
        { error: 'Code runner is unavailable right now. Try again shortly.' },
        { status: 503 },
      );
    }
    console.error('[/api/problems/execute] Error:', message);
    return Response.json({ error: 'Execution failed' }, { status: 500 });
  }
}
