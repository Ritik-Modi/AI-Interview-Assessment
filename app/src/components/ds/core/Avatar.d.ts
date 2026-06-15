import * as React from 'react';

export interface AvatarProps {
  /** Initials shown when no image. */
  initials?: string;
  /** Optional image url. */
  src?: string | null;
  /** Diameter in px. @default 32 */
  size?: number;
  style?: React.CSSProperties;
}

/** Circular user chip — initials on translucent glass, or an image. */
export function Avatar(props: AvatarProps): JSX.Element;
