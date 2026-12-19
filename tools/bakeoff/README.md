# STT/TTS bake-off (T10)

Compares Sarvam Saaras v4, Deepgram Nova-3 and ElevenLabs Scribe on Indian English and Hinglish interview speech, and three interviewer voices: Sarvam Bulbul v4 Flash, ElevenLabs Flash v2.5 and Caramel-2 (open source, runs on a Mac). The interviewer speaks English only (D9), so an English-only voice qualifies. The result picks the vendors for D4 (see `docs/NOTES.md`, "STT/TTS bake-off").

Everything it writes goes to `tools/bakeoff/data/` (git-ignored): recordings, transcripts, votes, keys and the report. **Recordings are personal data.** Delete the folder when the test is done (the consent text promises within 60 days).

## What it measures

| Metric | How |
|---|---|
| WER | Word error rate against the reference, corpus-level, per prompt kind. Both sides go through `lib/normalize.ts` first, so `O(n²)` = "big O of n squared" and `10^5` = "ten to the power five". Hinglish prompts compare a loose romanised key, so "है" = "hai". |
| Tech-term recall | Of the terms from `evals/tech-terms.txt` (~300) found in the reference, the share also found in the transcript. Spacing and case are ignored ("use effect" = "useEffect"). |
| Number accuracy | Numbers and complexity expressions ("o(n log n)", "10^5", "300") in the reference, matched whole. |
| Streaming latency | Recordings are played to each vendor's WebSocket in real time. At the end of speech (found from the audio) the script sends the vendor's finalize (`Finalize` / `speech_end` / `commit`), as our VAD will in T11, and times the final transcript. Also first partial and connect time. |
| TTS first byte | Time to the first MP3 byte over HTTP streaming, 10 interviewer lines × 3. |
| TTS preference | Blind A/B listening page; order is random per line. |

The 20 prompts are in `prompts.ts`: 13 English and 3 Hinglish sentences to read (written as they are spoken, so the text is the reference), and 4 free answers that need a typed reference.

## Steps

### 1. Keys (Ritik)

Add to `.env.local`:

```
SARVAM_API_KEY=...
DEEPGRAM_API_KEY=...
ELEVENLABS_API_KEY=...
ELEVENLABS_TTS_VOICE_ID=...      # an Indian-English voice from the ElevenLabs voice library
BAKEOFF_LOCATION=jaipur-home-wifi
```

Optional overrides: `SARVAM_TTS_SPEAKER` (default `aparna_en_edtech`), `ELEVENLABS_STT_MODEL` (`scribe_v3`), `ELEVENLABS_STT_LIVE_MODEL` (`scribe_v3_live`), `ELEVENLABS_TTS_MODEL` (`eleven_flash_v2_5`), `DEEPGRAM_STT_MODEL` (`nova-3`). A missing key skips that vendor.

### 2. Record about 20 people (Ritik)

```
pnpm bakeoff:record --https
```

It prints three links. Share the **participant** link (`/?k=...`). Phones must be on the same Wi-Fi and accept the self-signed certificate once ("Advanced" → "Proceed"). On a laptop, `pnpm bakeoff:record` without `--https` serves `http://localhost:5180`.

Aim for a spread: North, South, East and West accents, about half on phone and half on laptop, some fan or hostel noise. A speaker who does both devices enters their code (S07) on the second one. Each session takes about 10 minutes. Recordings are 16 kHz mono WAV, made with the browser's default echo cancellation, noise suppression and gain, as the LiveKit client will use.

### 3. Type the free-answer references (Ritik)

Open the **admin** link (`/refs?k=...`, never share it). Type what each speaker said in p17–p20 **before** looking at any transcript. Without references the free answers only count toward latency, not accuracy. Fix a read prompt only if the speaker clearly said something else.

### 4. Run the vendors

Every script prints the audio minutes and list-price cost first and only spends with `--yes`. Results are cached, so a re-run only sends new recordings.

