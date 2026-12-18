// =====================================================================
// models.ts — one place that decides which LLM runs which job.
//
// Every text-LLM call in the app asks for a *task*, never a model ID.
// Model IDs live here as defaults and can be overridden per task with
// an env var, so a model retirement or a vendor switch is a config
// change, not a code change.
//
//   AI_MODEL_INTERVIEW=anthropic:claude-haiku-5-5
//   AI_MODEL_REPORT=openai:gpt-5-mini
//   AI_MODEL_EVALUATE=groq:openai/gpt-oss-120b
//   AI_MODEL_HINT=google:gemini-3.1-flash-lite
//
// Format: "<provider>:<model-id>". Supported providers: anthropic, openai,
// groq (GROQ_API_KEY) and google (GOOGLE_GENERATIVE_AI_API_KEY). Groq and
// Gemini have free tiers, used for the pre-launch test. The Gemini free tier
// may use prompts to improve Google's models, so don't route real users'
// resumes or transcripts there.
// =====================================================================

import 'server-only';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

export const AI_TASKS = [
  'interview', // live interviewer turns: fast, short replies
  'followup', // coding-round follow-up questions
  'hint', // coding hints
  'evaluate', // grade a code submission
  'report', // post-interview feedback report
  'parse', // resume / JD extraction
  'summary', // running interview summary (claims, open probes), off the hot path
] as const;

export type AiTask = (typeof AI_TASKS)[number];

export const PROVIDERS = ['anthropic', 'openai', 'groq', 'google'] as const;
export type Provider = (typeof PROVIDERS)[number];

export type ModelSpec = { provider: Provider; modelId: string };

// Checked against https://platform.claude.com/docs/en/about-claude/models/overview
// on 10 Dec 2026. Haiku 5.5 for latency-sensitive and cheap jobs,
// Sonnet 5.5 where reasoning quality matters.
const DEFAULT_SPECS: Record<AiTask, string> = {
  interview: 'anthropic:claude-haiku-5-5',
  followup: 'anthropic:claude-haiku-5-5',
  hint: 'anthropic:claude-haiku-5-5',
  parse: 'anthropic:claude-haiku-5-5',
  summary: 'anthropic:claude-haiku-5-5',
  evaluate: 'anthropic:claude-sonnet-5-5',
  report: 'anthropic:claude-sonnet-5-5',
};

export function parseModelSpec(raw: string): ModelSpec {
  const idx = raw.indexOf(':');
  if (idx <= 0 || idx === raw.length - 1) {
    throw new Error(`[ai] Invalid model spec "${raw}". Expected "<provider>:<model-id>".`);
  }
  const provider = raw.slice(0, idx).trim();
  const modelId = raw.slice(idx + 1).trim();
  if (!(PROVIDERS as readonly string[]).includes(provider)) {
    throw new Error(`[ai] Unknown provider "${provider}" in "${raw}". Use one of: ${PROVIDERS.join(', ')}.`);
  }
  if (!modelId) throw new Error(`[ai] Missing model id in "${raw}".`);
  return { provider: provider as Provider, modelId };
}

/** Which model a task uses, after env overrides. Pure, so it is testable. */
export function resolveModelSpec(
  task: AiTask,
  env: Record<string, string | undefined> = process.env,
): ModelSpec {
  const override = env[`AI_MODEL_${task.toUpperCase()}`]?.trim();
  return parseModelSpec(override || DEFAULT_SPECS[task]);
}

/** "provider:model" label, stored next to generated output (e.g. feedback.model). */
export function modelLabel(task: AiTask): string {
  const { provider, modelId } = resolveModelSpec(task);
  return `${provider}:${modelId}`;
}

let _anthropic: ReturnType<typeof createAnthropic> | null = null;
let _openai: ReturnType<typeof createOpenAI> | null = null;
let _groq: ReturnType<typeof createGroq> | null = null;
let _google: ReturnType<typeof createGoogleGenerativeAI> | null = null;

function requireKey(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`[ai] ${name} is not set`);
  return v;
}

/** The AI SDK model instance for a task. Server-only (reads API keys). */
export function modelFor(task: AiTask): LanguageModel {
  const { provider, modelId } = resolveModelSpec(task);
  switch (provider) {
    case 'anthropic':
      _anthropic ??= createAnthropic({ apiKey: requireKey('ANTHROPIC_API_KEY') });
      return _anthropic(modelId);
    case 'openai':
      _openai ??= createOpenAI({ apiKey: requireKey('OPENAI_API_KEY') });
      return _openai(modelId);
    case 'groq':
      _groq ??= createGroq({ apiKey: requireKey('GROQ_API_KEY') });
      return _groq(modelId);
    case 'google':
      _google ??= createGoogleGenerativeAI({ apiKey: requireKey('GOOGLE_GENERATIVE_AI_API_KEY') });
      return _google(modelId);
  }
}
