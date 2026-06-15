'use client';

import React from 'react';

/**
 * InterviewAI VoiceChip — live voice-activity indicator.
 * "AI speaking" with an animated equalizer, or "Mic on" with a pulsing dot.
 * Injects its keyframes once; respects prefers-reduced-motion.
 */
function useVoiceKeyframes() {
  React.useEffect(() => {
    if (document.getElementById('iai-voice-kf')) return;
    const el = document.createElement('style');
    el.id = 'iai-voice-kf';
    el.textContent =
      '@keyframes iai-eq{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}' +
      '@keyframes iai-dot{0%,100%{opacity:1}50%{opacity:.3}}' +
      '@media (prefers-reduced-motion: reduce){.iai-eq-bar,.iai-mic-dot{animation:none!important}}';
    document.head.appendChild(el);
  }, []);
}

export function VoiceChip({ kind = 'speaking', label, style }) {
  useVoiceKeyframes();
  const isSpeaking = kind === 'speaking';
  const text = label ?? (isSpeaking ? 'AI speaking' : 'Mic on');
  const color = isSpeaking ? 'var(--info)' : 'var(--success)';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        height: 28,
        padding: '0 11px',
        borderRadius: 'var(--radius-full)',
        background: isSpeaking ? 'var(--info-bg)' : 'var(--glass-2)',
        border: `1px solid ${isSpeaking ? 'var(--info-stroke)' : 'var(--stroke-soft)'}`,
        color,
        fontSize: 12.5,
        fontWeight: 'var(--fw-medium)',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {isSpeaking ? (
        <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2, height: 12 }}>
          {[0, 0.15, 0.3, 0.45].map((d, i) => (
            <span
              key={i}
              className="iai-eq-bar"
              style={{
                width: 2.5,
                height: 12,
                borderRadius: 2,
                background: 'currentColor',
                transformOrigin: 'bottom',
                animation: `iai-eq .9s ease-in-out ${d}s infinite`,
              }}
            />
          ))}
        </span>
      ) : (
        <span
          className="iai-mic-dot"
          style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor', animation: 'iai-dot 1.4s ease-in-out infinite' }}
        />
      )}
      {text}
    </span>
  );
}
