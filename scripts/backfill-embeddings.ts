// =====================================================================
// backfill-embeddings.ts — Generate embeddings for all problems that
// have a null embedding column.
//
// Uses OpenAI text-embedding-3-small (512 dims) via batch API calls.
// Processes in batches of 100 to stay within rate limits.
//
// Run with:  npx tsx scripts/backfill-embeddings.ts
// =====================================================================

import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const OPENAI_KEY = process.env.OPENAI_API_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY || !OPENAI_KEY) {
  console.error(
    'Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or OPENAI_API_KEY',
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const openai = new OpenAI({ apiKey: OPENAI_KEY });

const EMBEDDING_MODEL = 'text-embedding-3-small';
const EMBEDDING_DIMENSIONS = 512;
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
  // Count problems missing embeddings
  const { count, error: countErr } = await supabase
    .from('problems')
    .select('id', { count: 'exact', head: true })
    .is('embedding', null);

  if (countErr) {
    throw new Error(`Failed to count problems: ${countErr.message}`);
  }

  console.log(`Found ${count} problems with null embeddings`);

  if (!count || count === 0) {
    console.log('Nothing to do.');
    return;
  }

  let processed = 0;
  let offset = 0;

  while (processed < count) {
    // Fetch a batch of problems without embeddings
    const { data: problems, error: fetchErr } = await supabase
      .from('problems')
      .select('id, title, description, tags, difficulty')
      .is('embedding', null)
      .order('created_at', { ascending: true })
      .range(0, BATCH_SIZE - 1);

    if (fetchErr) {
      throw new Error(`Failed to fetch problems: ${fetchErr.message}`);
    }

    if (!problems || problems.length === 0) break;

    const texts = problems.map((p) =>
      buildText({
        title: p.title,
        description: p.description,
        tags: p.tags ?? [],
        difficulty: p.difficulty,
      }),
    );

    const embeddingRes = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      dimensions: EMBEDDING_DIMENSIONS,
      input: texts,
    });

    const embeddings = embeddingRes.data
      .sort((a, b) => a.index - b.index)
      .map((d) => d.embedding);

    // Update each row with its embedding
    let batchUpdated = 0;
    for (let i = 0; i < problems.length; i++) {
      const { error: updateErr } = await supabase
        .from('problems')
        .update({ embedding: JSON.stringify(embeddings[i]) } as any)
        .eq('id', problems[i].id);

      if (updateErr) {
        console.error(
          `  Failed to update ${problems[i].id}: ${updateErr.message}`,
        );
        continue;
      }
      batchUpdated++;
    }

    processed += batchUpdated;
    const pct = Math.round((processed / count) * 100);
    console.log(
      `  Batch done — ${processed}/${count} (${pct}%) [${batchUpdated} updated this batch]`,
    );

    await sleep(DELAY_MS);
  }

  console.log(`\nDone! Generated embeddings for ${processed} problems.`);
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
