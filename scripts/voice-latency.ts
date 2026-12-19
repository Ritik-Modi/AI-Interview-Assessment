// pnpm voice:latency [--days 7] — voice-to-voice latency for the M1 exit
// check (T12): p50 / p95 heard in candidates' browsers (voice_heard_gaps)
// next to the worker's own number (voice_turn_metrics.tts_first_byte_ms),
// over interviews started in the last N days. Read only. Point
// DATABASE_URL at the database to read (production for the Jaipur numbers).

import { and, gte, inArray, isNotNull } from 'drizzle-orm';
import { interviews, voiceHeardGaps, voiceTurnMetrics } from '../lib/db/schema';
import { percentile } from '../lib/voice/timing';
import { describeDatabase, openScriptDb, requireDatabaseUrl } from './lib/db';

async function main() {
  const i = process.argv.indexOf('--days');
  const days = i > -1 ? Number(process.argv[i + 1]) : 7;
  if (!Number.isFinite(days) || days <= 0) throw new Error('--days must be a positive number');
  const url = requireDatabaseUrl();
  const { db, client } = openScriptDb(url);
  try {
    const since = new Date(Date.now() - days * 86_400_000);
    const recent = await db
      .select({ id: interviews.id })
      .from(interviews)
      .where(gte(interviews.started_at, since));
    const ids = recent.map((r) => r.id);
    const heard = ids.length
      ? await db
          .select({
            ms: voiceHeardGaps.heard_ms,
            quality: voiceHeardGaps.connection_quality,
            interview: voiceHeardGaps.interview_id,
          })
          .from(voiceHeardGaps)
          .where(inArray(voiceHeardGaps.interview_id, ids))
      : [];
    const worker = ids.length
      ? await db
          .select({ ms: voiceTurnMetrics.tts_first_byte_ms })
          .from(voiceTurnMetrics)
          .where(
            and(
              inArray(voiceTurnMetrics.interview_id, ids),
              isNotNull(voiceTurnMetrics.tts_first_byte_ms),
            ),
          )
      : [];

    const line = (label: string, xs: number[]) =>
      console.log(
        `${label.padEnd(34)} n=${String(xs.length).padStart(4)}  p50 ${percentile(xs, 50) ?? '–'} ms  p95 ${percentile(xs, 95) ?? '–'} ms`,
      );
    console.log(
      `${describeDatabase(url)} · interviews started in the last ${days} days: ${ids.length}`,
    );
    line(
      'heard in the browser (all)',
      heard.map((h) => h.ms),
    );
    line(
      'heard, connection good/excellent',
      heard.filter((h) => h.quality === 'good' || h.quality === 'excellent').map((h) => h.ms),
    );
    line(
      'worker (speech end → TTS byte)',
      worker.map((w) => w.ms!),
    );
    console.log(`interviews with heard gaps: ${new Set(heard.map((h) => h.interview)).size}`);
    console.log('M1 exit check: heard p50 under 1200 ms from Jaipur.');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
