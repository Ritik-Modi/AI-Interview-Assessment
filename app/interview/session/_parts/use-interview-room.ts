'use client';
// The LiveKit side of a voice interview (T12). Joins the interview's room
// with a token from /api/voice/token, publishes the mic (browser echo
// cancellation on), plays the interviewer's audio, and turns the worker's
// transcription streams and participant attributes into React state.
//
// Reconnects: LiveKit resumes a short network drop on its own. If the
// connection is lost for good (or the worker leaves and the room is
// deleted), this fetches a fresh token and joins again; the new worker
// replays the last interviewer line, so the interview carries on from the
// last saved turn.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionQuality,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import {
  ATTR_AGENT_STATE,
  ATTR_FINAL,
  ATTR_SEGMENT_ID,
  finishCaption,
  TOPIC_CHAT,
  TOPIC_TRANSCRIPTION,
  upsertCaption,
  type CaptionLine,
} from '@/lib/voice/captions';
import { HeardGapMeter, rmsOfBytes } from '@/lib/voice/heard-gap';
import { ATTR_ENDED, ATTR_PHASE, RPC_REPEAT, type RepeatResult } from '@/lib/voice/room';

export type RoomStatus =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'ended'
  /** Voice is off on the server (no LiveKit keys): use the text flow. */
  | 'unavailable'
  | 'error';

export type RoomError = 'not_found' | 'unauthorized' | 'connect_failed';
export type MicIssue = 'blocked' | 'missing' | 'error' | null;
export type AgentState = 'initializing' | 'listening' | 'thinking' | 'speaking' | null;
export type Quality = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';

/** Live levels (0..1) for the orb, written about 50 times a second. Read, don't render from. */
export type Levels = { mic: number; agent: number };

const MAX_REJOINS = 6;
const AGENT_SLOW_MS = 15_000;

type Options = {
  /** One heard voice-to-voice gap (ms), for the M1 latency check. */
  onHeardGap?(ms: number, quality: Quality): void;
};

