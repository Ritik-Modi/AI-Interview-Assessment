import 'server-only';
import { generateText, Output, type LanguageModel } from 'ai';
import { modelFor, modelLabel } from '@/lib/ai/models';
import {
  assembleReport,
  buildSystemPrompt,
  buildUserPrompt,
  nothingToGrade,
  reportOutputSchema,
  type AssembledReport,
  type PromptContext,
} from './assemble';
import { codingProblems, codingSuggestions, codingSummary } from './coding';
import { buildEvidence, type Evidence, type SubmissionInput, type TurnInput } from './evidence';
import type { Rubric } from './rubrics';
import { judgeCorrectness } from './score';

export type ReportInput = PromptContext & {
  rubric: Rubric;
  turns: TurnInput[];
  submissions: SubmissionInput[];
};

export type GeneratedReport = {
  report: AssembledReport;
  evidence: Evidence[];
  /** "provider:model", or null when nothing was sent to a model. */
  model: string | null;
};

/**
 * Grades an interview against its rubric. Temperature 0 and one model per
 * task (`report`), so reruns stay close (plan §7.3). Pass `model` in tests.
 */
export async function generateReport(
  input: ReportInput,
  opts: { model?: LanguageModel } = {},
): Promise<GeneratedReport> {
  const { rubric } = input;
  const evidence = buildEvidence(input.turns, input.submissions);
  const judge = rubric.items.some((i) => i.scoredBy === 'judge')
    ? judgeCorrectness(input.submissions)
    : null;

  if (nothingToGrade(evidence)) {
    return {
      report: withCodingFallback(input, assembleReport(rubric, evidence, null, judge)),
      evidence,
      model: null,
    };
  }

  const { output } = await generateText({
    model: opts.model ?? modelFor('report'),
    temperature: 0,
    // Reasoning models (Groq gpt-oss) spend output tokens on hidden
    // reasoning before the JSON; leave room so it isn't cut off.
    maxOutputTokens: 8000,
    providerOptions: { groq: { reasoningEffort: 'medium' } },
    instructions: buildSystemPrompt(rubric),
    output: Output.object({ schema: reportOutputSchema }),
    prompt: buildUserPrompt(evidence, input),
  });

  return {
    report: withCodingFallback(input, assembleReport(rubric, evidence, output, judge)),
    evidence,
    model: !opts.model
      ? modelLabel('report')
      : typeof opts.model === 'string'
        ? opts.model
        : `${opts.model.provider}:${opts.model.modelId}`,
  };
}

/**
 * A coding round has no transcript unless the candidate spoke, so the model
 * items often get no score. The generic "answer the questions" summary would
 * then hide the code they did write; say what the judge found instead.
 * Technical screens are unchanged.
 */
function withCodingFallback(input: ReportInput, report: AssembledReport): AssembledReport {
  if (input.interviewType !== 'coding' || !report.insufficientEvidence) return report;
  const problems = codingProblems(input.submissions);
  if (problems.length === 0) return report;
  return {
    ...report,
    summary: codingSummary(problems),
    suggestions: codingSuggestions(problems),
  };
}
