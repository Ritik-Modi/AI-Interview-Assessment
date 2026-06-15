import * as React from 'react';

export interface BadgeProps {
  children?: React.ReactNode;
  /** Color tone. @default "neutral" */
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  style?: React.CSSProperties;
}

/** Pill label for status, score band and difficulty. */
export function Badge(props: BadgeProps): JSX.Element;
