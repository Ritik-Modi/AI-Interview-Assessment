# Voice worker VM

Runs the LiveKit voice agent (`agent/`) for voice interviews. Media goes through LiveKit Cloud; the
worker only makes outbound connections, so the VM needs no open port except SSH.

```
browser ──WebRTC──▶ LiveKit Cloud (India) ◀──WSS── worker on this VM ──▶ ElevenLabs STT/TTS
   │                                                   │              ──▶ interviewer LLM
   └── POST /api/voice/token (Vercel) ── dispatches ───┘              ──▶ Neon (transcripts, timings)
```

The app's `/api/voice/token` signs a join token for the candidate's interview room and asks
LiveKit to dispatch the worker named `interviewer` into it. The worker loads the interview with
the candidate's user id (the token's identity) and runs the round engine from `lib/interview`.

## What Ritik does (the 👤 part)

1. **LiveKit Cloud project.** Already done: `LIVEKIT_URL`, `LIVEKIT_API_KEY` and
   `LIVEKIT_API_SECRET` are in `.env.local` and the worker registered with the India South region.
   Add the same three to Vercel (Production and Preview) so `/api/voice/token` works there.
2. **Create the VM** in Mumbai: Ubuntu 24.04, **2 vCPU and 4 GB RAM** or more (the turn detector
   takes about 400 MB and each job process about 200 MB), for example AWS `ap-south-1` `t3.medium`
   or Azure Central India `B2s`. Add your SSH key. Security group / NSG: SSH (22) from your IP only,
   nothing else inbound.
3. Tell the thread the SSH user and host, or run the steps below yourself.

## Steps

```bash
# 1. On the VM, as root:
scp -r infra/agent ubuntu@<host>:/tmp/agent-infra
ssh ubuntu@<host> 'sudo bash /tmp/agent-infra/setup.sh'

# 2. Fill in the secrets on the VM (same values as the app's production env):
ssh ubuntu@<host> 'sudo nano /etc/interviewai-agent.env'

# 3. From your Mac: build, upload, install, download the turn-detector model, start:
infra/agent/deploy.sh ubuntu@<host>
#    Ends with "active", "OK (worker healthy)" and a "registered worker" log line.
```

Check it end to end from your Mac with the local worker stopped (otherwise LiveKit may send the
job to your Mac): `pnpm voice:smoke --yes`. It uses the local database, so it tests the VM worker
only if the VM's `DATABASE_URL` points at the same database; on production, run a real interview
from the app instead (T12).

## Operations

- Logs: `journalctl -u interviewai-agent -f`. `start` logs at info level. Never run the worker
  with `--log-level debug` on real interviews: LiveKit's debug logs include transcripts.
- Health: `curl http://127.0.0.1:8081/` on the VM answers `OK`.
- Deploys drain: systemd sends SIGTERM, the worker stops taking new interviews and lets running
  ones finish (up to 30 minutes) before the new build starts.
- One line per session is logged as `session_closed` with counters (backchannels ignored, fillers
  played, barge-ins). No candidate text is logged by our code.
- Per-turn latency lives in the `voice_turn_metrics` table: offsets from the end of the
  candidate's speech to STT final, turn commit, first model token and first TTS audio.
- Capacity: each live interview holds one ElevenLabs STT stream and one TTS stream. The
  ElevenLabs plan's concurrency limit caps parallel interviews; a "concurrent_limit_exceeded"
  error in the logs means the plan is too small.
- Recording: the worker uploads nothing to LiveKit Cloud (`record: false`): no audio, transcripts
  or traces leave our systems that way.
