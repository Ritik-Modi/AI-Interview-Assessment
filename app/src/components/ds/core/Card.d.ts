import * as React from 'react';

export interface CardProps {
  children?: React.ReactNode;
  /** Inner padding in px. @default 18 */
  padding?: number;
  /** Lighten the fill on hover (use for clickable cards). @default false */
  interactive?: boolean;
  /** Element/tag to render. @default "div" */
  as?: keyof JSX.IntrinsicElements;
  style?: React.CSSProperties;
}

/**
 * The signature dark-glass surface: translucent fill, soft hairline,
 * blur+saturate, diagonal sheen and top highlight, deep ambient shadow.
 * @startingPoint section="Core" subtitle="Dark-glass surface with sheen" viewport="700x180"
 */
export function Card(props: CardProps): JSX.Element;
