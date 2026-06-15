import * as React from 'react';

export interface PillProps {
  children?: React.ReactNode;
  /** Selected state — fills with the cyan accent. @default false */
  active?: boolean;
  /** Enable hover feedback (filter chips). @default false */
  interactive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLSpanElement>) => void;
  style?: React.CSSProperties;
}

/** Tag / filter chip — skill tags in feedback, filter row in history. */
export function Pill(props: PillProps): JSX.Element;
