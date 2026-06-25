import { requireUserId } from '@/app/src/lib/auth'
import { supabaseAdmin } from '@/app/src/lib/supabase/admin'

export const runtime = 'nodejs'

const PISTON_URL = process.env.PISTON_URL || 'https://emkc.org/api/v2/piston'

const PISTON_LANGUAGE_VERSIONS: Record<string, { language: string; version: string }> = {
  python: { language: 'python', version: '3.10.0' },
  javascript: { language: 'javascript', version: '18.15.0' },
  typescript: { language: 'typescript', version: '5.0.3' },
  java: { language: 'java', version: '15.0.2' },
  cpp: { language: 'c++', version: '10.2.0' },
  c: { language: 'c', version: '10.2.0' },
  go: { language: 'go', version: '1.16.2' },
  rust: { language: 'rust', version: '1.68.2' },
  ruby: { language: 'ruby', version: '3.0.1' },
}

interface TestCase {
  input: string
  expected_output: string
}

interface PistonResponse {
  run: {
    stdout: string
    stderr: string
    code: number
    signal: string | null
    output: string
  }
  compile?: {
    stdout: string
    stderr: string
    code: number
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    await requireUserId()
    const body = await request.json()

    const {
      code,
      language = 'python',
      problemId,
      interviewId,
      stdin = '',
    } = body as {
      code: string
      language?: string
      problemId?: string
      interviewId?: string
      stdin?: string
    }

    if (!code) {
      return Response.json({ error: 'code is required' }, { status: 400 })
    }

    const langConfig = PISTON_LANGUAGE_VERSIONS[language]
    if (!langConfig) {
      return Response.json({ error: `Unsupported language: ${language}` }, { status: 400 })
    }

    let testCases: TestCase[] = []
    if (problemId) {
      const db = supabaseAdmin()
      const { data } = await db
        .from('problems')
        .select('test_cases')
        .eq('id', problemId)
        .single()
      if (data?.test_cases) {
        testCases = data.test_cases as TestCase[]
      }
    }

    if (testCases.length > 0) {
      const results = await runWithTestCases(code, langConfig, testCases)

      if (interviewId && problemId) {
        const db = supabaseAdmin()
        await db.from('code_submissions').insert({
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

    const result = await executePiston(code, langConfig, stdin)

    if (interviewId) {
      const db = supabaseAdmin()
      await db.from('code_submissions').insert({
        interview_id: interviewId,
        problem_id: problemId || null,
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
    console.error('[/api/problems/execute] Error:', message)
    return Response.json({ error: message }, { status: 500 })
  }
}

async function executePiston(
  code: string,
  langConfig: { language: string; version: string },
  stdin: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const res = await fetch(`${PISTON_URL}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      language: langConfig.language,
      version: langConfig.version,
      files: [{ content: code }],
      stdin,
      run_timeout: 10000,
    }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Piston error (${res.status}): ${text}`)
  }

  const data = (await res.json()) as PistonResponse

  if (data.compile && data.compile.code !== 0) {
    return {
      stdout: '',
      stderr: data.compile.stderr || data.compile.stdout,
      exitCode: data.compile.code,
    }
  }

  return {
    stdout: data.run.stdout,
    stderr: data.run.stderr,
    exitCode: data.run.code,
  }
}

async function runWithTestCases(
  code: string,
  langConfig: { language: string; version: string },
  testCases: TestCase[],
): Promise<{
  stdout: string
  stderr: string
  allPassed: boolean
  testsPassed: number
  testsTotal: number
  testResults: { input: string; expected: string; actual: string; passed: boolean }[]
}> {
  const testResults: { input: string; expected: string; actual: string; passed: boolean }[] = []
  let combinedStdout = ''
  let combinedStderr = ''

  for (const tc of testCases) {
    const result = await executePiston(code, langConfig, tc.input)
    const actual = result.stdout.trim()
    const expected = tc.expected_output.trim()
    const passed = actual === expected

    testResults.push({
      input: tc.input,
      expected,
      actual,
      passed,
    })

    combinedStdout += result.stdout
    combinedStderr += result.stderr
  }

  const testsPassed = testResults.filter((r) => r.passed).length

  return {
    stdout: combinedStdout,
    stderr: combinedStderr,
    allPassed: testsPassed === testCases.length,
    testsPassed,
    testsTotal: testCases.length,
    testResults,
  }
}
