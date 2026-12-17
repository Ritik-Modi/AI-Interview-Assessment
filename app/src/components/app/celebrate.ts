'use client';
// Confetti in Paper Lab colours. Only for real wins: all tests pass, interview finished.
import confetti from 'canvas-confetti';

const COLORS = ['#FFD84D', '#FF7AC6', '#5B7CFF', '#B8F25A', '#9B6BFF', '#FF8A3D'];

export function celebrate() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const base = {
    colors: COLORS,
    ticks: 220,
    gravity: 1.1,
    scalar: 0.9,
    disableForReducedMotion: true,
  };
  confetti({ ...base, particleCount: 70, spread: 70, angle: 60, origin: { x: 0, y: 0.75 } });
  confetti({ ...base, particleCount: 70, spread: 70, angle: 120, origin: { x: 1, y: 0.75 } });
}
