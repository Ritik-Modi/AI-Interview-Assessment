Card — the dark-glass surface that holds nearly everything; use for stat tiles, type cards, tables, panels, auth forms.

```jsx
<Card padding={18}>
  <div className="card-title">Total interviews</div>
  <div className="stat-num">7</div>
</Card>
<Card interactive padding={20}>…clickable type card…</Card>
```

Set `padding` to control inner spacing (0 for tables that draw their own padding). `interactive` lightens the fill on hover for clickable cards. Renders a sheen + top highlight automatically and lifts content above it. Compose StatCard / VoiceChip / Button inside.
