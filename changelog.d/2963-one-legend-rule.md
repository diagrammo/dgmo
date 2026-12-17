### Added

- One legend rule across charts (#2963): hover lights a tag value, a click pins it lit (a second click lets go), and where a chart has something to put away its eye hides the value. A pin comes from `LegendConfig.pin` (`hintNoun`, `hint`); the legend draws the hint under it (`High · 2 tasks. Click to keep them lit.`), sets `data-legend-pinned` on the entry and fires the bubbling `dgmo-legend-pin` event, exported as `LEGEND_PIN_EVENT` from `@diagrammo/dgmo/advanced`. Pinning is on in sequence, event-line, calendar (every layout, not only `layout month`), gantt, timeline, journey-map, ownership, org, c4, sitemap, infra, er, boxes-and-lines, family, body, map, treemap (and icicle, sunburst), pert, cycle, swot, comparison, bracket and block. `legendPinCss` (advanced) makes the baked hover rules fire for the pinned entry too, for a host that draws live. Kanban pins in the app's own legend. Left out: state (no legend hover in the app), whiteboard (a swatch click places a colour) and mindmap (a click on a value opens its name field).
- Alt-click on an eye, or Alt+Enter on it, hides every other value of that group (sequence and event-line); again shows them.
- Event-line: `getEventLineHidden`, `setEventLineHidden` and `EVENT_LINE_HIDDEN_EVENT` hold the hidden set in the share link's `htv` shape, and an export draws the `htv` it is given.

### Changed

- Event-line: a plain click on a legend value no longer mutes it. It pins the value; the eye on the value folds its cards to dots. A hidden value draws a hollow swatch, a muted label and a closed eye, with no strike-through (that is the author's `struck`). `Show all · N hidden` appears while any value is hidden.
- Sequence: the hint line reads `PII · 3 messages. Click to keep them lit, click the eye to put them away.`
- In the charts that pin, a click on a legend value no longer toggles its group; the pill does.
