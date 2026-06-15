ScoreBadge — numeric score pill; use anywhere a session score shows (tables, history rows, feedback).

```jsx
<ScoreBadge score={4.5} />   {/* green */}
<ScoreBadge score={3.0} />   {/* amber */}
<ScoreBadge score={2.4} />   {/* red */}
```

Picks tone automatically by band (≥4 success, ≥3 warning, else danger) and renders `score / max`. Use Badge directly when you need a non-score label.
