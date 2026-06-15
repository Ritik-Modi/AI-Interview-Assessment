Pill — rounded tag / filter chip; use for skill tags ("hash-maps") and the history filter row.

```jsx
<Pill>hash-maps</Pill>
<Pill interactive active>All</Pill>
<Pill interactive onClick={...}>Coding</Pill>
```

Static by default (skill tags). Pass `interactive` for filter chips and `active` to mark the selected filter (fills with the cyan accent).
