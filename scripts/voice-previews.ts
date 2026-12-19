// pnpm voice:previews [--yes] — renders the short interviewer voice previews
// for the setup page (public/voices/<key>.mp3) with ElevenLabs, in the same
// model the worker uses. Run it once, or again after a voice changes in
// lib/voice/voices.ts. Costs about 80 characters per voice.

import fs from 'node:fs';
import path from 'node:path';
import { PREVIEW_LINE, VOICES } from '../lib/voice/voices';

const OUT_DIR = path.join(process.cwd(), 'public', 'voices');

async function main() {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set (.env.local)');
  const model = process.env.ELEVENLABS_TTS_MODEL?.trim() || 'eleven_flash_v2_5';
  const chars = PREVIEW_LINE.length * VOICES.length;
  console.log(
    `${VOICES.length} voices × ${PREVIEW_LINE.length} characters = ${chars} TTS characters (${model}).`,
  );
  if (!process.argv.includes('--yes')) {
    console.log('Add --yes to render them.');
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const v of VOICES) {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${v.elevenLabsId}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: PREVIEW_LINE, model_id: model, language_code: 'en' }),
      },
    );
    if (!res.ok) throw new Error(`${v.key}: HTTP ${res.status} ${await res.text()}`);
    const file = path.join(OUT_DIR, `${v.key}.mp3`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(
      `${v.key} → ${path.relative(process.cwd(), file)} (${fs.statSync(file).size} bytes)`,
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
