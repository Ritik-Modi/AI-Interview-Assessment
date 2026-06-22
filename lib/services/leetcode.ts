import 'server-only';
import type { CodingProblem, ProblemDifficulty } from '@/lib/types/problem';

const BASE_URL = 'https://alfa-leetcode-api.onrender.com';
const REQUEST_DELAY_MS = 1000;

interface LCProblemListResponse {
  totalQuestions: number;
  count: number;
  problemsetQuestionList: {
    title: string;
    titleSlug: string;
    difficulty: string;
    topicTags: { name: string; id: string; slug: string }[];
    acRate: number;
    isPaidOnly: boolean;
    questionFrontendId: string;
    status: string | null;
    hasSolution: boolean;
    hasVideoSolution: boolean;
  }[];
}

interface LCProblemDetail {
  link: string;
  questionId: string;
  questionFrontendId: string;
  questionTitle: string;
  titleSlug: string;
  difficulty: string;
  isPaidOnly: boolean;
  question: string;
  exampleTestcases: string;
  topicTags: { name: string; slug: string }[];
  hints: string[];
  likes: number;
  dislikes: number;
  similarQuestions: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeDifficulty(d: string): ProblemDifficulty {
  const lower = d.toLowerCase();
  if (lower === 'easy') return 'easy';
  if (lower === 'hard') return 'hard';
  return 'medium';
}

function stripHtml(html: string): string {
  return html
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, content) => `\n${content}\n`)
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '**$1**')
    .replace(/<em>([\s\S]*?)<\/em>/gi, '*$1*')
    .replace(/<li>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<p>([\s\S]*?)<\/p>/gi, '$1\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseExamples(html: string): { input: string; output: string }[] {
  const examples: { input: string; output: string }[] = [];
  const pattern = /Input:\s*([\s\S]*?)Output:\s*([\s\S]*?)(?=(?:Input:|Explanation:|Constraints:|$))/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    examples.push({
      input: match[1].replace(/<[^>]+>/g, '').trim(),
      output: match[2].replace(/<[^>]+>/g, '').trim(),
    });
  }
  return examples;
}

interface FetchLeetcodeOptions {
  tags?: string[];
  difficulty?: ProblemDifficulty;
  count?: number;
  skip?: number;
}

export async function fetchLeetcodeProblems(
  options: FetchLeetcodeOptions = {},
): Promise<CodingProblem[]> {
  const { tags, difficulty, count = 20, skip = 0 } = options;

  const url = new URL(`${BASE_URL}/problems`);
  url.searchParams.set('limit', String(count));
  url.searchParams.set('skip', String(skip));
  if (tags && tags.length > 0) {
    url.searchParams.set('tags', tags.join(','));
  }
  if (difficulty) {
    url.searchParams.set('difficulty', difficulty.toUpperCase());
  }

  const res = await fetch(url.toString(), { next: { revalidate: 3600 } });
  if (!res.ok) {
    throw new Error(`LeetCode API returned ${res.status}: ${res.statusText}`);
  }

  const data: LCProblemListResponse = await res.json();

  return data.problemsetQuestionList
    .filter((p) => !p.isPaidOnly)
    .map((p) => ({
      id: `lc-${p.titleSlug}`,
      source: 'leetcode' as const,
      title: p.title,
      difficulty: normalizeDifficulty(p.difficulty),
      tags: p.topicTags.map((t) => t.name),
      description: '',
      url: `https://leetcode.com/problems/${p.titleSlug}/`,
    }));
}

export async function fetchLeetcodeProblemDetail(
  titleSlug: string,
): Promise<CodingProblem> {
  const res = await fetch(`${BASE_URL}/select?titleSlug=${encodeURIComponent(titleSlug)}`);
  if (!res.ok) {
    throw new Error(`LeetCode detail API returned ${res.status} for "${titleSlug}"`);
  }

  const data: LCProblemDetail = await res.json();
  const examples = parseExamples(data.question);

  return {
    id: `lc-${data.titleSlug}`,
    source: 'leetcode',
    title: data.questionTitle,
    difficulty: normalizeDifficulty(data.difficulty),
    tags: data.topicTags.map((t) => t.name),
    description: stripHtml(data.question),
    url: `https://leetcode.com/problems/${data.titleSlug}/`,
    examples,
  };
}

export async function fetchLeetcodeProblemsWithDetails(
  options: FetchLeetcodeOptions = {},
): Promise<CodingProblem[]> {
  const problems = await fetchLeetcodeProblems(options);
  const detailed: CodingProblem[] = [];

  for (const problem of problems) {
    const slug = problem.url.split('/problems/')[1]?.replace(/\/$/, '');
    if (!slug) continue;

    try {
      const detail = await fetchLeetcodeProblemDetail(slug);
      detailed.push(detail);
    } catch (err) {
      console.warn(`[leetcode] Failed to fetch detail for ${slug}:`, err);
      detailed.push(problem);
    }

    await sleep(REQUEST_DELAY_MS);
  }

  return detailed;
}
