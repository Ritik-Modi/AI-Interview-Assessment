// Live captions for the voice session page (T12). The worker publishes
// LiveKit transcription text streams (topic lk.transcription) for both
// sides: the interviewer's words synced to its audio, the candidate's from
// STT. Every stream carries one segment (attribute lk.segment_id); a later
// stream for the same segment replaces its text, and the candidate's last
// stream for a segment has lk.transcription_final = "true". Pure, so it is
// unit tested; the page keeps the lines in React state.

export const TOPIC_TRANSCRIPTION = 'lk.transcription';
export const TOPIC_CHAT = 'lk.chat';
export const ATTR_SEGMENT_ID = 'lk.segment_id';
export const ATTR_FINAL = 'lk.transcription_final';
/** Set by the agents framework on the worker: initializing | listening | thinking | speaking. */
export const ATTR_AGENT_STATE = 'lk.agent.state';

export type Speaker = 'ai' | 'you';

export type CaptionLine = {
  id: string;
  speaker: Speaker;
  text: string;
  /** The segment is complete (the interviewer finished it, or STT sent its final). */
  final: boolean;
  /** Sent with "Type instead", not spoken. */
  typed?: boolean;
};

/** Adds a segment, or replaces the text of one already shown. Empty text is dropped. */
export function upsertCaption(lines: CaptionLine[], next: CaptionLine): CaptionLine[] {
  const i = lines.findIndex((l) => l.id === next.id);
  const text = next.text.replace(/\s+/g, ' ').trim();
  if (i === -1) return text ? [...lines, { ...next, text }] : lines;
  if (!text) return lines.filter((_, j) => j !== i);
  const copy = lines.slice();
  copy[i] = { ...copy[i], text, final: next.final || copy[i].final };
  return copy;
}

/** Marks a segment complete (its stream closed), keeping the text. */
export function finishCaption(lines: CaptionLine[], id: string): CaptionLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i === -1 || lines[i].final) return lines;
  const copy = lines.slice();
  copy[i] = { ...copy[i], final: true };
  return copy;
}

/** The newest line from one speaker, for the big caption under the orb. */
export function latestLine(lines: CaptionLine[], speaker: Speaker): CaptionLine | null {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].speaker === speaker) return lines[i];
  return null;
}
