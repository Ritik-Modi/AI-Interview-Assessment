IconButton — icon-only control; use for live-room controls (mic, captions, end) and compact toolbar actions.

```jsx
<IconButton shape="circle" active title="Mic"><MicIcon/></IconButton>
<IconButton shape="circle" variant="danger" title="End"><StopIcon/></IconButton>
<IconButton variant="ghost"><SearchIcon/></IconButton>
```

`shape` circle is used for the round room controls; `active` fills with the cyan voice accent (mic on / captions on). `variant="danger"` is the end-call control.
