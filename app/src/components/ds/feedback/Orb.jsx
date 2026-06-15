'use client';

import React from 'react';

/**
 * InterviewAI Orb — the AI's voice presence.
 * A blue→cyan gradient core with expanding concentric rings that pulse
 * while the interviewer is speaking. The ◆ diamond sits in the core.
 * Injects its keyframes once; respects prefers-reduced-motion.
 */
function useOrbKeyframes() {
  React.useEffect(() => {
    if (document.getElementById('iai-orb-kf')) return;
    const el = document.createElement('style');
    el.id = 'iai-orb-kf';
    el.textContent =
      '@keyframes iai-orb-pulse{0%{width:84px;height:84px;opacity:.7}100%{width:152px;height:152px;opacity:0}}' +
      '@media (prefers-reduced-motion: reduce){.iai-orb-ring{animation:none!important;opacity:.25!important}}';
    document.head.appendChild(el);
  }, []);
}

export function Orb({ size = 120, active = true, glyph = '◆', style }) {
  useOrbKeyframes();
  const core = Math.round(size * 0.7);
  const ringBase = {
    position: 'absolute',
    borderRadius: '50%',
    border: '2px solid var(--info-stroke)',
    opacity: 0.6,
    width: core,
    height: core,
  };
  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }}>
      {active && [0, 0.8, 1.6].map((d, i) => (
        <span key={i} className="iai-orb-ring" style={{ ...ringBase, animation: `iai-orb-pulse 2.4s var(--ease-out) ${d}s infinite` }} />
      ))}
      <span
        style={{
          width: core,
          height: core,
          borderRadius: '50%',
          background: 'var(--orb-gradient)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontSize: Math.round(size * 0.25),
          zIndex: 2,
          boxShadow: '0 8px 30px rgba(47,111,222,.45), inset 0 1px 0 rgba(255,255,255,.35)',
        }}
      >
        {glyph}
      </span>
    </div>
  );
}
