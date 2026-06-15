Orb — the AI's voice presence; use as the centerpiece of the technical-screen room and anywhere the AI is "speaking".

```jsx
<Orb size={120} active />          {/* pulsing while AI speaks */}
<Orb size={84} active={false} />   {/* idle / listening */}
```

A blue→cyan gradient core holding the ◆ diamond, ringed by expanding concentric pulses. `active={false}` stops the pulse (listening/idle). Respects prefers-reduced-motion.
