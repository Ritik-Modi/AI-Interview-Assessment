Input — text field; use for header search (glass pill) and form fields (auth email/password).

```jsx
<Input icon={<SearchIcon/>} placeholder="Search interviews..." />
<Input variant="field" label="Email" type="email" placeholder="you@example.com" />
```

`variant="glass"` is the translucent header search pill; `variant="field"` is a bordered field on a sunken well for forms. Pass `label` to render a label above, `icon` for a leading glyph. Focus brightens the border.
