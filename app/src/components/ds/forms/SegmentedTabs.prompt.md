SegmentedTabs — inset glass toggle; use for the auth sign-in / create-account switch and small 2–3 option view switches.

```jsx
const [tab, setTab] = React.useState('Sign in');
<SegmentedTabs tabs={['Sign in', 'Create account']} value={tab} onChange={setTab} />
```

Controlled via `value` + `onChange`. The active segment fills with raised glass and a top highlight. Best for 2–3 short labels.
