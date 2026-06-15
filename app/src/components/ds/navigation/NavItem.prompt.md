NavItem — a sidebar navigation row; use inside the app sidebar under a section label.

```jsx
<NavItem icon={<DashIcon/>} active>Dashboard</NavItem>
<NavItem icon={<MicIcon/>}>Interviews</NavItem>
<NavItem icon={<HistoryIcon/>}>History</NavItem>
```

Icon is muted until the row is `active`, when the row fills with glass and gains a soft stroke (and the icon brightens). Hover fills with a fainter glass.
