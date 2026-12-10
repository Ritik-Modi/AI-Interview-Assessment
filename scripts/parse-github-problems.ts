// =====================================================================
// parse-github-problems.ts — Parsers for GitHub problem datasets.
//
// 1. interactive-coding-challenges: Jupyter notebooks with Problem /
//    Solution / Test cells, organized by category folders.
// 2. awesome-interview-questions: README-driven Q&A lists organized
//    by language / topic sections.
//
// Each parser returns an array of ParsedProblem objects
// ready to insert into `problems` (see seed-github-problems.ts).
// =====================================================================

import * as fs from 'fs';
import * as path from 'path';

type ProblemDifficulty = 'easy' | 'medium' | 'hard';

export interface ParsedProblem {
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  roles: string[];
  test_cases: { input: string; expected_output: string }[];
  source: 'github';
  external_id: string;
  url: string;
  solution_code: string;
  language: string;
}

// ─── Jupyter Notebook types ─────────────────────────────────────────────

interface NotebookCell {
  cell_type: 'markdown' | 'code' | 'raw';
  source: string[];
  metadata?: Record<string, unknown>;
}

interface Notebook {
  cells: NotebookCell[];
  metadata?: {
    kernelspec?: { language?: string };
    language_info?: { name?: string };
  };
}

// ─── Category → difficulty heuristic ────────────────────────────────────

const CATEGORY_DIFFICULTY: Record<string, ProblemDifficulty> = {
  arrays_strings: 'easy',
  linked_lists: 'medium',
  stacks_queues: 'easy',
  graphs_trees: 'medium',
  sorting_searching: 'medium',
  recursion_dynamic: 'hard',
  bit_manipulation: 'medium',
  math_probability: 'medium',
  online_judges: 'hard',
  system_design: 'hard',
};

function difficultyFromCategory(category: string): ProblemDifficulty {
  const lower = category.toLowerCase().replace(/[- ]/g, '_');
  for (const [key, diff] of Object.entries(CATEGORY_DIFFICULTY)) {
    if (lower.includes(key)) return diff;
  }
  return 'medium';
}

// ─── Helpers ────────────────────────────────────────────────────────────

function cellText(cell: NotebookCell): string {
  return cell.source.join('').trim();
}

function extractSection(cells: NotebookCell[], marker: RegExp): string {
  for (let i = 0; i < cells.length; i++) {
    const text = cellText(cells[i]);
    if (marker.test(text)) {
      if (i + 1 < cells.length) {
        return cellText(cells[i + 1]);
      }
      const lines = text.split('\n');
      return lines.slice(1).join('\n').trim();
    }
  }
  return '';
}

function extractTestCases(testCode: string): { input: string; expected_output: string }[] {
  const cases: { input: string; expected_output: string }[] = [];
  const assertRegex = /assert_equal\s*\(\s*.*?\.(\w+)\(([^)]*)\)\s*,\s*([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = assertRegex.exec(testCode)) !== null) {
    cases.push({
      input: match[2].trim(),
      expected_output: match[3].trim(),
    });
  }
  if (cases.length === 0) {
    const simpleAssert = /assert[_a-z]*\s*\(([^,]+),\s*([^)]+)\)/gi;
    while ((match = simpleAssert.exec(testCode)) !== null) {
      cases.push({
        input: match[1].trim(),
        expected_output: match[2].trim(),
      });
    }
  }
  return cases;
}

// ─── Parser 1: interactive-coding-challenges ────────────────────────────

