Badge — small pill label; use for scores (`4.2 / 5`), difficulty (`Easy`), status and counts.

```jsx
<Badge tone="success">4.5 / 5</Badge>
<Badge tone="warning">3.0 / 5</Badge>
<Badge tone="info">Live</Badge>
<Badge tone="neutral">Easy</Badge>
```

Tones map to the semantic palette: `success` green (high score / passing), `warning` amber (mid score), `danger` red, `info` cyan (live/voice), `neutral` muted outline. For numeric score bands prefer ScoreBadge, which picks the tone for you.
