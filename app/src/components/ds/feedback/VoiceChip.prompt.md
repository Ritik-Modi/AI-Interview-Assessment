VoiceChip — live voice-activity indicator; use in the live-room topbar.

```jsx
<VoiceChip kind="speaking" />   {/* "AI speaking" + cyan equalizer */}
<VoiceChip kind="mic" />        {/* "Mic on" + green pulsing dot */}
```

`speaking` shows an animated equalizer in the cyan info tone; `mic` shows a pulsing dot in success green. Pass `label` to override the text. Respects prefers-reduced-motion.
