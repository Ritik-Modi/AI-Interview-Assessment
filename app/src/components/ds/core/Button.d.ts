import * as React from 'react';

export interface ButtonProps {
  children?: React.ReactNode;
  /** Visual style. @default "glass" */
  variant?: 'primary' | 'glass' | 'ghost' | 'danger';
  /** @default "md" */
  size?: 'sm' | 'md';
  /** Leading icon node (e.g. a Lucide <svg> or <i data-lucide>). */
  icon?: React.ReactNode;
  /** Full-width button. @default false */
  block?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  style?: React.CSSProperties;
}

/**
 * Primary action control in the shadcn dark + glass language.
 * @startingPoint section="Core" subtitle="Primary, glass, ghost & danger buttons" viewport="700x140"
 */
export function Button(props: ButtonProps): JSX.Element;
