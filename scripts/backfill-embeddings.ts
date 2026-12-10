// =====================================================================
// backfill-embeddings.ts — Generate embeddings for all problems that
// have a null embedding column.
//
// Uses OpenAI text-embedding-3-small (512 dims) via batch API calls.
// Processes in batches of 100 to stay within rate limits.
//
// Run with:  pnpm exec tsx scripts/backfill-embeddings.ts  (reads DATABASE_URL, OPENAI_API_KEY)
// =====================================================================

import { asc, count, eq, isNull } from 'drizzle-orm';
import OpenAI from 'openai';
import { EMBEDDING_DIMENSIONS, problems } from '../lib/db/schema';
import { describeDatabase, openScriptDb, requireDatabaseUrl } from './lib/db';

const EMBEDDING_MODEL = 'text-embedding-3-small';
const BATCH_SIZE = 100;
const DELAY_MS = 500;

function buildText(p: {
  title: string;
  description: string;
  tags: string[];
  difficulty: string;
}): string {
  const tagStr = p.tags.length > 0 ? p.tags.join(', ') : '';
  return `${p.title}\n${p.difficulty}\n${tagStr}\n${p.description}`.slice(0, 8000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const url = requireDatabaseUrl();
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!openaiKey) {
    console.error('Missing OPENAI_API_KEY');
    process.exit(1);
  }
  const openai = new OpenAI({ apiKey: openaiKey });
  const { db, client } = openScriptDb(url);

  try {
    const [{ n: total }] = await db
      .select({ n: count() })
      .from(problems)
      .where(isNull(problems.embedding));
    console.log(`Found ${total} problems with null embeddings in ${describeDatabase(url)}`);
    if (total === 0) return;

    let processed = 0;
    while (processed < total) {
      const batch = await db
        .select({
          id: problems.id,
          title: problems.title,
          description: problems.description,
          tags: problems.tags,
          difficulty: problems.difficulty,
        })
        .from(problems)
        .where(isNull(problems.embedding))
        .orderBy(asc(problems.created_at))
        .limit(BATCH_SIZE);
      if (batch.length === 0) break;

      const res = await openai.embeddings.create({
        model: EMBEDDING_MODEL,
        dimensions: EMBEDDING_DIMENSIONS,
        input: batch.map(buildText),
      });
      const embeddings = res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);

      await db.transaction(async (tx) => {
        for (let i = 0; i < batch.length; i++) {
          await tx
            .update(problems)
            .set({ embedding: embeddings[i] })
            .where(eq(problems.id, batch[i].id));
        }
      });

      processed += batch.length;
      console.log(`  ${processed}/${total} (${Math.round((processed / total) * 100)}%)`);
      await sleep(DELAY_MS);
    }

    console.log(`\nDone! Generated embeddings for ${processed} problems.`);
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
