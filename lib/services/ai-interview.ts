import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { CodingProblem } from '@/lib/types/problem';

const anthropic = new Anthropic();

interface HintRequest {
  problem: CodingProblem;
  userCode: string;
  hintLevel: 'gentle' | 'medium' | 'strong';
}

export async function generateHint(req: HintRequest): Promise<string> {
  const levelInstructions = {
    gentle: 'Give a subtle nudge without revealing the approach. Ask a guiding question.',
    medium: 'Suggest the general technique or data structure to use, but not the full solution.',
    strong: 'Explain the approach step by step, but let the user write the code themselves.',
  };

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 300,
    messages: [
      {
        role: 'user',
        content: `You are an interview coach helping a candidate with a coding problem.

Problem: ${req.problem.title}
${req.problem.description}

Candidate's current code:
\`\`\`
${req.userCode}
\`\`\`

${levelInstructions[req.hintLevel]}

Respond with just the hint, no preamble.`,
      },
    ],
  });

  const block = message.content[0];
  return block.type === 'text' ? block.text : '';
}

interface EvaluationRequest {
  problem: CodingProblem;
  userCode: string;
  language: string;
}

interface EvaluationResult {
  score: number;
  correctness: string;
  timeComplexity: string;
  spaceComplexity: string;
  codeQuality: string;
  suggestions: string[];
}

export async function evaluateSubmission(req: EvaluationRequest): Promise<EvaluationResult> {
  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 800,
    messages: [
      {
        role: 'user',
        content: `You are a senior software engineer evaluating a coding interview submission.

Problem: ${req.problem.title}
${req.problem.description}

${req.problem.examples?.length ? `Examples:\n${req.problem.examples.map((e, i) => `  ${i + 1}. Input: ${e.input} → Output: ${e.output}`).join('\n')}` : ''}

Candidate's solution (${req.language}):
\`\`\`${req.language}
${req.userCode}
\`\`\`

Evaluate and respond with ONLY valid JSON (no markdown):
{
  "score": <0-100>,
  "correctness": "<brief assessment>",
  "timeComplexity": "<e.g. O(n)>",
  "spaceComplexity": "<e.g. O(n)>",
  "codeQuality": "<brief assessment>",
  "suggestions": ["<improvement 1>", "<improvement 2>"]
}`,
      },
    ],
  });

  const block = message.content[0];
  const text = block.type === 'text' ? block.text : '{}';

  try {
    return JSON.parse(text) as EvaluationResult;
  } catch {
    return {
      score: 0,
      correctness: 'Could not evaluate',
      timeComplexity: 'Unknown',
      spaceComplexity: 'Unknown',
      codeQuality: 'Could not evaluate',
      suggestions: [],
    };
  }
}

interface FollowUpRequest {
  problem: CodingProblem;
  userCode: string;
  conversationHistory: { role: 'user' | 'interviewer'; text: string }[];
}

export async function generateFollowUp(req: FollowUpRequest): Promise<string> {
  const historyText = req.conversationHistory
    .map((msg) => `${msg.role === 'interviewer' ? 'Interviewer' : 'Candidate'}: ${msg.text}`)
    .join('\n');

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 400,
    system: `You are a technical interviewer conducting a coding interview. Be professional, encouraging, and probe the candidate's understanding. Ask about:
- Time/space complexity of their approach
- Edge cases they may have missed
- Alternative approaches
- How they would optimize further
- How their solution handles specific inputs

Keep questions focused and conversational. Ask one question at a time.`,
    messages: [
      {
        role: 'user',
        content: `Problem: ${req.problem.title}
${req.problem.description}

Candidate's code:
\`\`\`
${req.userCode}
\`\`\`

Conversation so far:
${historyText || '(Just started)'}

Ask the next follow-up question.`,
      },
    ],
  });

  const block = message.content[0];
  return block.type === 'text' ? block.text : '';
}
