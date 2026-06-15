Button — the primary action control; use for any clickable command in app chrome or marketing CTAs.

```jsx
<Button variant="primary" size="md" onClick={start}>Start session</Button>
<Button variant="glass" icon={<MicIcon/>}>New interview</Button>
<Button variant="ghost" size="sm">View</Button>
<Button variant="danger" size="sm">End</Button>
```

Variants: `primary` (white-on-dark, the confident CTA), `glass` (translucent, the default), `ghost` (transparent, used for "View" / "View all" table actions), `danger` (tinted red, for End-call). Sizes: `sm` (32px) and `md` (36px). Pass `block` for full-width (auth, type cards), `icon` for a leading 16px glyph, `disabled` to dim to 50%.
