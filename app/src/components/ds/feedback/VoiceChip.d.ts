import * as React from 'react';

export interface VoiceChipProps {
  /** "speaking" → equalizer + cyan; "mic" → pulsing dot + green. @default "speaking" */
  kind?: 'speaking' | 'mic';
  /** Override the label text. */
  label?: string;
  style?: React.CSSProperties;
}

/** Live voice-activity chip — "AI speaking" equalizer or "Mic on" pulse. */
export function VoiceChip(props: VoiceChipProps): JSX.Element;
