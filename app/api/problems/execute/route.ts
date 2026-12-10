import { z } from 'zod'
import { requireUserId } from '@/app/src/lib/auth'
import { getInterview } from '@/app/src/lib/db/interviews'
import { supabaseAdmin } from '@/app/src/lib/supabase/admin'
import { judge, type TestCase } from '@/lib/executor/judge'
import { ExecutorUnavailableError, LANGUAGES, LIMITS, pistonRunner } from '@/lib/executor/piston'

export const runtime = 'nodejs'

const bodySchema = z.object({
  code: z.string().min(1, 'code is required').max(LIMITS.maxCodeBytes, 'code is too large'),
  language: z.string().default('python'),
  problemId: z.string().optional(),
  interviewId: z.string().optional(),
  stdin: z.string().max(LIMITS.maxStdinBytes, 'stdin is too large').default(''),
})

const isUuid = (s: string) => z.uuid().safeParse(s).success

export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireUserId()

    const parsed = bodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid body' }, { status: 400 })
    }
    const { code, language, stdin } = parsed.data
    // Problems from external banks have non-UUID ids and no stored tests.
    const problemId = parsed.data.problemId && isUuid(parsed.data.problemId) ? parsed.data.problemId : undefined
    const interviewId = parsed.data.interviewId

    if (!LANGUAGES[language]) {
      return Response.json({ error: `Unsupported language: ${language}` }, { status: 400 })
    }

    // Only record submissions against the caller's own, in-progress interview.
    if (interviewId) {
      const interview = isUuid(interviewId) ? await getInterview(interviewId) : null
      if (!interview || interview.user_id !== userId) {
        return Response.json({ error: 'Interview not found' }, { status: 404 })
      }
      if (interview.status !== 'in_progress') {
        return Response.json({ error: 'Interview is not in progress' }, { status: 400 })
      }
    }

    let testCases: TestCase[] = []
    if (problemId) {
      const { data, error } = await supabaseAdmin()
        .from('problems')
        .select('test_cases')
        .eq('id', problemId)
        .maybeSingle()
      if (error) throw new Error(`problem lookup failed: ${error.message}`)
      if (!data) return Response.json({ error: 'Problem not found' }, { status: 404 })
      testCases = (data.test_cases ?? []) as TestCase[]
    }

    const run = pistonRunner(language, code)

    if (testCases.length > 0) {
      const results = await judge(run, testCases)

      if (interviewId && problemId) {
        await supabaseAdmin().from('code_submissions').insert({
          interview_id: interviewId,
          problem_id: problemId,
          language,
          code,
          stdout: results.stdout,
          stderr: results.stderr,
          passed: results.allPassed,
          tests_passed: results.testsPassed,
          tests_total: results.testsTotal,
        })
      }

      return Response.json(results)
    }

    const result = await run(stdin)

    if (interviewId) {
      await supabaseAdmin().from('code_submissions').insert({
        interview_id: interviewId,
        problem_id: problemId ?? null,
        language,
        code,
        stdout: result.stdout,
        stderr: result.stderr,
      })
    }

    return Response.json(result)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 })
    }
    if (err instanceof ExecutorUnavailableError) {
      console.error('[/api/problems/execute] Executor unavailable:', message)
      return Response.json({ error: 'Code runner is unavailable right now. Try again shortly.' }, { status: 503 })
    }
    console.error('[/api/problems/execute] Error:', message)
    return Response.json({ error: 'Execution failed' }, { status: 500 })
  }
}
