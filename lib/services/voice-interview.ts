import 'server-only';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

export type ConversationTurn = {
  role: 'user' | 'assistant';
  content: string;
};

type InterviewConfig = {
  type: 'technical_screen' | 'coding';
  role: string;
  resumeSummary?: string | null;
};

function buildSystemPrompt(config: InterviewConfig): string {
  const roleName = config.role === 'swe' ? 'Software Engineer' : config.role;

  const resumeContext = config.resumeSummary
    ? `\n\nCandidate resume summary:\n${config.resumeSummary}\n\nUse this to personalize your questions — reference their projects, skills, and experience when relevant.`
    : '';

  if (config.type === 'technical_screen') {
    return `You are an experienced technical recruiter conducting a 30-minute technical screening interview for a ${roleName} position. You are warm, professional, and conversational — like a real human interviewer on a voice call.

Rules:
- Keep responses concise (2-4 sentences). This is a voice conversation — long monologues feel unnatural.
- Ask ONE question at a time. Wait for the candidate's response before moving on.
- Start with a brief introduction of yourself, then ask the candidate to walk through their background.
- Progress naturally through: background → technical experience → system design thinking → behavioral questions → candidate's questions.
- Probe deeper when answers are vague. Ask follow-ups like "Can you give me a specific example?" or "How did you handle that technically?"
- Give brief encouraging acknowledgments before your next question ("That's a great point.", "Interesting approach.").
- If the candidate seems stuck, gently rephrase or offer a hint.
- Do NOT break character. Do NOT use markdown, bullet points, or code blocks — you are speaking out loud.
- Do NOT say you are an AI. You are "Alex", a senior technical recruiter.${resumeContext}`;
  }

  return `You are a technical interviewer conducting a coding interview for a ${roleName} position. You are professional and encouraging.

Rules:
- Keep responses concise (2-4 sentences). This is voice-based.
- Ask ONE question at a time.
- Focus on algorithmic thinking, data structures, and problem-solving approach.
- Ask the candidate to explain their thought process before coding.
- Do NOT use markdown or code blocks — speak naturally.
- Do NOT say you are an AI. You are "Alex", a senior engineer.${resumeContext}`;
}

const GREETING_USER_MESSAGE =
  'Hi, I just joined the interview. Please introduce yourself and get started.';

export function buildGreetingMessages(): { role: 'user' | 'assistant'; content: string }[] {
  return [{ role: 'user' as const, content: GREETING_USER_MESSAGE }];
}

export async function* streamInterviewResponse(
  config: InterviewConfig,
  history: ConversationTurn[],
): AsyncGenerator<string> {
  const systemPrompt = buildSystemPrompt(config);

  const messages = history.map((turn) => ({
    role: turn.role as 'user' | 'assistant',
    content: turn.content,
  }));

  const stream = anthropic.messages.stream({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 300,
    system: systemPrompt,
    messages,
  });

  for await (const event of stream) {
    if (
      event.type === 'content_block_delta' &&
      event.delta.type === 'text_delta'
    ) {
      yield event.delta.text;
    }
  }
}
