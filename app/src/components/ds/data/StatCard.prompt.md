StatCard — labeled metric tile; use for the dashboard stat grid and history summary stats.

```jsx
<StatCard label="Total interviews" value="7" trend={{ delta: '+2', label: 'from last month' }} />
<StatCard label="Best score" value="4.5" trend="Coding · Backend" />
<StatCard label="Credits left" value="3" trend="Free plan" />
```

`trend` accepts a plain string (muted) or `{ delta, label }` to color the delta with `trendColor` (success green by default). Built on Card.
