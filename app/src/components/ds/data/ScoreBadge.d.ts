import * as React from 'react';

export interface ScoreBadgeProps {
  /** The numeric score, e.g. 4.2. */
  score: number | string;
  /** Scale max. @default 5 */
  max?: number;
  style?: React.CSSProperties;
}

/** Score pill that auto-tones: ≥4 green, ≥3 amber, else red. */
export function ScoreBadge(props: ScoreBadgeProps): JSX.Element;
