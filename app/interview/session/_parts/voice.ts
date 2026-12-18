'use client';
// Voice plumbing for the interview room, moved unchanged from page.tsx:
// timer, browser speech recognition, browser TTS and the streaming conversation call.
import { useState, useEffect, useCallback, useRef } from 'react';

/* ─── Timer Hook ─── */
export function useTimer(running: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [running]);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

/* ─── Speech Recognition Hook ─── */
export function useSpeechRecognition(onResult: (text: string) => void, enabled: boolean) {
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const [isListening, setIsListening] = useState(false);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const start = useCallback(() => {
    if (!enabled) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let finalTranscript = '';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript + ' ';
        } else {
          interim += result[0].transcript;
        }
      }
      // Show interim results for live feel — final text sent on stop
      if (interim) {
        onResultRef.current(finalTranscript + interim);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (finalTranscript.trim()) {
        onResultRef.current(finalTranscript.trim());
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error !== 'aborted') {
        console.error('Speech recognition error:', event.error);
      }
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
    finalTranscript = '';
  }, [enabled]);

  const stop = useCallback((): Promise<string> => {
    return new Promise((resolve) => {
      const recognition = recognitionRef.current;
      if (!recognition) {
        resolve('');
        return;
      }

      // Capture final transcript from the recognition's last results
      const handleEnd = () => {
        recognition.removeEventListener('end', handleEnd);
        // Small delay to ensure onresult fires
        setTimeout(() => resolve(''), 50);
      };
      recognition.addEventListener('end', handleEnd);

      try {
        recognition.stop();
      } catch {
        resolve('');
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
    };
  }, []);

  return { start, stop, isListening };
}

/* ─── TTS Hook ─── */
export function useTTS() {
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const speak = useCallback((text: string): Promise<void> => {
    return new Promise((resolve) => {
      if (!window.speechSynthesis) {
        resolve();
        return;
      }

      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      // Pick a natural-sounding English voice if available
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith('en') && v.name.toLowerCase().includes('samantha')) ||
        voices.find((v) => v.lang.startsWith('en') && v.localService) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferred) utterance.voice = preferred;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        setIsSpeaking(false);
        resolve();
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        resolve();
      };

      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    });
  }, []);

  const cancel = useCallback(() => {
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  return { speak, cancel, isSpeaking };
}

/* ─── Streaming fetch helper ─── */
export type ConversationReply = {
  text: string;
  /** Why the server ended the interview with this reply, if it did. */
  ended: string | null;
};

export async function fetchConversationStream(
  interviewId: string,
  action: 'start' | 'message',
  text?: string,
  onChunk?: (chunk: string) => void,
): Promise<ConversationReply> {
  const res = await fetch(`/api/interviews/${interviewId}/conversation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, text }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error || 'Failed to get AI response');
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let full = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    full += chunk;
    onChunk?.(chunk);
  }

  return { text: full, ended: res.headers.get('X-Round-Ended') };
}

/* ─── Idle check ─── */
export type IdleReply = {
  action: 'none' | 'nudge' | 'check_in' | 'end';
  text: string | null;
  ended: string | null;
  nextIdleInSec: number | null;
};

/** Tells the server the candidate has been silent; the server decides what to do. */
export async function postIdle(interviewId: string): Promise<IdleReply> {
  const res = await fetch(`/api/interviews/${interviewId}/conversation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'idle' }),
  });
  if (!res.ok) throw new Error('Idle check failed');
  return res.json();
}
