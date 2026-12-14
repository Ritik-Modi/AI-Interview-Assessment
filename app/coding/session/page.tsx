'use client';

import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@/app/src/components/ds/core/Card';
import { Button } from '@/app/src/components/ds/core/Button';
import { IconButton } from '@/app/src/components/ds/core/IconButton';
import { VoiceChip } from '@/app/src/components/ds/feedback/VoiceChip';
import type { Evaluation, PublicTestResult } from '@/lib/coding/tests';
import type { TestResult } from '@/lib/executor/judge';

const CodeEditor = dynamic(() => import('@/app/src/components/CodeEditor'), { ssr: false });

/* ─── Types ─── */
interface CodingProblem {
  id: string;
  source: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  tags: string[];
  description: string;
  url: string;
  examples?: { input: string; output: string }[];
}

/* ─── Icons ─── */
const MicIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
    <path d="M12 18v4" />
  </svg>
);

const StopIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);

const ClockIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2 2" />
    <path d="M9 2h6" />
  </svg>
);

const ChevronIcon = ({ direction }: { direction: 'left' | 'right' }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {direction === 'left' ? <path d="M15 18l-6-6 6-6" /> : <path d="M9 18l6-6-6-6" />}
  </svg>
);

/* ─── Timer Hook ─── */
function useTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, []);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

