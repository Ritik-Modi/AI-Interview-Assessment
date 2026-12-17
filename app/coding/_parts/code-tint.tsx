'use client';
// Tiny syntax tint for static code previews (no editor needed). Used by the coding setup.
import { Fragment } from 'react';

export const LANGS = [
  { id: 'cpp', label: 'C++', file: 'solution.cpp', monaco: 'cpp' },
  { id: 'java', label: 'Java', file: 'Main.java', monaco: 'java' },
  { id: 'python', label: 'Python', file: 'solution.py', monaco: 'python' },
  { id: 'javascript', label: 'JavaScript', file: 'solution.js', monaco: 'javascript' },
] as const;
export type LangId = (typeof LANGS)[number]['id'];

const KEYWORDS = new Set([
  // shared / C-family
  'int',
  'long',
  'void',
  'return',
  'for',
  'if',
  'else',
  'while',
  'break',
  'auto',
  'using',
  'namespace',
  'const',
  'let',
  'new',
  'public',
  'class',
  'static',
  'import',
  'true',
  'false',
  'null',
  // python
  'def',
  'in',
  'from',
  'not',
  'and',
  'or',
  'None',
  'True',
  'False',
]);
const TYPES = new Set([
  'vector',
  'unordered_map',
  'Map',
  'HashMap',
  'Scanner',
  'String',
  'Integer',
  'Long',
  'System',
  'std',
  'cin',
  'cout',
  'sys',
  'print',
  'enumerate',
  'list',
  'map',
  'require',
  'console',
  'Number',
]);

const TOKEN =
  /(\/\/.*$|#include.*$|#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b\d+\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_])/gm;

export function TintedCode({ code, lines = 8 }: { code: string; lines?: number }) {
  const rows = code.split('\n').slice(0, lines);
  return (
    <pre className="overflow-x-auto font-mono text-[12.5px] leading-[1.75] text-ink">
      {rows.map((row, i) => (
        <div key={i} className="flex">
          <span className="mr-4 w-5 shrink-0 text-right text-ink-3/70 select-none">{i + 1}</span>
          <code className="whitespace-pre">{row ? tint(row) : ' '}</code>
        </div>
      ))}
    </pre>
  );
}

function tint(row: string) {
  const out: React.ReactNode[] = [];
  let m: RegExpExecArray | null;
  let k = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(row))) {
    const [t, comment, str, num, word] = m;
    let cls = '';
    if (comment) cls = t.startsWith('#include') ? 'text-[#c2187a]' : 'italic text-ink-3';
    else if (str) cls = 'text-[#15803d]';
    else if (num) cls = 'text-[#c2410c]';
    else if (word && KEYWORDS.has(word)) cls = 'font-semibold text-[#7c3aed]';
    else if (word && TYPES.has(word)) cls = 'text-[#c2187a]';
    out.push(
      cls ? (
        <span key={k++} className={cls}>
          {t}
        </span>
      ) : (
        <Fragment key={k++}>{t}</Fragment>
      ),
    );
  }
  return out;
}

export function isLangId(v: string | null): v is LangId {
  return LANGS.some((l) => l.id === v);
}
