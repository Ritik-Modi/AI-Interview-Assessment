import * as React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Leading icon node (e.g. search). */
  icon?: React.ReactNode;
  /** "glass" header pill, or "field" bordered form field. @default "glass" */
  variant?: 'glass' | 'field';
  /** Optional label rendered above the field. */
  label?: string | null;
  containerStyle?: React.CSSProperties;
}

/** Text field — translucent glass pill (search) or bordered form field. */
export function Input(props: InputProps): JSX.Element;
