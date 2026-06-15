import * as React from 'react';

export interface SegmentedTabsProps {
  /** Tab labels. */
  tabs: string[];
  /** Active tab (controlled). Defaults to first. */
  value?: string;
  onChange?: (tab: string) => void;
  style?: React.CSSProperties;
}

/** Inset glass segmented control — sign-in/create-account toggle, view switches. */
export function SegmentedTabs(props: SegmentedTabsProps): JSX.Element;
