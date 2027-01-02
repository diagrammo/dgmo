### Security

- A timeline event whose `duration:` carries it past the last date a calendar
  holds (`duration: 99999999999y`) no longer makes `render()` run forever. The
  duration is dropped with a warning naming it, and the event keeps its start
  date. The time axis also returns no ticks for a non-finite or reversed
  domain instead of looping (diagrammo/diagrammo#3667).
