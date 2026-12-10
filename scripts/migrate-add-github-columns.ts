// =====================================================================
// migrate-add-github-columns.ts — Adds solution_code and language
// columns to the problems table for GitHub dataset support.
//
// Run with:  npx tsx scripts/migrate-add-github-columns.ts
// =====================================================================

import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  console.log('Running migration: add solution_code and language columns to problems...');

  const { error: err1 } = await supabase.rpc('exec_sql', {
    query: 'ALTER TABLE problems ADD COLUMN IF NOT EXISTS solution_code text;',
  });

  if (err1) {
    console.log('rpc exec_sql not available, trying raw SQL via REST...');

    const res1 = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
      },
      body: JSON.stringify({
        query: 'ALTER TABLE problems ADD COLUMN IF NOT EXISTS solution_code text;',
      }),
    });

    if (!res1.ok) {
      console.log('rpc not available. Please run these SQL statements manually in the Supabase SQL Editor:');
      console.log('');
      console.log('  ALTER TABLE problems ADD COLUMN IF NOT EXISTS solution_code text;');
      console.log('  ALTER TABLE problems ADD COLUMN IF NOT EXISTS language text;');
      console.log('');
      console.log('Or use: supabase db push');
      return;
    }
  } else {
    console.log('  Added solution_code column');
  }

  const { error: err2 } = await supabase.rpc('exec_sql', {
    query: 'ALTER TABLE problems ADD COLUMN IF NOT EXISTS language text;',
  });

  if (err2) {
    console.log('  Warning: language column may need manual addition');
  } else {
    console.log('  Added language column');
  }

  // Verify columns exist by attempting a query
  const { data, error: verifyErr } = await supabase
    .from('problems')
    .select('solution_code, language')
    .limit(1);

  if (verifyErr) {
    console.log('\nVerification failed — columns may not exist yet.');
    console.log('Run these in the Supabase SQL Editor:');
    console.log('');
    console.log('  ALTER TABLE problems ADD COLUMN IF NOT EXISTS solution_code text;');
    console.log('  ALTER TABLE problems ADD COLUMN IF NOT EXISTS language text;');
  } else {
    console.log('\nMigration verified — both columns exist.');
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
