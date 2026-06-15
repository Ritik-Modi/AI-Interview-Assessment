import * as React from 'react';

export interface NavItemProps {
  children?: React.ReactNode;
  /** Leading icon node (Lucide). */
  icon?: React.ReactNode;
  /** Active/current route. @default false */
  active?: boolean;
  href?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  style?: React.CSSProperties;
}

/** Sidebar navigation row — muted icon + label, glass fill when active. */
export function NavItem(props: NavItemProps): JSX.Element;