```
pnpm bakeoff:stt                      # estimate
pnpm bakeoff:stt --yes                # sarvam, deepgram, elevenlabs
pnpm bakeoff:stt --yes --only-keyterms   # the "+kt" runs: 50 question-aware keyterms per prompt
pnpm bakeoff:latency --yes            # 5 prompts per session, streamed in real time (≈1 min of wall time per session per vendor)
pnpm bakeoff:tts --yes                # clips for /listen and first-byte timings
pnpm bakeoff:report                   # tables → data/report.md
pnpm bakeoff:report --notes           # also appends them to docs/NOTES.md
```

Extra STT configs: `--systems sarvam-auto,sarvam-en,sarvam-translit,deepgram-en`.

Sarvam's ₹100 sign-up credit covers about 200 minutes at ₹0.49/min. 20 sessions × 20 prompts is about 80 minutes for one batch run, so plain + keyterms + latency fits, extra Sarvam configs may not.

### 5. Caramel-2 (optional, free, local)

[Caramel-2](https://huggingface.co/naklecha/caramel-2) (Cloudy, Apache-2.0) is a 1.1B English TTS model for Apple Silicon Macs. It is set up in `~/code/caramel-2` (code, a Python 3.12 venv and 2.2 GB of weights). To set it up again:

```
git clone https://github.com/naklecha/caramel-2.git ~/code/caramel-2 && cd ~/code/caramel-2
uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/hf download naklecha/caramel-2 config.json tokenizer.json model.safetensors vocoder.safetensors voices.safetensors --local-dir weights
```

Start its server in a second terminal before `pnpm bakeoff:tts`; the TTS run skips it when the server is down:

```
~/code/caramel-2/.venv/bin/python tools/bakeoff/caramel_server.py    # http://127.0.0.1:5181
```

`CARAMEL_VOICE=caramel-2-male` switches the voice. Measured on the M4 MacBook (19 Dec): first byte p50 209 ms over 30 requests, about 1.9 s to make 3.4 s of audio. Limits from its model card: English only, two voices with no Indian accent, about 1 in 10 numbers or letters wrong, tested only on macOS (our servers are Linux), and up to 5.3 GB of memory per process.

### 6. Listening test

After `pnpm bakeoff:tts --yes`, share `/listen?k=<participant key>` with 10 or more listeners. With three voices, each listener hears every pair, about three lines each. Then re-run the report.

### Offline dry run (no keys, no people)

```
BAKEOFF_DATA=/tmp/bk pnpm bakeoff:stt --systems mock-a,mock-b --yes
BAKEOFF_DATA=/tmp/bk pnpm bakeoff:latency --systems mock-a,mock-b --yes
BAKEOFF_DATA=/tmp/bk pnpm bakeoff:tts --systems mock-tts-a,mock-tts-b --yes
BAKEOFF_DATA=/tmp/bk pnpm bakeoff:report
```

(Record a session or two into `/tmp/bk` first with `BAKEOFF_DATA=/tmp/bk pnpm bakeoff:record`.)

## Notes and limits

- **API details were read from the vendor docs on 19 Dec 2026 but never called with a real key.** Expect to fix a parameter name on first contact. The ones least sure: ElevenLabs `scribe_v3` model id for batch and how it wants the `keyterms` list (repeated form fields / query params), and Deepgram keyterms with `language=multi`. A 4xx prints the vendor's message; the file is marked failed and retried on the next run.
- Deepgram streams with `endpointing=false` so every vendor finalizes on our signal. Sarvam streams in `endpointing=manual`, ElevenLabs in `commit_strategy=manual`.
- "Finalize → final" excludes our own VAD hangover and the LLM; T11 measures those. The report's latency budget (STT final ≤ 400 ms, TTS first byte ≤ 350 ms) is our split of the 1.2 s M1 target, not a vendor figure.
- Run the latency test from Jaipur on a normal connection, and once more from the Mumbai VM when it exists (T11), with a different `BAKEOFF_LOCATION`.
- Hinglish WER is approximate: the loose key forgives spelling, so it slightly flatters every vendor equally. Tech-term recall and number accuracy are the sharper signals.
- The end-of-speech detector is a simple energy threshold. On noisy recordings it may place end of speech late, which makes every vendor look a little faster, equally.
