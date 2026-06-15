import * as React from 'react';

export interface IconButtonProps {
  /** Icon node (Lucide svg / glyph). */
  children?: React.ReactNode;
  /** @default "glass" */
  variant?: 'glass' | 'ghost' | 'danger';
  /** @default "square" */
  shape?: 'square' | 'circle';
  /** px. @default 36 */
  size?: number;
  /** Toggled-on state — fills with the cyan voice/info accent. */
  active?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  style?: React.CSSProperties;
}

/** Icon-only control for room controls (mic / captions / end) and toolbars. */
export function IconButton(props: IconButtonProps): JSX.Element;
