### Added

- `now` is a value in every date or time slot of gantt, timeline, event-line,
  pert, countdown and calendar. It means today at day grain and this minute
  where a time is allowed, and it resolves each time the chart is drawn, so
  open ranges such as `2020 -> now` work (diagrammo/diagrammo#2816).
- `now-marker <value> [caption] [color]` marks a moment on gantt, timeline,
  event-line and calendar. The value is required (`now`, a date, a time or
  both); the tab reads the resolved value (`Dec 8`, `14:30`), red by default.
  Outside the chart's span the mark stands past the edge with a break and the
  distance (`9 days`).

### Changed

- Pert: `end-date now` is legal, and `start-date now` is no longer frozen into
  share links; a link carries `now` as written.
- Calendar draws no automatic today ring. Write `now-marker now`; the ring then
  draws in exports too.

### Removed

- Gantt `today-marker` and `no-today-marker`, and event-line's `now` directive
  line. Write `now-marker now` (or `now-marker <date>`).
- `normalizePertSourceForShare` and the pert share-normalize module.
