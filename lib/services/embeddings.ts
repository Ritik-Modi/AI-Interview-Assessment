import 'server-only';
import OpenAI from 'openai';
import { serverEnv } from '@/app/src/lib/env';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { ProblemDifficulty, CodingProblem } from '@/lib/types/problem';

const EMBEDDING_MODEL = 'text-embedding-3-small';
const EMBEDDING_DIMENSIONS = 512;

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

  const { data, error } = await (supabaseAdmin() as any).rpc('match_problems', {
    query_embedding: JSON.stringify(queryEmbedding),
    match_role: role ?? null,
    match_difficulty: difficulty ?? null,
    filter_tags: weakTags ?? null,
    exclude_ids: excludeIds,
    match_count: count,
  });

  if (error) {
    console.error('[embeddings] match_problems RPC failed:', error.message);
    return [];
  }

  return (data ?? []).map((row: any) => ({
    id: row.id,
    source: 'custom' as const,
    title: row.title,
    difficulty: row.difficulty,
    tags: row.tags ?? [],
    description: row.description,
    url: '',
  }));
}
