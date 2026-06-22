// =====================================================================
// resume-parser.ts — PDF text extraction + LLM-powered summarization.
//
// Flow:
//   1. Download PDF from R2
//   2. Extract raw text via pdf-parse
//   3. Send to GPT-4o-mini for structured output:
//      - summary (~500 tokens, suitable for interview system prompt)
//      - skills array (extracted technologies/frameworks/languages)
// =====================================================================

import 'server-only';
import { PDFParse } from 'pdf-parse';
import OpenAI from 'openai';
import { serverEnv } from '@/app/src/lib/env';
import { downloadFile } from '@/app/src/lib/storage/r2';

export type ParsedResume = {
  parsed_text: string;
  summary: string;
  skills: string[];
};

let _openai: OpenAI | null = null;

function openaiClient(): OpenAI {
  if (_openai) return _openai;
  _openai = new OpenAI({ apiKey: serverEnv().OPENAI_API_KEY });
  return _openai;
}

/**
 * Extract raw text from a PDF stored in R2.
 */
async function extractText(r2Key: string): Promise<string> {
  const buffer = await downloadFile(r2Key);
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const result = await parser.getText();
  await parser.destroy();
  return result.text.trim();
}

/**
 * Use GPT-4o-mini to produce a structured summary + skills from raw resume text.
 * The summary is designed to fit into an interview system prompt (~500 tokens).
 */
async function summarizeResume(rawText: string): Promise<{ summary: string; skills: string[] }> {
  const truncated = rawText.slice(0, 12_000); // limit input to ~3k tokens

  const response = await openaiClient().chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `You are a resume analysis assistant. Given resume text, output JSON with exactly two fields:
- "summary": A concise professional summary of the candidate (~500 tokens max). Include their experience level, primary domain, key projects, and notable achievements. Written in third person, suitable for an AI interviewer's context.
- "skills": An array of specific technical skills, languages, frameworks, and tools mentioned. Normalize names (e.g. "React.js" → "React", "Golang" → "Go"). Deduplicate and keep only concrete, specific skills. Max 30 items.

Output ONLY valid JSON. No markdown, no explanations.`,
      },
      {
        role: 'user',
        content: truncated,
      },
    ],
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned empty response for resume summarization');

  const parsed = JSON.parse(content) as { summary: string; skills: string[] };

  if (!parsed.summary || !Array.isArray(parsed.skills)) {
    throw new Error('OpenAI response missing required fields (summary, skills)');
  }

  return {
    summary: parsed.summary,
    skills: parsed.skills.slice(0, 30),
  };
}

/**
 * Full parse pipeline: extract text from PDF in R2, then summarize with LLM.
 */
export async function parseResume(r2Key: string): Promise<ParsedResume> {
  const parsed_text = await extractText(r2Key);

  if (!parsed_text || parsed_text.length < 50) {
    throw new Error('PDF appears empty or could not be parsed');
  }

  const { summary, skills } = await summarizeResume(parsed_text);

  return { parsed_text, summary, skills };
}
