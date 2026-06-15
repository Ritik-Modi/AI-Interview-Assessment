import React from 'react';
import { Badge } from '../core/Badge.jsx';

/**
 * InterviewAI ScoreBadge — a score pill that auto-picks its tone.
 * >= 4.0 success (green), >= 3.0 warning (amber), else danger.
 */
export function ScoreBadge({ score, max = 5, style, ...rest }) {
  const n = typeof score === 'number' ? score : parseFloat(score);
  const tone = n >= 4 ? 'success' : n >= 3 ? 'warning' : 'danger';
  return (
    <Badge tone={tone} style={style} {...rest}>
      {score} / {max}
    </Badge>
  );
}