/* ─── Difficulty Badge ─── */
function DifficultyBadge({ difficulty }: { difficulty: string }) {
  const colors: Record<string, { bg: string; color: string }> = {
    easy: { bg: 'rgba(52, 211, 153, 0.15)', color: '#34d399' },
    medium: { bg: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24' },
    hard: { bg: 'rgba(248, 113, 113, 0.15)', color: '#f87171' },
  };
  const c = colors[difficulty] || colors.medium;
  return (
    <span
      style={{
        fontSize: 11,
        padding: '2px 10px',
        borderRadius: 'var(--radius-full)',
        background: c.bg,
        color: c.color,
        fontWeight: 'var(--fw-semibold)',
        textTransform: 'capitalize',
      }}
    >
      {difficulty}
    </span>
  );
}

/* ─── Test result row (visible tests show data; hidden show pass/fail only) ─── */
function TestResultRow({ index, result }: { index: number; result: PublicTestResult }) {
  const passed = result.passed;
  return (
    <div
      style={{
        marginBottom: 8,
        padding: '6px 8px',
        borderRadius: 'var(--radius)',
        background: passed ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)',
        fontFamily: 'var(--font-mono)',
        fontSize: 12,
      }}
    >
      <div
        style={{
          color: passed ? '#34d399' : '#f87171',
          fontSize: 11,
          fontWeight: 'var(--fw-semibold)',
          marginBottom: 2,
        }}
      >
        {passed ? '✓' : '✗'} {result.hidden ? 'Hidden test' : 'Test'} {index + 1}
        {!passed && ` · ${result.status.replace('_', ' ')}`}
      </div>
      {!result.hidden && (
        <>
          <div style={{ color: 'var(--muted-foreground)' }}>Input: {result.input}</div>
          <div style={{ color: 'var(--muted-foreground)' }}>Expected: {result.expected}</div>
          <div style={{ color: passed ? 'var(--muted-foreground)' : '#f87171' }}>
            Got: {result.actual || '(no output)'}
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Evaluation (score from the tests; notes from the AI) ─── */
function EvaluationCard({ evaluation }: { evaluation: Evaluation }) {
  const { score, judge, notes } = evaluation;
  return (
    <Card padding={14} style={{ marginTop: 16 }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 'var(--fw-semibold)',
          color: 'var(--foreground)',
          marginBottom: 10,
        }}
      >
        {score === null ? 'Evaluation' : `Evaluation — Score: ${score}/100`}
      </div>
      {judge && (
        <div style={{ marginBottom: 10 }}>
          <div
            style={{
              fontSize: 12,
              color: judge.allPassed ? '#34d399' : '#f87171',
              marginBottom: 6,
            }}
          >
            {judge.compileError
              ? 'Compile error'
              : `All tests: ${judge.testsPassed}/${judge.testsTotal} passed (${judge.hiddenTotal} hidden)`}
          </div>
          {judge.testResults.map((tr, i) => (
            <TestResultRow key={i} index={i} result={tr} />
          ))}
        </div>
      )}
      {notes ? (
        <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.6 }}>
          <div>
            <strong>Time:</strong> {notes.timeComplexity} · <strong>Space:</strong>{' '}
            {notes.spaceComplexity}
          </div>
          <div>
            <strong>Code Quality:</strong> {notes.codeQuality}
          </div>
          {notes.suggestions.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <strong>Suggestions:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {notes.suggestions.map((s, i) => (
                  <li key={i} style={{ marginBottom: 2 }}>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
          AI review notes are unavailable right now.
        </div>
      )}
    </Card>
  );
}

export default function CodingSessionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const time = useTimer();
  const [micActive, setMicActive] = useState(true);
  const interviewId = searchParams.get('interviewId');

  const difficulty = (searchParams.get('difficulty') || 'medium') as 'easy' | 'medium' | 'hard';
  const useResume = searchParams.get('useResume') === '1';

  async function endSession() {
    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(() => {});
    }
    router.push('/dashboard');
  }

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('python');
  const [runOutput, setRunOutput] = useState<{
    stdout: string;
    stderr: string;
    exitCode?: number;
    testResults?: TestResult[];
    testsPassed?: number;
    testsTotal?: number;
    allPassed?: boolean;
  } | null>(null);
  const [running, setRunning] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  const currentProblem = problems[currentIndex] ?? null;

  useEffect(() => {
    async function fetchProblems() {
      try {
        const res = await fetch('/api/problems/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ difficulty, count: 2, useResume }),
        });
        // Only problems from our bank: the server grades by problemId.
        if (!res.ok) throw new Error('Failed to load problems');
        const data = await res.json();
        setProblems(data.problems);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load problems');
      } finally {
        setLoading(false);
      }
    }
    fetchProblems();
  }, [difficulty, useResume]);

  // Switching problems clears the editor and the previous results.
  function goToProblem(index: number) {
    if (index === currentIndex) return;
    setCurrentIndex(index);
    setCode('');
    setHint(null);
    setEvaluation(null);
    setEvalError(null);
    setRunOutput(null);
  }

  const requestHint = useCallback(async () => {
    if (!currentProblem || hintLoading) return;
    setHintLoading(true);
    try {
      const res = await fetch('/api/problems/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: currentProblem.id,
          userCode: code,
          hintLevel: hint ? 'medium' : 'gentle',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setHint(data.hint);
      }
    } catch {
      // silent failure for hints
    } finally {
      setHintLoading(false);
    }
  }, [currentProblem, code, hint, hintLoading]);

  const runCode = useCallback(async () => {
    if (!currentProblem || running) return;
    setRunning(true);
    setRunOutput(null);
    try {
      const res = await fetch('/api/problems/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          language,
          problemId: currentProblem.id,
          interviewId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRunOutput(data);
      } else {
        const err = await res.json().catch(() => ({ error: 'Execution failed' }));
        setRunOutput({ stdout: '', stderr: err.error || 'Execution failed' });
      }
    } catch {
      setRunOutput({ stdout: '', stderr: 'Network error — could not reach execution server' });
    } finally {
      setRunning(false);
    }
  }, [currentProblem, code, language, interviewId, running]);

  const submitCode = useCallback(async () => {
    if (!currentProblem || evalLoading) return;
    setEvalLoading(true);
    setEvalError(null);
    try {
      const res = await fetch('/api/problems/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: currentProblem.id,
          code,
          language,
          interviewId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEvaluation(data.evaluation);
      } else {
        setEvaluation(null);
        setEvalError(data.error || 'Evaluation failed');
      }
    } catch {
      setEvalError('Network error — could not reach the server');
    } finally {
      setEvalLoading(false);
    }
  }, [currentProblem, code, language, interviewId, evalLoading]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 'var(--fw-semibold)',
              color: 'var(--foreground)',
              marginBottom: 8,
            }}
          >
            Loading problems...
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>
            Selecting problems based on your profile
          </div>
        </div>
      </div>
    );
  }

  if (error || problems.length === 0) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 400 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 'var(--fw-semibold)',
              color: 'var(--foreground)',
              marginBottom: 8,
            }}
          >
            {error || 'No problems available'}
          </div>
          <Button variant="ghost" size="md" onClick={() => router.push('/coding')}>
            Go back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background: 'var(--page-glow)',
        }}
      />

      {/* ─── Top Bar ─── */}
      <nav
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 24px',
          borderBottom: '1px solid var(--stroke-soft)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <VoiceChip kind="speaking" label="AI Interviewer" />
          <VoiceChip kind="mic" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 'var(--fw-medium)',
              color: 'var(--muted-foreground)',
            }}
          >
            <ClockIcon />
            {time}
          </span>
          <IconButton
            shape="circle"
            size={36}
            active={micActive}
            title="Mic"
            onClick={() => setMicActive((v) => !v)}
          >
            <MicIcon />
          </IconButton>
          <IconButton
            shape="circle"
            size={36}
            variant="danger"
            title="End interview"
            onClick={endSession}
          >
            <StopIcon />
          </IconButton>
          <Button variant="danger" size="sm" onClick={endSession}>
            End
          </Button>
        </div>
      </nav>

      {/* ─── Main Stage ─── */}
      <main
        style={{
          position: 'relative',
          zIndex: 2,
          height: 'calc(100vh - 57px)',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 0,
        }}
      >
        {/* Left: Problem Description */}
        <div
          style={{
            borderRight: '1px solid var(--stroke-soft)',
            padding: '24px',
            overflowY: 'auto',
          }}
        >
          {/* Problem navigation */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 'var(--fw-semibold)',
                color: 'var(--muted-foreground)',
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              Problem {currentIndex + 1} of {problems.length}
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <IconButton
                shape="circle"
                size={28}
                title="Previous problem"
                onClick={() => goToProblem(Math.max(0, currentIndex - 1))}
                style={{ opacity: currentIndex === 0 ? 0.3 : 1 }}
              >
                <ChevronIcon direction="left" />
              </IconButton>
              <IconButton
                shape="circle"
                size={28}
                title="Next problem"
                onClick={() => goToProblem(Math.min(problems.length - 1, currentIndex + 1))}
                style={{ opacity: currentIndex === problems.length - 1 ? 0.3 : 1 }}
              >
                <ChevronIcon direction="right" />
              </IconButton>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <h2
              style={{
                fontSize: 'var(--fs-h2)',
                fontWeight: 'var(--fw-bold)',
                color: 'var(--foreground)',
              }}
            >
              {currentProblem.title}
            </h2>
            <DifficultyBadge difficulty={currentProblem.difficulty} />
          </div>

          {currentProblem.tags.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
              {currentProblem.tags.slice(0, 5).map((tag) => (
                <span
                  key={tag}
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--glass-3)',
                    color: 'var(--muted-foreground)',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div
            style={{
              fontSize: 14,
              color: 'var(--muted-foreground)',
              lineHeight: 1.7,
              marginBottom: 20,
              whiteSpace: 'pre-wrap',
            }}
          >
            {currentProblem.description ||
              'No description available. Visit the problem link for full details.'}
          </div>

          {currentProblem.examples && currentProblem.examples.length > 0 && (
            <div style={{ marginBottom: 20 }}>
              {currentProblem.examples.map((ex, i) => (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 'var(--fw-semibold)',
                      color: 'var(--foreground)',
                      marginBottom: 8,
                    }}
                  >
                    Example {i + 1}:
                  </div>
                  <div
                    style={{
                      background: 'var(--glass-3)',
                      borderRadius: 'var(--radius)',
                      padding: '12px 14px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12.5,
                      lineHeight: 1.7,
                      color: 'var(--foreground)',
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--muted-foreground)' }}>Input:</span> {ex.input}
                    </div>
                    <div>
                      <span style={{ color: 'var(--muted-foreground)' }}>Output:</span> {ex.output}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {currentProblem.url && (
            <a
              href={currentProblem.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: 'var(--info)', textDecoration: 'none' }}
            >
              View original problem ↗
            </a>
          )}

          {/* AI Hint */}
          <Card padding={14} style={{ marginTop: 20 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 'var(--fw-semibold)', color: 'var(--info)' }}>
                💡 AI Hint
              </div>
              <Button variant="ghost" size="sm" onClick={requestHint} style={{ fontSize: 11 }}>
                {hintLoading ? 'Thinking...' : hint ? 'More help' : 'Get hint'}
              </Button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
              {hint || 'Click "Get hint" for a nudge in the right direction.'}
            </p>
          </Card>

          {/* Evaluation Results */}
          {evalError && (
            <Card padding={14} style={{ marginTop: 16 }}>
              <div style={{ fontSize: 13, color: '#f87171' }}>{evalError}</div>
            </Card>
          )}
          {evaluation && <EvaluationCard evaluation={evaluation} />}
        </div>

        {/* Right: Code Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--stroke-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{ fontSize: 12, fontWeight: 'var(--fw-medium)', color: 'var(--foreground)' }}
              >
                solution
              </span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                style={{
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--glass-3)',
                  color: 'var(--muted-foreground)',
                  border: '1px solid var(--stroke-soft)',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {['python', 'javascript', 'java', 'cpp'].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
            <CodeEditor value={code} onChange={setCode} language={language} />
          </div>

          {/* Output Panel */}
          {runOutput && (
            <div
              style={{
                maxHeight: 200,
                overflowY: 'auto',
                borderTop: '1px solid var(--stroke-soft)',
                background: 'var(--glass-2)',
                padding: '10px 16px',
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                lineHeight: 1.6,
              }}
            >
              {runOutput.testResults && runOutput.testResults.length > 0 ? (
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 'var(--fw-semibold)',
                      color: runOutput.allPassed ? '#34d399' : '#f87171',
                      marginBottom: 8,
                    }}
                  >
                    Tests: {runOutput.testsPassed}/{runOutput.testsTotal} passed
                  </div>
                  {runOutput.testResults.map((tr, i) => (
                    <TestResultRow key={i} index={i} result={{ hidden: false, ...tr }} />
                  ))}
                </div>
              ) : (
                <div>
                  {runOutput.stdout && (
                    <div style={{ color: 'var(--foreground)', whiteSpace: 'pre-wrap' }}>
                      {runOutput.stdout}
                    </div>
                  )}
                  {runOutput.stderr && (
                    <div
                      style={{
                        color: '#f87171',
                        whiteSpace: 'pre-wrap',
                        marginTop: runOutput.stdout ? 6 : 0,
                      }}
                    >
                      {runOutput.stderr}
                    </div>
                  )}
                  {!runOutput.stdout && !runOutput.stderr && (
                    <div style={{ color: 'var(--muted-foreground)' }}>(no output)</div>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            style={{
              padding: '10px 16px',
              borderTop: '1px solid var(--stroke-soft)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
            }}
          >
            <Button variant="ghost" size="sm" onClick={runCode}>
              {running ? 'Running...' : 'Run'}
            </Button>
            <Button variant="primary" size="sm" onClick={submitCode}>
              {evalLoading ? 'Evaluating...' : 'Submit'}
            </Button>
          </div>
        </div>
      </main>

      <style>{`
        @media (max-width: 820px) {
          main { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