export function parseInteractiveCodingChallenges(repoPath: string): ParsedProblem[] {
  const problems: ParsedProblem[] = [];

  if (!fs.existsSync(repoPath)) {
    console.error(`Repository path not found: ${repoPath}`);
    return problems;
  }

  const categoryDirs = fs.readdirSync(repoPath).filter((entry) => {
    const fullPath = path.join(repoPath, entry);
    return fs.statSync(fullPath).isDirectory() && !entry.startsWith('.');
  });

  for (const category of categoryDirs) {
    const categoryPath = path.join(repoPath, category);
    const challengeDirs = fs.readdirSync(categoryPath).filter((entry) => {
      const fullPath = path.join(categoryPath, entry);
      return fs.statSync(fullPath).isDirectory();
    });

    for (const challenge of challengeDirs) {
      const challengePath = path.join(categoryPath, challenge);
      const notebooks = fs.readdirSync(challengePath).filter(
        (f) => f.endsWith('.ipynb') && !f.includes('checkpoint'),
      );

      const challengeNotebook = notebooks.find(
        (f) => f.includes('challenge') || f.includes('solution'),
      ) ?? notebooks[0];

      if (!challengeNotebook) continue;

      try {
        const raw = fs.readFileSync(path.join(challengePath, challengeNotebook), 'utf-8');
        const notebook: Notebook = JSON.parse(raw);

        const description = extractSection(notebook.cells, /##?\s*(Problem|Constraints|Design)/i);
        const solutionCode = extractSection(notebook.cells, /##?\s*(Solution|Algorithm)/i);
        const testCode = extractSection(notebook.cells, /##?\s*(Unit Test|Test)/i);

        if (!description && !solutionCode) continue;

        const title = challenge
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());

        const lang =
          notebook.metadata?.language_info?.name ??
          notebook.metadata?.kernelspec?.language ??
          'python';

        const tags = [category.replace(/_/g, ' ')];
        if (category.includes('graph') || category.includes('tree')) tags.push('trees', 'graphs');
        if (category.includes('sort')) tags.push('sorting');
        if (category.includes('dynamic') || category.includes('recursion')) tags.push('dynamic programming');
        if (category.includes('array') || category.includes('string')) tags.push('arrays', 'strings');

        problems.push({
          title,
          description: description || `Solve the "${title}" challenge.`,
          difficulty: difficultyFromCategory(category),
          tags,
          roles: ['swe', 'backend', 'frontend'],
          test_cases: extractTestCases(testCode),
          source: 'github',
          external_id: `icc/${category}/${challenge}`,
          url: `https://github.com/donnemartin/interactive-coding-challenges/tree/master/${category}/${challenge}`,
          solution_code: solutionCode,
          language: lang,
        });
      } catch {
        console.warn(`  Skipping ${challengePath}: parse error`);
      }
    }
  }

  return problems;
}

// ─── Parser 2: awesome-interview-questions ──────────────────────────────

export function parseAwesomeInterviewQuestions(repoPath: string): ParsedProblem[] {
  const problems: ParsedProblem[] = [];

  const readmePath = path.join(repoPath, 'README.md');
  if (!fs.existsSync(readmePath)) {
    console.error(`README.md not found at: ${readmePath}`);
    return problems;
  }

  const content = fs.readFileSync(readmePath, 'utf-8');
  const lines = content.split('\n');

  let currentCategory = '';
  let questionBuffer: string[] = [];

  const LANGUAGE_TAGS: Record<string, string[]> = {
    javascript: ['javascript', 'frontend'],
    python: ['python', 'backend'],
    java: ['java', 'backend'],
    'c#': ['csharp', 'backend'],
    ruby: ['ruby', 'backend'],
    php: ['php', 'backend'],
    'node.js': ['nodejs', 'backend'],
    react: ['react', 'frontend'],
    angular: ['angular', 'frontend'],
    swift: ['swift', 'ios'],
    kotlin: ['kotlin', 'android'],
    go: ['golang', 'backend'],
    rust: ['rust', 'systems'],
    sql: ['sql', 'database'],
    'data structures': ['data structures', 'algorithms'],
    algorithms: ['algorithms'],
    'system design': ['system design', 'architecture'],
    os: ['operating systems', 'systems'],
  };

  function flushQuestion() {
    if (questionBuffer.length === 0 || !currentCategory) return;

    const text = questionBuffer.join('\n').trim();
    if (text.length < 10) {
      questionBuffer = [];
      return;
    }

    const title = text.split('\n')[0].replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').slice(0, 120);
    const catLower = currentCategory.toLowerCase();
    const tags = LANGUAGE_TAGS[catLower] ?? [currentCategory.toLowerCase()];
    tags.push('interview questions');

    problems.push({
      title,
      description: text,
      difficulty: 'medium',
      tags,
      roles: ['swe', 'backend', 'frontend'],
      test_cases: [],
      source: 'github',
      external_id: `aiq/${currentCategory.toLowerCase().replace(/\s+/g, '-')}/${problems.length}`,
      url: 'https://github.com/MaximAbramchuck/awesome-interview-questions',
      solution_code: '',
      language: catLower,
    });

    questionBuffer = [];
  }

  for (const line of lines) {
    const headerMatch = line.match(/^#{1,3}\s+(.+)/);
    if (headerMatch) {
      flushQuestion();
      const heading = headerMatch[1].trim().replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
      if (heading.length > 2 && !heading.toLowerCase().includes('table of contents')) {
        currentCategory = heading;
      }
      continue;
    }

    const bulletMatch = line.match(/^[-*]\s+\[([^\]]+)\]\(([^)]+)\)/);
    if (bulletMatch) {
      flushQuestion();
      const linkTitle = bulletMatch[1].trim();
      const linkUrl = bulletMatch[2].trim();
      if (linkTitle.length > 5 && currentCategory) {
        const catLower = currentCategory.toLowerCase();
        const tags = LANGUAGE_TAGS[catLower] ?? [currentCategory.toLowerCase()];
        tags.push('interview questions');

        problems.push({
          title: linkTitle.slice(0, 120),
          description: `${linkTitle} — curated interview resource for ${currentCategory}.`,
          difficulty: 'medium',
          tags,
          roles: ['swe', 'backend', 'frontend'],
          test_cases: [],
          source: 'github',
          external_id: `aiq/${currentCategory.toLowerCase().replace(/\s+/g, '-')}/${problems.length}`,
          url: linkUrl.startsWith('http') ? linkUrl : `https://github.com/MaximAbramchuck/awesome-interview-questions`,
          solution_code: '',
          language: catLower,
        });
      }
      continue;
    }

    if (line.trim().length > 0) {
      questionBuffer.push(line);
    }
  }

  flushQuestion();
  return problems;
}
