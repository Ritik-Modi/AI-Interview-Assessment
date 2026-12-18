// Our original problem bank, read from scripts/problems/original-problems.json
// (built by scripts/problems/build_original.py, which computes every expected
// output by running the reference solution). Used by db:seed and db:seed-problems.

import fs from 'node:fs';
import path from 'node:path';
import { and, eq, inArray, like } from 'drizzle-orm';
import { withVisibility } from '../../lib/coding/tests';
import { problems, type NewProblem } from '../../lib/db/schema';
import type { DbHandle } from '../../lib/db/connection';

export const SEED_PREFIX = 'seed/';
/** Examples shown on the page; the rest of each problem's tests are hidden. */
const VISIBLE_TESTS = 2;

type JsonProblem = {
  source_id: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  tags: string[];
  roles: string[];
  description: string;
  test_cases: { input: string; expected_output: string }[];
  solution_code: string;
  language: string;
};

export function loadOriginalProblems(): NewProblem[] {
  const file = path.resolve(process.cwd(), 'scripts/problems/original-problems.json');
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')) as JsonProblem[];
  return rows.map((p) => {
    if (!p.source_id.startsWith(SEED_PREFIX)) throw new Error(`bad source_id ${p.source_id}`);
    if (p.test_cases.length <= VISIBLE_TESTS) throw new Error(`${p.title}: needs hidden tests`);
    return {
      ...p,
      test_cases: withVisibility(p.test_cases, VISIBLE_TESTS),
      source: 'custom',
      source_url: null,
      license: null,
      original: true,
    };
  });
}

/**
 * Upserts the bank by source_id: existing rows are updated in place, so their
 * ids, and every user's history and attempts on them, survive a re-seed.
 * Seed rows no longer in the JSON are deleted. One transaction.
 */
export async function upsertOriginalProblems(
  db: DbHandle['db'],
  rows: NewProblem[],
): Promise<{ inserted: number; updated: number; deleted: number }> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: problems.id, source_id: problems.source_id })
      .from(problems)
      .where(and(eq(problems.source, 'custom'), like(problems.source_id, `${SEED_PREFIX}%`)));
    const idBySourceId = new Map(existing.map((r) => [r.source_id, r.id]));

    let inserted = 0;
    let updated = 0;
    for (const row of rows) {
      const id = idBySourceId.get(row.source_id ?? null);
      if (id) {
        // Content changed, so the stored embedding is stale; backfill recomputes it.
        await tx.update(problems).set({ ...row, embedding: null }).where(eq(problems.id, id));
        updated++;
      } else {
        await tx.insert(problems).values(row);
        inserted++;
      }
    }

    const keep = new Set(rows.map((r) => r.source_id));
    const stale = existing.filter((r) => !keep.has(r.source_id)).map((r) => r.id);
    if (stale.length > 0) await tx.delete(problems).where(inArray(problems.id, stale));
    return { inserted, updated, deleted: stale.length };
  });
}