export function useInterviewRoom(interviewId: string | null, opts: Options = {}) {
  const [status, setStatus] = useState<RoomStatus>('connecting');
  const [error, setError] = useState<RoomError | null>(null);
  const [micIssue, setMicIssue] = useState<MicIssue>(null);
  const [micEnabled, setMicEnabledState] = useState(true);
  const [agentPresent, setAgentPresent] = useState(false);
  /** joinCount at which the interviewer was late to join. */
  const [slowAt, setSlowAt] = useState(-1);
  const [agentState, setAgentState] = useState<AgentState>(null);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);
  const [endedReason, setEndedReason] = useState<string | null>(null);
  const [quality, setQuality] = useState<Quality>('unknown');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [lines, setLines] = useState<CaptionLine[]>([]);
  /** Bumped on every (re)join, so the page reloads the saved transcript. */
  const [joinCount, setJoinCount] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const leavingRef = useRef(false);
  const endedRef = useRef(false);
  const rejoinsRef = useRef(0);
  const qualityRef = useRef<Quality>('unknown');
  const levelsRef = useRef<Levels>({ mic: 0, agent: 0 });
  const micEnabledRef = useRef(true);
  /** The worker's agent state, for the heard-gap meter's reply boundaries. */
  const agentStateRef = useRef<AgentState>(null);
  const onGapRef = useRef(opts.onHeardGap);
  useEffect(() => {
    onGapRef.current = opts.onHeardGap;
  });

  // ─── level meters (orb + heard latency) ───
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micNodeRef = useRef<{ track: MediaStreamTrack; an: AnalyserNode } | null>(null);
  const agentNodeRef = useRef<{ track: MediaStreamTrack; an: AnalyserNode } | null>(null);

  const meterFor = useCallback((track: MediaStreamTrack | undefined) => {
    if (!track || typeof AudioContext === 'undefined') return null;
    audioCtxRef.current ??= new AudioContext();
    const ctx = audioCtxRef.current;
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    an.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(new MediaStream([track])).connect(an);
    return { track, an };
  }, []);

  useEffect(() => {
    const meter = new HeardGapMeter();
    const buf = new Uint8Array(512);
    const read = (n: { an: AnalyserNode } | null) => {
      if (!n) return 0;
      n.an.getByteTimeDomainData(buf);
      return rmsOfBytes(buf);
    };
    const id = window.setInterval(() => {
      const mic = micEnabledRef.current ? read(micNodeRef.current) : 0;
      const agent = read(agentNodeRef.current);
      const l = levelsRef.current;
      l.mic += (Math.min(1, mic * 5) - l.mic) * 0.5;
      l.agent += (Math.min(1, agent * 5) - l.agent) * 0.5;
      const gap = meter.sample(performance.now(), mic, agent, agentStateRef.current);
      if (gap !== null) onGapRef.current?.(Math.round(gap), qualityRef.current);
    }, 20);
    return () => window.clearInterval(id);
  }, []);

  // ─── join ───
  const joinRef = useRef<(signal: { aborted: boolean }) => Promise<void>>(async () => {});

  /** Joins again after a backoff; gives up after MAX_REJOINS tries in a row. */
  const scheduleRejoin = useCallback((signal: { aborted: boolean }) => {
    if (rejoinsRef.current >= MAX_REJOINS) {
      setError('connect_failed');
      setStatus('error');
      return;
    }
    const delay = Math.min(8000, 1000 * 2 ** rejoinsRef.current);
    rejoinsRef.current += 1;
    console.info('[voice] rejoining in', delay, 'ms');
    setStatus('reconnecting');
    window.setTimeout(() => {
      if (!signal.aborted && !leavingRef.current && !endedRef.current) void joinRef.current(signal);
    }, delay);
  }, []);

  const agentOf = (room: Room): RemoteParticipant | null =>
    [...room.remoteParticipants.values()][0] ?? null;

  const readAgent = useCallback((p: Participant) => {
    const a = p.attributes;
    const state = a[ATTR_AGENT_STATE] as AgentState | undefined;
    if (state) {
      agentStateRef.current = state;
      setAgentState(state);
    }
    if (a[ATTR_PHASE]) setPhase(a[ATTR_PHASE]);
    if (a[ATTR_ENDED] && !endedRef.current) {
      endedRef.current = true;
      setEndedReason(a[ATTR_ENDED]);
      setStatus('ended');
    }
  }, []);

  const join = useCallback(
    async (signal: { aborted: boolean }): Promise<void> => {
      if (!interviewId) return;
      let res: Response;
      try {
        res = await fetch('/api/voice/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ interviewId }),
        });
      } catch {
        if (!signal.aborted) scheduleRejoin(signal);
        return;
      }
      if (signal.aborted) return;
      if (res.status === 503) return setStatus('unavailable');
      if (res.status === 409) {
        endedRef.current = true;
        setEndedReason((r) => r ?? 'not_in_progress');
        return setStatus('ended');
      }
      if (res.status === 404 || res.status === 401) {
        setError(res.status === 404 ? 'not_found' : 'unauthorized');
        return setStatus('error');
      }
      if (!res.ok) return scheduleRejoin(signal);
      const { serverUrl, token } = (await res.json()) as { serverUrl: string; token: string };
      if (signal.aborted) return;

      const room = new Room({
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        adaptiveStream: false,
        dynacast: false,
      });
      roomRef.current = room;

      room.registerTextStreamHandler(TOPIC_TRANSCRIPTION, (reader, { identity }) => {
        const attrs = reader.info.attributes ?? {};
        const id = attrs[ATTR_SEGMENT_ID] ?? reader.info.id;
        const speaker = identity === room.localParticipant.identity ? 'you' : 'ai';
        void (async () => {
          let text = '';
          for await (const chunk of reader) {
            text += chunk;
            setLines((ls) =>
              upsertCaption(ls, { id, speaker, text, final: attrs[ATTR_FINAL] === 'true' }),
            );
          }
          if (speaker === 'ai') setLines((ls) => finishCaption(ls, id));
        })().catch(() => {});
      });

      room
        .on(RoomEvent.ParticipantConnected, (p) => {
          setAgentPresent(true);
          readAgent(p);
        })
        .on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
          if (!p.isLocal) readAgent(p);
        })
        .on(RoomEvent.ParticipantDisconnected, () => {
          setAgentPresent(!!agentOf(room));
          agentStateRef.current = null;
          setAgentState(null);
        })
        .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          const el = track.attach();
          el.dataset.interviewer = 'true';
          document.body.appendChild(el);
          agentNodeRef.current = meterFor(track.mediaStreamTrack);
        })
        .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach().forEach((el) => el.remove());
          if (agentNodeRef.current?.track === track.mediaStreamTrack) agentNodeRef.current = null;
        })
        .on(RoomEvent.LocalTrackPublished, (pub) => {
          if (pub.source === Track.Source.Microphone) {
            micNodeRef.current = meterFor(pub.track?.mediaStreamTrack);
          }
        })
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setUserSpeaking(speakers.some((s) => s.isLocal));
        })
        .on(RoomEvent.ConnectionQualityChanged, (q: ConnectionQuality, p) => {
          if (!p.isLocal) return;
          qualityRef.current = q as Quality;
          setQuality(q as Quality);
        })
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnecting, () => setStatus('reconnecting'))
        .on(RoomEvent.Reconnected, () => setStatus('live'))
        .on(RoomEvent.Disconnected, (reason) => {
          console.info('[voice] disconnected', reason);
          if (roomRef.current === room) roomRef.current = null;
          agentNodeRef.current = null;
          micNodeRef.current = null;
          setAgentPresent(false);
          agentStateRef.current = null;
          setAgentState(null);
          if (leavingRef.current || endedRef.current || signal.aborted) return;
          // We hung up ourselves (leave, unmount, page close).
          if (reason === DisconnectReason.CLIENT_INITIATED) return;
          // Network gone, or the worker left and the room was deleted: join a fresh room.
          scheduleRejoin(signal);
        });

      try {
        await room.connect(serverUrl, token);
      } catch {
        if (roomRef.current === room) roomRef.current = null;
        if (!signal.aborted) scheduleRejoin(signal);
        return;
      }
      if (signal.aborted) {
        void room.disconnect();
        return;
      }
      rejoinsRef.current = 0;
      setStatus('live');
      setJoinCount((n) => n + 1);
      setLines([]);
      setAudioBlocked(!room.canPlaybackAudio);
      const agent = agentOf(room);
      if (agent) {
        setAgentPresent(true);
        readAgent(agent);
      }

      try {
        await room.localParticipant.setMicrophoneEnabled(micEnabledRef.current);
        setMicIssue(null);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        setMicIssue(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'blocked'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'missing'
              : 'error',
        );
      }
    },
    [interviewId, meterFor, readAgent, scheduleRejoin],
  );

  useEffect(() => {
    joinRef.current = join;
  });
  const signalRef = useRef<{ aborted: boolean }>({ aborted: false });
  useEffect(() => {
    if (!interviewId) return;
    // A fresh signal per mount: React's dev double-mount aborts the first
    // join before it reaches LiveKit.
    const signal = { aborted: false };
    signalRef.current = signal;
    leavingRef.current = false;
    void joinRef.current(signal);
    return () => {
      signal.aborted = true;
      const room = roomRef.current;
      roomRef.current = null;
      void room?.disconnect();
      document.querySelectorAll('audio[data-interviewer]').forEach((el) => el.remove());
    };
  }, [interviewId]);

  useEffect(() => {
    if (status !== 'live' || agentPresent) return;
    const id = window.setTimeout(() => setSlowAt(joinCount), AGENT_SLOW_MS);
    return () => window.clearTimeout(id);
  }, [status, agentPresent, joinCount]);
  const agentSlow = slowAt === joinCount && status === 'live' && !agentPresent;

  useEffect(
    () => () => {
      void audioCtxRef.current?.close().catch(() => {});
    },
    [],
  );

  // ─── actions ───
  const setMicEnabled = useCallback(async (on: boolean) => {
    micEnabledRef.current = on;
    setMicEnabledState(on);
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(on);
      if (on) setMicIssue(null);
    } catch {
      setMicIssue('error');
    }
  }, []);

  const sendText = useCallback(async (text: string): Promise<boolean> => {
    const room = roomRef.current;
    const clean = text.trim();
    if (!room || !clean) return false;
    try {
      await room.localParticipant.sendText(clean, { topic: TOPIC_CHAT });
    } catch {
      return false;
    }
    setLines((ls) => [
      ...ls,
      { id: `typed-${Date.now()}`, speaker: 'you', text: clean, final: true, typed: true },
    ]);
    return true;
  }, []);

  const repeat = useCallback(async (): Promise<RepeatResult | 'error'> => {
    const room = roomRef.current;
    const agent = room && agentOf(room);
    if (!room || !agent) return 'error';
    try {
      return (await room.localParticipant.performRpc({
        destinationIdentity: agent.identity,
        method: RPC_REPEAT,
        payload: '',
      })) as RepeatResult;
    } catch {
      return 'error';
    }
  }, []);

  /** Starts audio after a tap, when the browser blocked autoplay. */
  const startAudio = useCallback(async () => {
    await audioCtxRef.current?.resume().catch(() => {});
    await roomRef.current?.startAudio().catch(() => {});
    setAudioBlocked(!(roomRef.current?.canPlaybackAudio ?? true));
  }, []);

  const leave = useCallback(async () => {
    leavingRef.current = true;
    signalRef.current.aborted = true;
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect();
  }, []);

  const retry = useCallback(() => {
    rejoinsRef.current = 0;
    setError(null);
    setStatus('connecting');
    const signal = { aborted: false };
    signalRef.current = signal;
    void joinRef.current(signal);
  }, []);

  return {
    status,
    error,
    micIssue,
    micEnabled,
    agentPresent,
    agentSlow,
    agentState,
    userSpeaking,
    phase,
    endedReason,
    quality,
    audioBlocked,
    lines,
    joinCount,
    levelsRef,
    setMicEnabled,
    sendText,
    repeat,
    startAudio,
    leave,
    retry,
  };
}
