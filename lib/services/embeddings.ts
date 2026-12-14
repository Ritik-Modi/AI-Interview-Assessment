import 'server-only';
import OpenAI from 'openai';
import { serverEnv } from '@/app/src/lib/env';
import { matchProblems } from '@/lib/db/repo/problems';
import { EMBEDDING_DIMENSIONS } from '@/lib/db/schema';
import { examplesFor } from '@/lib/coding/tests';
import type { ProblemDifficulty, CodingProblem } from '@/lib/types/problem';

const EMBEDDING_MODEL = 'text-embedding-3-small';

let _openai: OpenAI | null = null;

function openaiClient(): OpenAI {
  if (_openai) return _openai;
  _openai = new OpenAI({ apiKey: serverEnv().OPENAI_API_KEY });
  return _openai;
}

export function buildProblemEmbeddingText(problem: {
  title: string;
  description: string;
  tags: string[];
  difficulty: string;
}): string {
  const tagStr = problem.tags.length > 0 ? problem.tags.join(', ') : '';
  return `${problem.title}\n${problem.difficulty}\n${tagStr}\n${problem.description}`.slice(
    0,
    8000,
  );
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const res = await openaiClient().embeddings.create({
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    input: text,
  });
  return res.data[0].embedding;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await openaiClient().embeddings.create({
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    input: texts,
  });
  return res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

interface SemanticSearchOptions {
  query: string;
  role?: string;
  difficulty?: ProblemDifficulty;
  weakTags?: string[];
  excludeIds?: string[];
  count?: number;
}

export async function searchProblemsBySimilarity(
  options: SemanticSearchOptions,
): Promise<CodingProblem[]> {
  const { query, role, difficulty, weakTags, excludeIds = [], count = 5 } = options;

  const queryEmbedding = await generateEmbedding(query);

  const rows = await matchProblems({
    embedding: queryEmbedding,
    role,
    difficulty,
    tags: weakTags,
    excludeIds,
    count,
  });

  return rows.map((row) => ({
    id: row.id,
    source: 'custom' as const,
    title: row.title,
    difficulty: row.difficulty,
    tags: row.tags ?? [],
    description: row.description,
    url: '',
    examples: examplesFor(row.test_cases),
  }));
}
