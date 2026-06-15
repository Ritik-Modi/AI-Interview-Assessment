import React from 'react';
import { Card } from '../core/Card.jsx';

/**
 * InterviewAI StatCard — a labeled metric tile (the dashboard grid4 cells).
 * Big number, small muted label, optional trend line with a colored delta.
 */
export function StatCard({ label, value, trend = null, trendColor = 'var(--success)', style }) {
  return (
    <Card padding={0} style={style}>
      <div style={{ padding: '16px 18px' }}>
        <div style={{ fontSize: 13, fontWeight: 'var(--fw-medium)', color: 'var(--muted-foreground)' }}>{label}</div>
        <div style={{ fontSize: 'var(--fs-display)', fontWeight: 'var(--fw-bold)', letterSpacing: 'var(--tracking-tight)', marginTop: 6 }}>{value}</div>
        {trend != null && (
          <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 4 }}>
            {typeof trend === 'object' && trend.delta != null ? (
              <><span style={{ color: trendColor, fontWeight: 'var(--fw-medium)' }}>{trend.delta}</span> {trend.label}</>
            ) : trend}
          </div>
        )}
      </div>
    </Card>
  );
}
