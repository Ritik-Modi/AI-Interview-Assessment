import * as React from 'react';

export interface StatCardProps {
  /** Muted label above the number. */
  label: string;
  /** The metric value (e.g. "7", "3.9", "<1s"). */
  value: React.ReactNode;
  /**
   * Trend line. Either a plain string ("Free plan", "Coding · Backend"),
   * or { delta, label } to render a colored delta + muted suffix.
   */
  trend?: string | { delta: string; label?: string } | null;
  /** Color of the delta. @default success green */
  trendColor?: string;
  style?: React.CSSProperties;
}

/**
 * Labeled metric tile — the dashboard stat cells.
 * @startingPoint section="Data" subtitle="Dashboard metric tile" viewport="340x130"
 */
export function StatCard(props: StatCardProps): JSX.Element;
