import * as React from 'react';

export interface OrbProps {
  /** Overall diameter in px. @default 120 */
  size?: number;
  /** Pulse the rings (interviewer speaking). @default true */
  active?: boolean;
  /** Glyph in the core. @default "◆" */
  glyph?: string;
  style?: React.CSSProperties;
}

/**
 * The AI's voice presence — blue→cyan gradient core with pulsing rings.
 * @startingPoint section="Brand" subtitle="AI voice orb" viewport="240x240"
 */
export function Orb(props: OrbProps): JSX.Element;
