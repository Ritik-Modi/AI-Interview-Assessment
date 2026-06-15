import * as React from 'react';

export interface LogoProps {
  /** Tile size in px. @default 30 */
  size?: number;
  /** Show the "InterviewAI" wordmark. @default true */
  showWord?: boolean;
  style?: React.CSSProperties;
}

/**
 * The brand mark — ◆ diamond in a blue→violet gradient tile + wordmark.
 * @startingPoint section="Brand" subtitle="Diamond logo + wordmark" viewport="260x80"
 */
export function Logo(props: LogoProps): JSX.Element;
