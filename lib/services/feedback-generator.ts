import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { TranscriptsRow } from '@/app/src/lib/supabase/types';

const anthropic = new Anthropic();

export type FeedbackResult = {
  score: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  weak_tags: string[];
  suggestions: string[];
};

const SYSTEM_PROMPT = `You are an expert technical interview evaluator. You will be given the full transcript of a mock interview. Analyze the candidate's performance and produce a structured evaluation.

Return ONLY valid JSON matching this exact schema — no markdown fences, no extra text:

{
  "score": <integer 0-100>,
  "summary": "<2-3 sentence overall assessment>",
  "strengths": ["<strength 1>", "<strength 2>", ...],
  "weaknesses": ["<weakness 1>", "<weakness 2>", ...],
  "weak_tags": ["<topic-tag>", ...],
  "suggestions": ["<actionable suggestion 1>", "<suggestion 2>", ...]
}

Scoring guide:
- 90-100: Exceptional — would pass top-tier interviews
- 75-89: Strong — solid performance with minor gaps
- 60-74: Average — acceptable but needs improvement
- 40-59: Below average — significant gaps
- 0-39: Needs substantial work

For weak_tags, use short kebab-case topic identifiers that describe the areas the candidate struggled with (e.g. "system-design", "dynamic-programming", "behavioral-star-method", "concurrency", "api-design").

Be specific in strengths/weaknesses — reference what the candidate actually said. Keep each array to 3-5 items.`;

function formatTranscript(turns: TranscriptsRow[]): string {
  return turns
    .map((t) => {
      const label = t.speaker === 'ai' ? 'Interviewer' : 'Candidate';
      return `${label}: ${t.text}`;
    })
    .join('\n\n');
}

export async function generateFeedback(
  transcript: TranscriptsRow[],
  interviewType: string,
  role: string,
): Promise<FeedbackResult> {
  const formattedTranscript = formatTranscript(transcript);

  const userMessage = `Interview type: ${interviewType === 'coding' ? 'Coding interview' : 'Technical screen'}
Target role: ${role}

--- TRANSCRIPT ---
${formattedTranscript}
--- END TRANSCRIPT ---

Evaluate this candidate's performance.`;

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
  });

  const text =
    response.content[0].type === 'text' ? response.content[0].text : '';

  const parsed: FeedbackResult = JSON.parse(text);

  if (
    typeof parsed.score !== 'number' ||
    parsed.score < 0 ||
    parsed.score > 100
  ) {
    throw new Error('Invalid score in feedback response');
  }

  return parsed;
}
