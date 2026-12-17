# Changelog

All notable changes to `@diagrammo/dgmo` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Unreleased changes are not written here. Each change adds one file to
`changelog.d/` (see its README), and the release folds them in under the new
version.

## [0.106.0] - 2026-12-17

### Added

- Comparison: hovering a column header dims the other columns.

- Comparison: `no-auto-color`, a bare line, draws every mark in the text colour: no preset or `colored` ramp. Colours written on values, and status colour words, still draw (diagrammo/diagrammo#2874).
- Comparison: `W_COMPARISON_NOT_A_STATUS` warns on a `status` cell that is no palette colour and points at `tag … marks dots` (diagrammo/diagrammo#2872).

- Comparison: a criteria group folds. `[People] purple collapsed` (or `collapsed: true`) draws the group as its band alone, with the collapse bar and the number of criteria it hides; under `direction-tb` it keeps one empty column under its band. The band is the fold toggle (`data-group-toggle`, the group's name), `foldAtLine` writes the marker back to the header line, a share link's `viewState.cs` folds a group by its header line, and `renderComparison` takes a `collapsedGroups` set for a host's runtime state (diagrammo/diagrammo#2875).

- Comparison: hovering a scale legend entry dims every cell that does not show its value; hovering a glyph dims the other legend entries.

- Comparison: hovering a row dims the scale legend entries that row never shows.

- Sequence: the top label of an `if` / `loop` / `parallel` block that holds a message is now a fold toggle (`data-block-toggle`), and so is a folded block's band label. At rest it draws as before. While the label is hovered, focused or armed by a first tap (`data-hover-armed`), a chevron shows before it, the frame turns solid in the accent colour and the label underlines. `data-hover-item` carries the tooltip text, for example "Fold this block — 2 branches, 5 messages". The chevron and outline carry `data-export-ignore`, and `interactiveFolds: false` removes them. A block with no message gets no toggle. Block labels are drawn after the section bands, so a host's Tab order reaches them after the sections (#2959).
- Share links: a new view-state key `cb` holds the folded sequence blocks by line. When present it is the whole set, so a link can carry a block the reader opened that the source folds (#2959).

- Sequence: a trailing `collapsed` on an `if`, `loop` or `parallel` line folds the whole block (diagrammo/diagrammo#2959). It draws as one band where the frame would be: the block's line with what it hides (`if score below 0.8 (2 branches, 5 messages)`), one mark per lifeline (filled = sent, ring = only received, tick = took no part) and the collapse bar. Nested blocks, sections inside and notes inside are hidden with it; a bar that runs into the fold stops at the band; autonumber keeps every number. A label that really ends in the word capitalizes it or quotes the label. `SequenceRenderOptions.collapsedBlocks` sets the folds at runtime, keyed by block line.

- Sequence: one branch of an `if` folds on its own. A trailing `collapsed` on an `else` or `else if` line (`else collapsed`, `else if stock out collapsed`) folds only that branch: the frame stays and the branch becomes a strip inside it, labelled `else (2 messages)`, with the per-lifeline marks and the collapse bar of a folded block. An open branch's label is a fold toggle with the same hover control as the block's (`data-block-toggle`, `data-fold-key`). `foldAtLine` writes and removes the flag on those lines (#2960).
- Sequence: the `if` arm, which has no label line, folds with the negative of its block's line in `collapsedBlocks` and `cb`; the block's top toggle names it in `data-if-arm-key`, for Alt-click. When every branch that holds a message is folded, the block draws as the one whole-block band (`data-fold-arm-keys` lists the branch keys a host clears to open it) (#2960).
- Share links: `cb` carries branches too: a whole block by its line, an `else` / `else if` branch by the line of its label, the `if` arm by the negative of its block's line (#2960).
- Step-through: a folded branch is a step of its own and opens on the next (#2960).

- Sequence: a reader can pick one branch of an `if` with more than one branch. A target icon follows a branch label while it is hovered or focused; a click picks. The picked branch stays open under a filled target (a state mark, drawn at rest and kept by an export); every other branch folds to a strip at lower contrast, and neighbouring strips merge into one that names them (`rate_limited, timeout, else (6 messages)`). The pick has no source form: `pickedBranches` and `openedBranches` render options, and the share link's `pb` and `po` (branch keys as `cb` keys them; `po` is the branches a reader opened from a strip, so the pick stays on the others). `pickBranch`, `unpickBranch`, `setPickedBlockBranchOpen`, `pruneBranchPicks` and `foldsWithPicks` in `@diagrammo/dgmo/advanced` keep that state (#2961).
- Hover controls: `appendBranchPickControl`, the target icon with its 22-unit click target as a tab stop (`data-pick-toggle`, `data-pick-key`); `stripFoldAffordance` drops it where a click does nothing (#2961).

- Sequence: a reader can hide every message carrying a tag value from the legend (#2962). `SequenceRenderOptions.onVisibilityToggle` receives the whole hidden set in the share link's `htv` shape. When it is given, outside an export:
  - hovering or focusing a value shows its eye after the label, with one hint line under the legend (`PII · 3 messages. Click the eye to hide them.`);
  - a hidden value keeps a closed eye, a hollow swatch and a muted label; the eye has its own room in the legend, clear of the next value;
  - `Show all · N hidden` appears at the end of the legend, or on a row under it when the legend leaves no room;
  - a strip lists what it holds on hover and shows its values again on a click;
  - on touch, the first tap shows the eye with a 28 px target and the second tap acts;
  - Tab reaches each value and then its eye, which is a button with `aria-pressed`.
- Every control carries `data-export-ignore`. An export still draws a hidden value hollow and muted.

- One legend rule across charts (#2963): hover lights a tag value, a click pins it lit (a second click lets go), and where a chart has something to put away its eye hides the value. A pin comes from `LegendConfig.pin` (`hintNoun`, `hint`); the legend draws the hint under it (`High · 2 tasks. Click to keep them lit.`), sets `data-legend-pinned` on the entry and fires the bubbling `dgmo-legend-pin` event, exported as `LEGEND_PIN_EVENT` from `@diagrammo/dgmo/advanced`. Pinning is on in sequence, event-line, calendar (every layout, not only `layout month`), gantt, timeline, journey-map, ownership, org, c4, sitemap, infra, er, boxes-and-lines, family, body, map, treemap (and icicle, sunburst), pert, cycle, swot, comparison, bracket and block. `legendPinCss` (advanced) makes the baked hover rules fire for the pinned entry too, for a host that draws live. Kanban pins in the app's own legend. Left out: state (no legend hover in the app), whiteboard (a swatch click places a colour) and mindmap (a click on a value opens its name field).
- Alt-click on an eye, or Alt+Enter on it, hides every other value of that group (sequence and event-line); again shows them.
- Event-line: `getEventLineHidden`, `setEventLineHidden` and `EVENT_LINE_HIDDEN_EVENT` hold the hidden set in the share link's `htv` shape, and an export draws the `htv` it is given.

- Sequence: a tag value can carry drawing treatments — `bold`, `faded`, `struck` — as lowercase words just before its colour (`Removed struck faded red`), so a diff reads without colour. `bold` thickens the arrow (a reply keeps its dashes) and bolds the label, `faded` draws the arrow, label and activation bar at 45% opacity, `struck` draws a line through the label, and the legend entry wears the same treatments. A treatment draws only while its group is active. `dashed` is refused in sequence with a warning, since dashes already mean a reply or an async message. A treatment with no colour keeps the automatic colour (diagrammo/diagrammo#2964).

- Tag treatments (`bold`, `faded`, `struck`, `dashed`) now draw on boxes-and-lines, infra, C4, kanban, gantt, timeline, org, ER and state, only while their tag group is active, and the legend entry wears them. Infra and C4 refuse `dashed` (a dashed border already marks an open circuit breaker or an external element) and org refuses it (a dashed card is a team); the parser warns and keeps the value's other treatments (diagrammo/diagrammo#2965).

- Sequence: a `view` block names a bundle of reader actions (`collapse`, `expand`, `fold`, `pick`, `hide`, `only`, `tag`). The `view` render option (and a link's `vw`) opens on one; a chip above the diagram reads "Overview · Show all", then "Overview, changed · Reset", and says when the view is gone. `resolveSequenceView`, `sequenceStateAsWritten`, `sequenceViewChanged` and `sequenceViewCompletion` are exported from `@diagrammo/dgmo/advanced`. Typing `view` offers the verbs, and each name completes from the diagram. (#2966)

- The embed block (`@diagrammo/dgmo/block`) takes `anchorId`: a sequence diagram with `autonumber` gets one HTML anchor per drawn message, `<anchorId>-<n>` from the number `autonumber` draws, so a page link such as `#checkout-9` scrolls to message 9 with no script, in light and dark alike. The anchors sit outside the SVG, so an exported picture is unchanged (diagrammo/diagrammo#2968).

- Sequence: the fit-to-width chip and the reader's controls (diagrammo/diagrammo#2969). `SequenceRenderOptions.onFitChange` reports the reader's new fit state (`{ keepOpen, showAll }`); given with `fitToWidth`, and not in an export, a chip above the diagram reads "N folded to fit · Show all" while fit folds a group, or "Full width · Fit again" under `fitToWidth: { showAll: true }`, which draws the diagram at full size with nothing folded. A tap on a group fit folded opens it and adds it to `keepOpen`. The chip takes a row above the drawing by growing the viewBox upward, so nothing drawn moves, and it carries `data-export-ignore`.

- Sequence: `SequenceRenderOptions.fitToWidth` (diagrammo/diagrammo#2969). When a sequence cannot fit its container at a readable text size, participant groups fold, cheapest first — the group that hides the fewest messages per column it saves; equal cost folds the bigger saving first, then the group written first — until it fits or no group is left. Sections, blocks and tags never fold to fit, a group of one never folds, and an export never fits. `{ keepOpen }` names groups the reader opened, which fit never folds. The SVG's `data-fit-folded` lists the folded groups' lines in fold order.

- Sequence step-through, the library half (diagrammo/diagrammo#2970): a
  `step` render option draws a sequence diagram at one step — every later
  message absent, nothing already drawn moved — and `sequenceSteps()` lists
  the steps (one per message the author wrote; a folded section or block is
  one step more and opens on the next; a message hidden by tag is none). A
  share link's view state carries the step as `st`, the source line of the
  last message shown, and an export draws that step.

- Sequence: `no-notes` hides every note with its leader and reserved space; `no-note-tint` draws notes as neutral cards; `collapse-notes` starts every note collapsed (diagrammo/diagrammo#2981).
- Sequence: any note can collapse, one-line notes included (`note right of DB Retries on timeout collapsed`). A collapsed note draws as a grey `...` chip on a leader, in exports too (diagrammo/diagrammo#2981).

- `foldAtLine` folds and unfolds a sequence `if`, `loop` or `parallel` block from its own line, writing the bare trailing `collapsed` the block line reads. A host that calls it for a `data-block-toggle` no longer needs its own writer. A `parallel` with no label returns null, because `parallel collapsed` names the block "collapsed" (#3022).

- **qr** (beta): a QR code on a card. `qr <Title>`, then one kind — `link`, `wifi`, `contact`, `event`, `place` or `payload` — with its fields indented below. dgmo writes the code's contents, prints the details under the code (`no-details` leaves them off) and takes `subtitle`, `footnote`, `direction-lr`, the fill family, `no-title` and `aspect`. Dark palettes draw the code on a light plate, and an embedded palette too pale to scan warns (`W_QR_LOW_CONTRAST`). The encoder loads only when a `qr` chart is drawn (diagrammo/diagrammo#3055, diagrammo/diagrammo#3056).

### Changed

- Comparison: a built-in scale (stars, status, score, trend, check, halves, harvey, pugh) draws no legend line; a scale you declare keeps its legend.
- Comparison: the table is drawn at its own size; the app preview scales it down to fit and centres it.
- Comparison: a cell-colour tag colours the glyph itself, or puts a dot before text, numbers and already-coloured glyphs. The tint behind the cell is gone.

- **comparison**: hovering anywhere in a cell now draws a cross-hair — its row and its column stay, everything else dims, in the same dim the row hover uses. Hovering a column header still keeps that column; hovering a row's label still keeps that row. Each cell and row label is hoverable across its whole area, not only where it draws something (diagrammo/diagrammo#2863).

- `@dagrejs/dagre` moves from 3.1.1 to 3.1.2, which pairs each parallel-edge
  dummy once instead of dropping one from its rank. When boxes-and-lines still
  leaves a label on a box after the label-reserving relayout, it now lays out
  each of the search's top configurations on its own and keeps the first that
  places the most labels, so all thirteen labels in the OAuth example are still
  placed (diagrammo/diagrammo#2871).

- `@dagrejs/dagre` moves from 3.1.2 to 3.1.4, which also sorts the last rank
  when it orders nodes. Class and ER diagrams now vary only the order of their
  relationships when they search for a layout with fewer crossings, and keep
  their classes and tables in source order, because a shuffled node order
  mostly turned an edge of a cycle backward. The search also tries four losing
  seeds in a row before it stops, up from two. The class and ER gallery
  fixtures draw with no crossing again (diagrammo/diagrammo#2871).

- Comparison: the verdict presets colour by default. `check`, `stars`, `score`, `trend` and `pugh` draw their worst value red through to their best green, with the no-change middle of `trend` (`flat`) and `pugh` (`same`) in gray, and each gets a legend line. `harvey` and `halves` measure an amount and stay in the text colour (diagrammo/diagrammo#2874, #2873).
- Comparison: `lower-better` on a criterion now also turns its row's mark colours end for end, so more support tickets going `up` is red (diagrammo/diagrammo#2874).
- Comparison: the `status` preset takes every palette colour as a cell value (`orange`, `purple`, …) and keeps `amber` (diagrammo/diagrammo#2872).

- Comparison: a criteria group is now a band in its colour across the whole table, with a rail of the same colour down its rows, instead of a small pill, so the rows read as inside their group. Under `direction-tb` the band tops the group's columns and the rail runs along its foot. A long group name no longer widens the label column (diagrammo/diagrammo#2875).

- Comparison: the highlighted option is now marked by a `highlight [colour]` line indented under it, as on the data charts, instead of a trailing word on its name. The colour is any palette colour word; with none, the column stays yellow. An option name ending in "highlight" is now read whole. A word after `highlight` that is not a colour warns (`W_COMPARISON_HIGHLIGHT_ARG`) (diagrammo/diagrammo#2876).

- Comparison charts: a declared scale named like a built-in one, on its set, now extends it instead of replacing it. `tag Status marks` with `Blocked purple` keeps every status colour and adds `Blocked`; a listed value overrides its own mark or colour. A bare `marks` takes the built-in's set; a scale named on another set still replaces it (diagrammo/diagrammo#2917).
- Comparison charts: a cell-colour tag on a verdict preset's glyph (`check`, `stars`, `score`, `trend`, `pugh`) recolours the glyph again, as on an uncoloured one, instead of drawing a dot beside it. A mark with a written or status colour, or on the author's own `dots` or `colored` ramp, keeps the dot (diagrammo/diagrammo#2917).

- `dgmo put --folder <path>` help now says that folders missing from the path are created. Diagrammo Cloud creates them now (diagrammo/diagrammo#2920). A path deeper than the folder-depth limit, or one needing more folders than the space has left, is refused and creates none of them. The error names the limit.

- `@diagrammo/dgmo/chart-meta` no longer carries the sequence parser. Chart-type detection asked `looksLikeSequence`, which sat in the parser, so importing `parseDgmoChartType` pulled the whole parser into an app's first load; the predicate now lives in its own module. Nothing an importer calls changes, and `looksLikeSequence` is still exported from `@diagrammo/dgmo/advanced` (diagrammo/diagrammo#2941).

- Sequence: `else if` and `else <label>` read a quoted label without its quotes (`else if "stock collapsed"`), as an `if` line does (#2960).

- Sequence: an untagged message is drawn in its tag group's default value colour (the first value, spec §1.3), and carries that value for legend hover. A reply with no tag of its own takes its call's colour. This is the rule hiding already follows.
- Sequence: a hidden-messages strip no longer carries an SVG `<title>`, which is a native tooltip. What it holds is in `data-hidden-holds`.

- Event-line: a plain click on a legend value no longer mutes it. It pins the value; the eye on the value folds its cards to dots. A hidden value draws a hollow swatch, a muted label and a closed eye, with no strike-through (that is the author's `struck`). `Show all · N hidden` appears while any value is hidden.
- Sequence: the hint line reads `PII · 3 messages. Click to keep them lit, click the eye to put them away.`
- In the charts that pin, a click on a legend value no longer toggles its group; the pill does.

- A folded section or block band whose messages are partly hidden counts them honestly: `Place order (4 of 7 messages)`.

- Sequence: under `fitToWidth`, a one-line message label wider than its arrow (a self-call's included) wraps onto two lines, at whole words, before any group folds. Fit never folds a group that holds one in `keepOpen`. A diagram that fits as it is draws exactly as without fit.

- Sequence notes are yellow sticky notes, tinted from the palette's yellow, tied to their lifeline by a hairline leader with a dot. Each note fills one column per lane, 14px clear of the lifelines or activation-bar edges; lanes never widen for a note, text wraps, and a narrow lane shrinks the note to 80px (diagrammo/diagrammo#2978).
- Every sequence note group now carries `data-note-toggle`, `data-note-state` (`open` | `collapsed`) and `data-note-participant`. A collapsed note no longer draws the collapse bar (diagrammo/diagrammo#2981).

- Whiteboard: an arrow or line with either end on a sticky note is drawn as the
  note's leader — thinner, in a faint shade of the text colour, with no
  arrowhead. A written `color:` or `heads:` on it is ignored, and its colour no
  longer counts toward the colour legend (diagrammo/diagrammo#2982).

- Sequence: a collapsed group's per-tag-value member dot (past the dot cap) now names the members it stands for in `data-member-ids`, so a selection can light it (diagrammo/diagrammo#2985).

- `dgmo put`, `get` and `ls`: when the Cloud refuses a `dgmo` that is too old (426), the command prints the Cloud's own message, which names both versions and the update command. With no message from the Cloud, it names its own version and `npm install -g @diagrammo/dgmo-cli` (diagrammo/diagrammo#3036).

- `dgmo share` calls its output a Snapshot link (a frozen copy). On a terminal it prints
  `Snapshot link: <url>` and a pointer to the live link; piped output stays a bare URL.
  Docs and help say "live link" for the shown-on-the-web kind (diagrammo/diagrammo#3098).

- Sequence: an actor's figure and name together take the height of a participant box, so the name no longer crosses the bottom border of its group. The figure is smaller, the actor's lifeline starts level with the others, and the diagram is shorter (#3110)

- The seven copied blocks in the C4 layout and renderer are now one function
  each. Nothing C4 draws or computes changes. `check:duplication` also fails
  when the count of 30-line clones in `src/` rises above the number recorded in
  `scripts/check-clones.mjs` (diagrammo/diagrammo#3135).

- Internal: the lint rules `no-unsafe-assignment` and `no-unsafe-member-access`
  are now errors for `src/`. The diagnostics files stay exempt for good, and a
  shrink-only list holds the files not yet typed. The C4, boxes-and-lines,
  flowchart/state and class layouts read dagre positions through typed graphs;
  rendered output is unchanged (diagrammo/diagrammo#3136).

- The ten remaining copied blocks of 30+ lines in `src/` are now one function
  each, in the timeline, clock, tech-radar, infra, flowchart, state, mindmap,
  treemap, family, swimlane and boxes-and-lines code. Nothing any chart draws
  or reports changes. The clone limit in `scripts/check-clones.mjs` is now 0
  (diagrammo/diagrammo#3162).

- Internal: two `.reduce` calls in the box layouts are written so that both
  prettier versions in use format them the same way. Nothing any chart draws
  changes.

### Removed

- The unreachable vertical timeline renderer. No DGMO source could select it
  (`orientation` is `vertical` only for arc diagrams), so horizontal timelines
  are unchanged.

- `isFoldableSequenceNote` from `@diagrammo/dgmo/advanced`: every note is foldable now (diagrammo/diagrammo#2981).

### Fixed

- Comparison: every glyph in a row sits on one line, level with the row label; notes hang beneath it instead of lifting the glyph.

- Comparison: a `tag` line with a long run of whitespace no longer takes
  quadratic time to parse. The `marks` match now enters a whitespace run only
  at its start (diagrammo/diagrammo#2878).
- Tags: the check for a `Value(colour)` tag entry no longer takes quadratic
  time on an entry with a long run of whitespace (diagrammo/diagrammo#2878).

- Tags: a tag value written with its colour in brackets (`Exists(green)`) now warns and shows the right form (`Exists green`). Before, the chart drew with no tag colours and no warning.
- Tags: an unknown tag value is no longer excused as half-typed when the declared value goes on with punctuation, so `Exists` against `Exists(green)` now warns.

- Sequence: a collapsed section no longer leaks a self-call or an activation
  bar. An unlabeled message between two members of one collapsed group is now
  hidden with its section, and a bar opened and closed inside a collapsed
  section is dropped (diagrammo/diagrammo#2911).

- Sequence: a block branch that holds only a note, or opens with one, gets its own height. Its label no longer lands on the next branch's, its note sits between its own divider and the next one, and a block holding only notes draws its frame around them (diagrammo/diagrammo#2957).

- Share links: a sequence `cs` now replaces the source's section folds instead of adding to them, so a link can carry a section the reader opened. `cs: []` opens every section (#2959).

- Sequence: every note is drawn, in a space of its own. A note after a block no longer lands on the note that ends the block. A note before the first message sits above it, on the first participant. A note naming a participant that a later message brings in goes on that participant. A note naming one that no other line uses gives it a column and warns. These notes used to be dropped without a word.

- Sequence: a long message label no longer runs across the whole canvas and
  shrinks the diagram. It wraps to its arrow's width (at least about 45
  characters), the row grows to hold the lines, and past three lines it ends in
  `…` with the full text on hover and in the SVG `<title>`. `\n` in a label
  breaks the line where the author types it (diagrammo/diagrammo#2977).

- Sequence: a note written after a block (`loop`, `if`, …) is drawn below the block's frame instead of on its bottom edge (diagrammo/diagrammo#2997).

- PERT: editing a diagram no longer re-runs the 10,000-trial Monte Carlo
  simulation on every keystroke. The analysis reuses the last result while the
  schedule it simulates (activities, estimates, edges, trials, seed) is
  unchanged, so typing a comment, label or tag costs about 1 ms instead of
  about 30 ms a key. Results are identical to an uncached run.

- A mounted data chart (`mountD3DataChart`) no longer reads the container's size on every redraw. It keeps the size its `ResizeObserver` last reported, so an edit at an unchanged size forces no layout; only a resize, or a host with no `ResizeObserver`, measures again (diagrammo/diagrammo#3050).

- In a mindmap, a leaf's line no longer crosses the line to a labelled branch
  beside it. A leaf is drawn in toward its parent only when every sibling
  further out on its side is also a leaf (diagrammo/diagrammo#3090).

- Scatter and funnel: hovering a name beside its dot or stage lights it again. Text inside a shape still ignores the mouse.

## [0.105.0] - 2026-12-10

### Added

- Whiteboard: an arrow or line end that sits on another connector's stroke, or inside its label, is attached to that connector (`whiteboardLineAttachments`, `whiteboardConnectorLabelBox`, `WHITEBOARD_LINE_ATTACH_PX`, plus `whiteboardSegmentPoint`, `whiteboardSegmentNormal` and `whiteboardNearestOnSegment`). No new syntax: like a shape, the binding is read off where the end sits (diagrammo/diagrammo#2688).

- Whiteboard: a meaning owns its colour. An element names an entry of the first `tag` block with its alias or name as the key (`l: Tracker`) and takes that entry's colour, so changing the colour on the tag line repaints every element that names it. Plain `color:` stays for an element with no meaning. New warnings `W_WHITEBOARD_UNKNOWN_MEANING` and `W_WHITEBOARD_MEANING_AND_COLOR`; the emitter writes the meaning, never `color:` beside it (`emitWhiteboardElement(el, meaningKey)`, `whiteboardMeaningKey`) (diagrammo/diagrammo#2689).

- `now` is a value in every date or time slot of gantt, timeline, event-line,
  pert, countdown and calendar. It means today at day grain and this minute
  where a time is allowed, and it resolves each time the chart is drawn, so
  open ranges such as `2020 -> now` work (diagrammo/diagrammo#2816).
- `now-marker <value> [caption] [color]` marks a moment on gantt, timeline,
  event-line and calendar. The value is required (`now`, a date, a time or
  both); the tab reads the resolved value (`Dec 8`, `14:30`), red by default.
  Outside the chart's span the mark stands past the edge with a break and the
  distance (`9 days`).

- `comparison` chart type (beta): an options × criteria table. Each cell holds a mark from a scale, a number or short text, with an optional note under it. Eight built-in scales (`harvey`, `halves`, `check`, `stars`, `status`, `score`, `trend`, `pugh`); a `tag <Name> marks <set> [colored]` group declares your own, over seven mark sets. `criteria` takes `[Group] colour` rows, `scale:` per row and `lower-better` / `higher-better` number tints; `Name highlight` fills one option's column; a tag group without `marks` tints cells; `direction-tb` transposes the table. Sixteen diagnostics (`E_COMPARISON_*`, `W_COMPARISON_*`). Language reference §25G.

- `@diagrammo/dgmo/completion` exports `COMPARISON_SCALE_VALUES`: each built-in comparison scale's values, worst to best, so an editor can complete a cell on a row with that scale (#2819).

### Changed

- Word clouds lay out with dgmo's own packer everywhere. The browser no longer uses a separate layout, so a cloud looks the same in the app, the CLI, MCP and doc sites. Browser clouds are a little looser than before.

- A word cloud with room to spare grows to fill its frame, up to twice its size range, instead of sitting small in the middle.

- **Word clouds are multi-coloured by default.** Each word takes the next colour in the palette's default order, by line order. `color-by none` brings back one hue; `heat <Label> [low] [high]` colours words along a ramp by weight; a colour name before a word's weight (`rum purple 65`) colours that word and wins over both.

- Pert: `end-date now` is legal, and `start-date now` is no longer frozen into
  share links; a link carries `now` as written.
- Calendar draws no automatic today ring. Write `now-marker now`; the ring then
  draws in exports too.

- **Sequence: an activation bar wears its participant's tag colour.** The bar now matches the box and lifeline above it, instead of the palette's main colour. A tag written on the message that starts the bar still wins (diagrammo/diagrammo#2822).

- Node shapes in every chart type are outlined at 2px (was 1.5px; ownership 1.3px), the same as whiteboard shapes, so sequence participants and cards no longer read muted beside a whiteboard. Swimlane, kanban, arc, block, ownership, whiteboard and sequence participants now take the width from the one shared constant. A collapsed sequence participant uses the same fill as an expanded one (the 25% tint, or the fill-mode chosen) instead of its own 30/40% mix.

- Gantt hover: every hover now fades the same set of parts and a hover's end restores all of them, from one table (diagrammo/diagrammo#2846). Before, ten copies of the list differed: today, sprint, dependency and critical-path hovers left group and lane row backgrounds bright, and most hovers left eras and lane bars bright. Group, lane and legend hovers still keep dependency arrows lit.

- Map data is about 106 KB smaller raw (37 KB gzipped): `gazetteer.json` no longer ships the `byName` name index and `airports.json` replaces its `airportIata` map with `iata`, the codes three letters per airport. Both lookups are built from the data on first use, so the web editor's map chunk and every bundle that embeds the map data shrink (diagrammo/diagrammo#2849). `Gazetteer.byName` and `AirportData.airportIata` are now optional in the types; data that still carries them is read as is.

### Removed

- Whiteboard `image` lines no longer take an `https://` URL: a ref is a path relative to the diagram (`board.assets/9f3c.webp`) and nothing else. A URL of any scheme warns `W_WHITEBOARD_BAD_IMAGE_REF` and the line is skipped. With no `resolveImage` given, every image draws as the _image not uploaded_ box, and the CLI no longer passes a URL through to SVG output (diagrammo/diagrammo#2720).

- The `d3-cloud` dependency.

- Gantt `today-marker` and `no-today-marker`, and event-line's `now` directive
  line. Write `now-marker now` (or `now-marker <date>`).
- `normalizePertSourceForShare` and the pert share-normalize module.

### Fixed

- Mindmap preview: a map shorter than the pane now sits just under its title or legend instead of being centred in the leftover height, which left a gap that grew with the pane (diagrammo/diagrammo#2687). A map with no title and no legend is still centred.

- Whiteboard: a connector label no longer steps away from an arrow that ends in it, and a stroke no longer hops over another one that ends on it (diagrammo/diagrammo#2688).

- Scatter: hovering a legend group now dims the other groups' point labels and leader lines along with their dots, as line and bar charts already do (diagrammo/diagrammo#2757).

- A band drawn as a column (`band x` on scatter, a band on horizontal bars) now names itself in a lane above the plot, centred over the band, so its label never runs into the data's value labels. A label that would touch its neighbour in the lane stays inside its band as before (diagrammo/diagrammo#2759).

- Hour ticks on a time axis name the date once: on the first tick and on the
  first tick of each new day, with `HH:MM` alone on the rest. A window that
  crossed midnight in under a day showed no date, and one over a day
  repeated the date on every tick. An axis whose window starts and ends on
  one day still shows `HH:MM` alone (#2769).
- A bare-time axis (`HH:MM` rows) that wraps past midnight fits its hour
  ticks without the hidden date, so a 19:00 to 06:00 axis at 500 px keeps
  a tick every hour instead of thinning to every 2 h (#2769).

- Sequence: collapsing a participant group no longer hides every `if`, `loop` and other block frame in the diagram. Frames now match their calls by line number, as sections already did (diagrammo/diagrammo#2823).

- Sequence: an activation bar that starts inside an `if` block now runs on past the block when its participant sends a later call while the bar is still open, and the callers waiting on it run on with it. Before, the bar stopped at the block's edge and the later call left from a bare lifeline. A bar whose participant sends nothing later still stops inside its block (diagrammo/diagrammo#2824).

- Sequence: an activation bar with no return no longer runs through the section heading below it when nothing it waits on happens in the next section. It now stops in its own section, as tall as a bar followed by a plain call. A bar whose participant still calls under the heading, or waits on one that does, still runs across it (diagrammo/diagrammo#2828).

- Sequence: a note written as the last line of a block (`loop`, `if`, …) is drawn inside its frame. The frame, and every frame around it, now grows to hold the note; before, the note hung below the frames and read as outside them. A call after the block moves down to clear the note and the frames, and the next `else` branch starts below a note that ends the branch before it.

- Sequence: a reply you write to the caller with no label (`C -> B` after `B -> C`) now draws as a dashed return arrow instead of nothing. It still ends the activation bar. Unlabelled replies between members of a collapsed group stay hidden (diagrammo/diagrammo#2843).

### Security

- gantt: a gantt covers at most 36525 days (100 years). A longer duration, offset, lag, sprint length or holiday range, holiday ranges longer than that together, or a schedule reaching past it, is an error (`E_GANTT_SPAN_TOO_LONG`), so a two-line diagram such as `Build 100000bd` can no longer stall or exhaust the renderer. Business days are now counted a week at a time, with the same end dates (diagrammo/diagrammo#2792).

- pert: `trials` is capped at 100000. A larger value is an error, so a two-line diagram can no longer ask the Monte Carlo run for millions of synchronous trials and stall or exhaust the renderer (diagrammo/diagrammo#2792).

- wireframe: a wireframe draws at most 2500 table cells, counted across all its tables. More is an error (`E_WIREFRAME_TABLE_TOO_LARGE`) and nothing is drawn, so a two-line diagram such as `table 400x400` can no longer exhaust the renderer's memory — whether the cells come from the `RxC` shorthand, a header row that widens it, a header row over data rows, or a header row alone (diagrammo/diagrammo#2792).

## [0.104.0] - 2026-12-04

### Added

- **Mindmap: a node label takes inline markdown.** `**bold**`, `*italic*`, `` `code` `` and `[links](url)` now draw in a node label as they do in a description. The label wraps as the text it draws, and a styled phrase keeps its style on every line it wraps onto. A bare URL in a label becomes a shortened link (diagrammo/diagrammo#2563).

- **sitemap: a bare `global` flag for pages every page links to.** `Logout global` or `[Account bar] global` moves the page out of the tree into one box titled "On every page", with no line from the tree and no arrows (diagrammo/diagrammo#2564).

- Mindmap source edits for editing on the canvas (diagrammo/diagrammo#2575), from `@diagrammo/dgmo/advanced`: `insertMindmapChild`, `insertMindmapSibling`, `deleteMindmapNode`, `renameMindmapNode`, `moveMindmapNode`, `setMindmapNodeColor`, `setMindmapNodeTag` and `renameMindmapTagValue`. Each takes the text and a node's source line and returns the new text plus the line to select, or refuses with a reason when the result would not read back as written (a label ending in a colour word, past `MAX_MINDMAP_NODES` or `MAX_MINDMAP_DEPTH`). Renaming a tag value also rewrites every node that names it.

- Mindmap: the preview legend shows the colours that no `tag` entry names
  as unnamed entries, drawn faint as on the whiteboard. With a `tag` group
  active they appear after its values. With no `tag` block they appear under
  `Meaning`, but only when two or more colours are in use, which is the
  whiteboard's rule (diagrammo/diagrammo#2579).

- **A mindmap branch can be placed on a side.** `side: left` or `side: right` on a branch of the root draws it there, never above or below the root. The other branches balance among themselves as if it were not there, so placing one moves no other. `placeMindmapBranch` writes it for an edit, and also pins any other branch the edit would move (diagrammo/diagrammo#2628).

- A legend entry can carry a `label` that it shows and is laid out by in place of its value, which stays its identity. `renderMindmap` takes a `legendLabel` option that supplies one per entry, so the app's legend name fields can lay the legend out around what is being typed (diagrammo/diagrammo#2629).

- `renameMindmapTagGroup` renames a mindmap tag group: its `tag` heading, every node key that names it in full, and an `active-tag` line that does; alias keys stay as written. A legend group can carry a `label` its active pill shows in place of its name, and `renderMindmap` takes `legendGroupLabel` to supply it, so the app's legend title field lays the pill out around what is typed (diagrammo/diagrammo#2629).

- **mindmap: copy, paste and outline edits for hosts.** `copyMindmapSubtree` gives a branch as DGMO lines, `insertMindmapSubtree` pastes lines at any place in a map, and `readMindmapOutline` turns an indented or bulleted text into lines to paste. Each refuses with a reason rather than write a file that reads back wrong (diagrammo/diagrammo#2634).

- Mindmap group edits for the canvas's multi-select (diagrammo/diagrammo#2635): `moveMindmapNodes(text, lines, target)` moves several nodes, each with its subtree, to one slot in source order; `placeMindmapBranchGroup` puts several branches of the root on one side and keeps the rest where they were drawn; `mindmapGroupTops` reduces a selection to the nodes not under another selected node.

- **mindmap edits: add a parent, add a sibling above, delete but keep the children.** `insertMindmapParent` puts a new node between a node and its parent, and a branch of the root hands its `side:` to the new branch. `insertMindmapSiblingAbove` adds the previous sibling (the first branch, on the title). `deleteMindmapNodeKeepChildren` removes one node and lifts its children into its place in order; they keep the tag values they showed, and lifted branches of the root take the removed branch's side. All three are on `@diagrammo/dgmo/advanced` (diagrammo/diagrammo#2636, diagrammo/diagrammo#2637).

- `setMindmapNodeDescription(text, line, value)` in `@diagrammo/dgmo/advanced` sets, changes or removes a mindmap node's description (§17.4) as a text edit, for the canvas's in-place description field (diagrammo/diagrammo#2639). It writes indented `description:` lines before the node's children, one per line of the value, so a comma or a quote is kept whole. A same-line `description:` on the node is folded into those lines; the node's colour, tags, `side` and `collapsed` stay as written.

- `mindmapDepthColor` in `@diagrammo/dgmo/advanced`: the hue a mindmap node takes under `color-by-depth`, for canvases that draw nodes the map has folded away.

- Line charts can draw projected values dotted: `projected [label]` indented under the row where the forecast starts. Every series is solid up to that row and dotted after it, joined with no gap; points after the cut are hollow; a light tint covers the projected stretch with the label (default `Projected`) at the cut. The legend lists each series once (diagrammo/diagrammo#2672).

### Changed

- **sitemap: a group is a box that holds its pages.** The dashed section node with an elbow line to each page is gone. The pages stack down inside the box, and a group nested in a group draws as a box in the box, side by side with its siblings under the parent's pages (diagrammo/diagrammo#2554).
- **sitemap: `steps` numbers the pages down the box.** It no longer turns the group into a row: it changes the connector, not the direction. Groups nested in a `steps` group are branches under the last step, not further steps. `direction-lr` swaps the axes.
- **sitemap: arrows draw over the group boxes and end on the page they name.** An arrow to the next thing down is a short straight line, an arrow from a page to the group box under it is one straight line, and an arrow that skips a step leaves from the side of its card. An unlabelled arrow that only repeats a step is not drawn twice.

- Org: a `[Team]` box stacks its people in one column — the lead on top, the reports straight beneath, with no line inside the box. People on no team sit beside the boxes together, in source order (diagrammo/diagrammo#2556).

- **mindmap: small branches sit above and below the root.** With four or more first-level branches, the two smallest (a branch with at most two leaves) leave the sides: the earlier one in the source sits above the root, the later one below, with its leaves in a row beyond it. Folding a branch never moves it. The radial layout is unchanged (diagrammo/diagrammo#2565).

- Arc chord: on hover the ring follows the ribbons. A segment stays lit only when a lit ribbon touches it, whether you hover a segment, a ribbon or a group heading; the rest fade (diagrammo/diagrammo#2571).

- Node metadata rows in org, sitemap, event-line, family, infra and c4 draw their keys right-aligned and muted against the value column, with no colon. Values stay on one left edge (diagrammo/diagrammo#2576).

- Org and c4 card metadata draw a unit-suffixed key's unit on its value: `latency-ms: 4` shows as "latency" and "4 ms". Recognised suffixes are ms, s, rps, pct (%), kb, mb and gb, and only plain numeric values convert (diagrammo/diagrammo#2577).

- **mindmap: each connecting line names the two nodes it joins.** Edges carry `data-from` and `data-to` with the source line numbers of their endpoints, so an app can match them across a collapse and animate the change (diagrammo/diagrammo#2604).

- An org container with exactly one metadata row, such as a team's `goal`, draws the value alone as a centred italic line under its name, with no key. Two or more rows keep the aligned key column (diagrammo/diagrammo#2605).

- **mindmap:** a `highlight` arrow chain now names one node among several with the same label. `highlight Treasure -> Foo Bar` lights that `Foo Bar`, its whole subtree and its path to the root, as a plain name would; a plain repeated label still takes the first in the file (diagrammo/diagrammo#2612).

- Org: an org chart now draws up to 250 people (was 50), and there is no longer a limit on the reports under one boss or the members of one `[Container]` (was 13); `E_ORG_TOO_MANY_SIBLINGS` is gone (diagrammo/diagrammo#2618).

- Mindmap: a leaf with no outline is as wide as its label, so short leaves no longer push the map off centre.
- Mindmap: a folded branch reserves room for the fan of dots the app draws past it, so a map with folded branches stays centred.
- Mindmap: leaves bow outward on a shallow arc; the ones furthest from the parent's centre line draw in toward it.

- Mindmap: on screen the root sits on the middle of the canvas, as far as the map's edges allow, rather than the map being centred as a box.

- **mindmap**: the node limit `MAX_MINDMAP_NODES` rises from 100 to 1,000 nodes, the title root included. Past it, `E_MINDMAP_TOO_MANY_NODES` still names the count and the first 1,000 nodes are drawn (diagrammo/diagrammo#2661).

- Mindmap: in a two-sided mindmap, a node below the first level now fits its text. A short label no longer sits in a fixed 120px box as tall as its parent, and a long label still widens the node before it wraps. Radial mindmaps are unchanged.

- Sequence: a multi-word participant name now declares on its own line. A quoted name (`"Cloud Armor"`) always declares; a bare one (`Cloud Armor`) declares when a message or note uses it, inside a `[Group]` too. The `Unexpected line` warning now suggests the quoted form (diagrammo/diagrammo#2665).

- goal: every face draws rounded ends. The bar's fill rounds its right end and the level edge follows the curve; the target tick is rounded; the gauge and thermometer band ribbons round their two outer ends; gauge and thermometer ticks take round caps; the thermometer's mercury gets a rounded top.

- **heatmap: cells have subtly rounded corners**, matching the waffle chart's cells.

- **heatmap: hovering a cell no longer draws dashed lines along its row and column.** The lit cell and its bold row and column names mark it.

### Fixed

- Edge labels in a dense column could stay stacked: the label separation pass now runs up to 16 rounds, not 8 (sitemap and boxes-and-lines).

- **A faceted line chart's note tooltip can be read.** Each tooltip was drawn inside its own numbered tick, so every later tick and panel painted over it, and one near the canvas edge ran off the canvas. The tooltips are now one layer drawn last. A tooltip takes the other side of its tick when the first side does not fit, and is held inside the canvas when neither does (diagrammo/diagrammo#2555).

- **A faceted line chart's note tooltip opens under its numbered square.** It opened beside the square, across the x-axis labels and the other squares in the row. It now covers neither, and stays inside the canvas (diagrammo/diagrammo#2555).

- **An underscore inside a word is no longer an italic marker.** `Join user_id to order_id` drew `id to order` in italic and dropped both underscores, in every chart that reads inline markdown. An underscore between two letters or digits now draws as typed (diagrammo/diagrammo#2563).

- **mindmap: the two sides are split as evenly as the branches allow.** The split gave each branch to the lighter side so far and never looked ahead, so a heavy branch late in the source landed on the heavier side: one branch on the left, three on the right.
- **mindmap: a map larger than its canvas no longer collapses into a narrow column.** The fit narrowed every box while the text kept its size, so labels broke inside words and the map grew taller with each pass. The map now picks node widths for the canvas shape, wider on a wide pane so labels wrap less, and what still overflows scales as one piece.

- Ownership, SWOT and calendar diagrams now centre in a preview pane wider than the diagram, as other chart types do. The title and legend stay at the left edge; exports keep their natural size.

- **A tag legend that wraps onto a second row no longer covers the diagram** (diagrammo/diagrammo#2572). In a narrow preview, inactive group pills such as `Crew` and `Risk` wrapped under the active group and were drawn over the top row of cards. The band above the diagram is now as tall as every row the legend can take, in c4, cycle, timeline, event-line, journey-map and every chart that already sized its legend band from the shared helper. A legend that fits on one row is unchanged.

- Kanban: a collapsed column's name now reads bottom-to-top below its header in every output. An exported PNG drew it top-to-bottom and half inside the header (diagrammo/diagrammo#2573).

- Mindmap: a node's trailing colour word (`Beta red`) now draws the node in
  that colour. It parsed but was never drawn. It wins over the active `tag`
  group's colour (diagrammo/diagrammo#2579).

- Pyramid: long tier names beside a pyramid with right-side descriptions are no longer cut to a few letters or drawn empty. When a name cannot fit, the chart reserves a name column on the left and places the pyramid after it (diagrammo/diagrammo#2580).

- Swimlane: an edge label whose box lands on a task box, gateway or gateway caption now slides along its own edge to the nearest clear spot, instead of being drawn across the box. Only if no spot along the edge is clear is it cut with `…` to the width that clears, keeping the full text as its tooltip. Labels that never touched a box do not move (diagrammo/diagrammo#2581).

- boxes-and-lines: an edge no longer runs through an expanded group's title anywhere along its path. The earlier fix moved only an edge's final vertical drop; a diagonal last segment, or a crossing earlier in the route (leaving a group upward through its own title, or entering a lower group from above), now passes beside the title too. Diagrams whose edges crossed no title lay out exactly as before. (diagrammo/diagrammo#2582)

- **sitemap: a long run of spaces on a line no longer costs quadratic time.** The trailing-`global` peel re-scanned the run from every position inside it; it now enters the run only at its start, with the same matches (diagrammo/diagrammo#2617).

- Mindmap: folded nodes next to each other no longer draw their fans of hidden-child dots on top of one another — layout now gives each folded node room for its fan's height (diagrammo/diagrammo#2663).

- Sequence: an activation bar with no return of its own now ends inside the `if`/`loop` branch it started in, instead of running into the next block's frame. An async arrow (`~>`) no longer opens or closes a bar; before, a later return could pop it and steal an earlier call's bar (diagrammo/diagrammo#2666).

- Italic text in diagrams now uses real Inter Italic and Bold Italic faces, shipped in `fonts/` beside Regular and Bold. Before, PNG and PDF exports drew italic labels upright, and the desktop app faked the italic by slanting upright letters, which clipped the top of the last letter. Exported SVGs embed the italic faces only when they contain italic text (diagrammo/diagrammo#2679).

- Sequence: an arrow sent right after a self-call now leaves from the bar beneath the self-call's bar, not from the empty space where that bar ended.
- Sequence: each `else` / `else if` branch starts from the activation bars open before the `if` block. The first branch's returns no longer close bars the later branch still holds, so a reply in an `else` branch meets a bar at both ends. Two `if` blocks in a row still run one after the other.

## [0.103.0] - 2026-11-30

### Added

- **Boxes-and-lines: a `maxScale` render option, so folding a group keeps the
  text size (diagrammo/diagrammo#2062).** A fold shrinks the layout, and the
  fit-to-pane scale grew to fill the pane. `renderBoxesAndLines` now takes
  `maxScale` (the fit still wins when it is smaller) and writes the scale it
  drew to the root `<svg>` as `data-scale` (live renders only; export output
  is unchanged). Rubric rule 7, sibling frames sharing an edge, is now
  blocking in the layout ratchet at its current count.

- **Bar: plain names flip horizontal at any count rather than thin
  (diagrammo/diagrammo#2271).** A vertical bar axis of plain names that would
  drop or cut a name now draws horizontal bars with every name, and the
  drawing grows taller than its host when the rows need it. Dates and other
  ordered names still thin. A new `orientation-vertical` directive keeps the
  columns, thinned as before.

- **Bar and line: small multiples, a bare `facet` flag
  (diagrammo/diagrammo#1853).** Each series gets its own panel, in
  declaration order, in a grid under one title block, headed by its name in
  its colour, with no legend. Panels share one value axis; `facet-free-y`
  gives each its own range. A line panel draws the other series in grey
  behind its own (`no-context` turns that off). `columns N` sets the grid
  width. `stack`, `mirror`, a right axis, `mark:`, a series `band` and
  `fill-between` are errors beside `facet`.

- **Venn `proportional`: circle and overlap areas follow the counts
  (diagrammo/diagrammo#1992).** Each set and overlap line takes a `size:`
  (`Frontend as fe blue size: 40`, `fe + be Web Systems size: 12`). Two sets
  are exact; three sets are approximate where the all-sets count cannot also
  fit. A line with no size warns and draws at equal size; sizes without the
  flag warn once. Pair leader lines now start where the two circles cross on
  the outer edge, so no leader or set-name stub crosses a circle, with or
  without the flag; the all-sets leader still runs from its centre.

- **A time axis for date-times, bare times, bars and scatter, and a break
  across gaps (diagrammo/diagrammo#2208).** Line labels may now be
  `YYYY-MM-DD HH:MM[:SS]`, `YYYY-MM-DDTHH:MM[:SS]` or, when every row is one,
  a bare `HH:MM[:SS]` that runs on past midnight. Ticks go down to hours and
  minutes. On a time axis a gap longer than three median intervals breaks the
  line, area, stacked area, band and fill-between; `join-gaps` keeps it joined
  and step lines always hold. Vertical bars and `mark: bar` series stand at
  their time, 70% of the smallest interval wide. Scatter takes a time x
  (`Deploy 2026-11-21 06:30, 12`). A mostly-dated column that falls back to
  categories warns (`W_TIME_AXIS_MIXED`).

- **Boxes-and-lines: a direction per group (diagrammo/diagrammo#2001).** A
  `direction-tb` or `direction-lr` line indented inside a `[Group]` lays out
  that group's members on that axis, while the rest of the diagram keeps its
  own: a stack of checks inside a left-to-right release flow, for example.
  The group is laid out on its own and placed as one block, and lines to or
  from its members end on the member they name. Before this the indented line
  became a box called `direction-tb`.

- **A number format per axis — the indented axis block
  (diagrammo/diagrammo#2116).** Indent `format`, `unit` or `locale` under an
  `x-axis` / `y-axis` / `y-right-axis` line to set that axis only: dollars on
  the left of a dual-axis line and barrels on the right, or a formatted x on
  scatter and function, whose x otherwise prints plain. A child replaces only
  its own part of the chart-wide format. A word unit on its own axis goes on
  that axis's title, and the generated description gives each axis its own
  range. A block on an axis that prints no numbers, or an indented line that
  is not a setting, warns (`W_AXIS_SETTING_INVALID`).

- **A canvas size in the file — `size WxH` and `aspect W:H`
  (diagrammo/diagrammo#1966).** `size 1200x675` is the same as
  `--width 1200 --height 675`, on every chart type; `aspect 16:9` sets the
  height from the width (the caller's, else 1200). A caller's `--width` or
  `--height` beats the file's line, one dimension at a time. A bad value, or a
  second `size` / `aspect` line, is the error `E_CANVAS_SIZE_INVALID` on that
  line. On a wordcloud, `size <min> <max>` is still the word-size range; only
  `size WxH` is the canvas there. No named presets (decided 2026-11-13).

- **A warning for arrow spellings borrowed from Mermaid — `W_BORROWED_ARROW`
  (diagrammo/diagrammo#2174).** `-->`, `-.->`, `==>`, `---`, `..>` (outside
  `class`) and `-dashed->` are not dgmo arrows. They used to draw a wrong
  diagram with no diagnostic: on boxes-and-lines `A --> B` made a box named
  "A -" and `A -.-> B` an edge labelled ".". Each now warns on every chart type
  whose edges are `->`, and the message writes the corrected line. dgmo has no
  dashed-edge style; a label or a tag colour carries the distinction.

- **bar: combo lines over bars — `mark: line | step` on a series
  (diagrammo/diagrammo#1852, slice 2).** In a bar chart's `stack` or `group`
  block, `mark: line` or `mark: step` draws that series as a line over the
  bars, left out of the stack or cluster. The block takes the grouped
  `y-axis` / `y-right-axis` form, so a line can sit on its own right axis.
  `mark:` is an error under `mirror`, `stack 100%` and `stack diverging`, on
  a Marimekko or clustered stack, on a bar under `y-right-axis`, and when no
  series is left a bar. Replaces slice 1's warn-and-ignore on bar. Other chart
  types now warn when a series carries `mark:`. A `line` combo's band bound
  with `mark: bar` no longer takes a bar slot.
- **treemap: `icicle` — the hierarchy as columns (diagrammo/diagrammo#1857).**
  A bare `icicle` flag draws the same parsed tree as bands: root on the left,
  one equal-width column per depth level, each node's height its share of the
  whole, children in source order. A band too short for its label drops it.
  Tags, `heat` and `no-value` / `no-percent` / `no-legend` carry over;
  `sunburst` plus `icicle` is an error (`E_TREEMAP_LAYOUT_CONFLICT`).
- **line: combo bars and lines — `mark: bar | line | step` on a series
  (diagrammo/diagrammo#1852, slice 1).** A same-line `mark:` key on a series
  line draws that series as bars (side by side within each x slot, under every
  line, on an axis that reaches 0) or as a step line. Works with the dual-axis
  `series` form; the legend swatch shows each mark. `mark:` on a stacked area
  is an error.
- **histogram: a new chart type — raw numbers counted into bins
  (diagrammo/diagrammo#1847).** Bare numbers in, bins out. The bin width is
  Freedman–Diaconis by default, rounded to 1, 2, 2.5 or 5 × 10ⁿ; `bin-width`,
  `bins N` and `bin-start` override it. `[Name] color` groups share one set of
  bins and overlay as translucent fills. `percent`, `mean` and `median` work,
  and pre-counted `lo-hi count` rows draw true to area.
- **bar: `mirror` — a butterfly / population pyramid (diagrammo/diagrammo#1878).**
  A third layout header beside `stack` and `group`: exactly two series drawn
  back to back on one shared scale, category names in a centre gutter.

- **boxplot: a new chart type for spread and outliers per group (#1848).**
  Free numbers under `[Group]` headers, the histogram's input. One Tukey box
  per group: Q1–Q3 by linear interpolation (QUARTILE.INC, R type 7), the
  median a thicker line, whiskers to the last value within 1.5 × IQR, and
  hollow outlier dots beyond. `n = …` is always printed under the group name.
  One colour for every box unless a header names one. `points` draws every
  value beside its box, spread by a fixed hash; `mean` a hollow diamond;
  `orientation-horizontal` lays the groups down the left. Diagnostics:
  `E_BOXPLOT_NOT_A_NUMBER`, `W_BOXPLOT_EMPTY_GROUP`, `W_BOXPLOT_FEW_VALUES`.
- **Tag mode on the calendar heatmap — year in pixels (diagrammo/diagrammo#1855,
  #1877).** Declare a `tag` group, then write a tag value in place of the
  number (`01-01 Great`): each day takes that value's colour, an empty day is
  "Not logged", and the legend lists the values. The summary reads `212 days
logged · most often Great`. Diagnostics: `E_CALENDAR_HEATMAP_UNKNOWN_TAG`,
  `E_CALENDAR_HEATMAP_MIXED_ENTRIES` (numbers and tags in one chart),
  `W_CALENDAR_HEATMAP_DUPLICATE_TAG_DAY`.
- **Statistics overlays on bar and line (#1954).** Bare `mean` and `median`
  draw a dashed and a dotted line at the value computed from the chart's data,
  labelled at its right end in its colour (`mean 441`), one per series on a
  multi-series chart. `target N` draws a line at N and lights the bars or
  points that reach it, greying the rest; `target N below` makes at or under
  N the good side. No legend entry. Diagnostics: `W_OVERLAY_UNKNOWN`
  (`average`, `mode`, a misspelling), `W_OVERLAY_UNSUPPORTED` (pie, stacked
  charts), `E_OVERLAY_BAD_N`.
- **`trend` on bar, line and scatter (#1954).** A dashed least-squares line
  per series, labelled with its slope per x step (`trend +1.68/step`, the
  step named by a one-word `x-label`). On scatter, one line per `[Category]`
  labelled with its R² (`Mentored R² 0.95`).
- **`moving-average N` and `extremes` on line (#1954).** `moving-average 3`
  draws each series' trailing 3-point average in its colour, heavier than the
  raw line, which stays and is drawn thinner (`3-pt avg`, or `3-week avg`
  with `x-label Week`). `extremes` puts a filled marker on each series'
  highest and lowest point, labelled `peak 41 Jul` and `low 19 Jan`.
- **`pareto` on a single-series bar (#1954).** Sorts the bars largest first
  and adds the cumulative share as a line on a right 0–100% axis, with a
  dashed 80% guide. On a `stack` or `group` it is an error,
  `E_OVERLAY_PARETO_SERIES`.
- **Theme style: `radius`, `stroke-weight` and `background` on a custom
  palette (#1836).** An embedded `palette` block takes `radius 0` (px for a
  standard card corner; every corner scales with it), `stroke-weight 1` (px
  for a standard line; every line but a text halo scales with it) and
  `background transparent` (no canvas, the mode's own ink). A theme-folder
  file spells them `radius`, `strokeWeight`, `background`. Absent, the output
  is byte-identical. A file pinned `dark` and rendered `transparent` now draws
  the dark colours with no canvas, so a transparent export can carry light ink
  for a dark slide. `applyThemeStyle` is exported from `/advanced` for hosts
  that draw with the per-type renderers.
- **`ownership`, a corporate entity structure chart (#1873).** Write the group
  as an indented tree with the stake first (`100% Acme Inc`), a cross-holding
  or an outside owner's stake as `10% -> Acme GmbH`, and the jurisdiction as a
  tag group that colours the boxes. `type:` picks the shape: corporation,
  partnership (triangle), individual (oval) or trust (double outline). Owners
  outside the group draw dashed. Lines are orthogonal, one trunk and one run
  per owner, with the stake in a pill next to the owned entity; the layout
  searches for the order with the fewest crossings, and a crossing the
  structure forces is reported as `W_OWNERSHIP_FORCED_CROSSING`. Hovering an
  entity lights its chain of owners and shows its effective ownership summed
  across every path. New diagnostics: over 100%, unknown entity (with a
  did-you-mean), cycle, and eight more in the language reference (§25D).
- **`W_CANVAS_HEIGHT_IGNORED`, and the list of chart types that take an exact
  size (#1965).** With a width and a height both requested, a chart type that
  sizes itself from its content (flowchart, org, sequence, map and the rest)
  stays tight to its content as before, and now warns that the height was not
  applied instead of ignoring it in silence. No chart type pads its output to
  reach the box. The language reference (§1.15) lists the twenty chart types
  that come back at exactly the requested width and height, and a test holds
  that list to what every gallery fixture renders.
- **goal bands: an optional `bands` block (#1973).** Indented lines
  `N [Label] [colour]` name zones; `N` may be a percent of `target`, and each
  edge is where a band starts. The fill takes the colour of the band the
  actual sits in, a 5px ribbon maps the zones on all three faces (below the
  bar, left of the thermometer, outside the gauge), and the readout reads
  `64% · OK`. Colours default to a red-to-green traffic light by position. A
  last line with only a number closes the scale past the target, which then
  draws as a dark tick. New flags `no-ribbon` and `no-ribbon-labels`. A goal
  with no `bands` block renders exactly as before.
- **goal bullet chart: `[Measure]` rows (#1851).** Each header starts a row
  with its own `actual`, `target` and optional `bands`; a top-level `bands`
  and `target` apply to rows without their own. The bar face draws one row
  per measure (name, bar, ribbon, `/ target`, readout); thermometer and gauge
  draw cells, four to a row. `shared-scale` puts every row on one scale.
- **calendar-heatmap: a new chart type for daily values (#1855).** One
  `date value` line per day draws a grid of squares — one column per week,
  seven weekday rows, week one holding the span's first day — with month
  names above and Mon, Wed and Fri down the side. A date is `YYYY-MM-DD`, or
  `MM-DD` under `year YYYY`; a date not listed is zero and a date listed twice
  adds up. `year` draws the whole year, `from … to …` trims it, and with
  neither the chart spans the dates given; a short span draws bigger squares.
  Five shades: grey for zero, then four equal-count bands of the days with a
  value, or four equal ranges up to `max N`. A Less … More legend sits bottom
  right (`no-legend`). The subtitle line shows the total and the busiest day
  unless a `subtitle` is written or `no-summary` is set. `unit <noun>` names
  what a value counts; `week-start monday` moves Monday to the top row. On
  screen each day shows its value, unit and full weekday date on hover and
  focus, and Tab moves along the days. The tag mode (year in pixels), the
  guide page and examples in dgmo-content and the language-spec section follow.
- **mindmap radial layout: the bare `radial` flag (#1843).** A line
  `radial` before the content puts the root at the centre and each depth on
  a ring around it. Every branch gets a share of the turn in proportion to
  its leaf count, so one dominant trunk spreads its children around the root
  instead of stacking them in one tall column. Edges leave a node along its
  own angle, follow a clear band between two rings, and drop out to the
  child, so no edge crosses a node of another branch. The whole picture
  is turned to its most compact angle. Without the flag the two-sided
  layout is unchanged. Pre-1.0 syntax: a root node literally named `radial` before
  any content would now be read as the flag.
- **boxes-and-lines invisible lines: `A ~~ B` (#2002).** A line at column 0
  written `A ~~ B` ranks and orders `B` after `A` as `A -> B` would, but is
  never routed, scored or drawn, so a box can be pushed one rank on without
  drawing a connection. It names boxes only and never creates one; an unknown
  name, a group or a self-loop is warned and the line ignored. It counts as a
  line for `same-rank`, and, like a rank hint, hands the diagram to the dagre
  engine. Completion offers box names after `~~`. Pre-1.0 syntax: a box
  literally named `A ~~ B` would now be read as an invisible line.
- **boxes-and-lines rank hints: `same-rank` and `order` (#1840).** When the
  auto-layout puts two boxes on different ranks, `same-rank A, B, …` lays them
  out on one (one column in `LR`, one row in `TB`), across groups too.
  `order A, B, …` keeps boxes that share a rank and a group in that order
  across it; pair the two to pin both. Hints name boxes only and never create
  one; an unknown name or a group is warned and left out, and a `same-rank` set
  whose members are already joined by a path is ignored with a warning. A
  hinted diagram is laid out by the dagre engine alone, with its own ranker,
  so adding a hint can move boxes it does not name. `order` needs its comma, so
  a box named `order queue` stays a box. Pre-1.0 syntax: a box literally named
  `same-rank A, B` would now be read as a hint.
- **CLI `-o file.svg` embeds the Inter it uses (#1834).** An exported SVG
  named Inter and carried none of it, so on a machine without Inter every
  label fell back to another face and its measured width was wrong. The file
  now carries Inter Regular (and Bold, when the diagram uses bold) as base64
  WOFF2 `@font-face` rules, subset to the characters its own text draws. In a
  browser with no Inter installed, 106 of the 107 gallery fixtures now draw
  every text element at the same width as with Inter. It adds 3-53 KB per
  file (37 KB on average). `@diagrammo/dgmo-cli` gains the `subset-font`
  dependency. PNG, PDF and the library's `render()` are unchanged. Each
  embedded face keeps Inter's copyright notice and its SIL Open Font License
  in its name table. Not yet done: the app's SVG export, which still names
  Inter without embedding it.
- **CLI `--outline-text` writes an SVG's labels as paths (#1834).** For print
  and vector editors: every text element becomes filled outlines shaped from
  the same bundled Inter the PNG uses, so the file needs no font at all and
  carries no `@font-face`. The text can no longer be selected, searched or
  edited, and the file is rewritten in a simplified form: styles are resolved
  onto each element, and `<title>` and links are dropped. Emoji are dropped
  with a warning, as in a PNG. With PNG or PDF output the flag warns and does
  nothing.
- **CLI `--scale <n>` sets the PNG's pixel density (#1833).** PNG export was
  fixed at 2x; it is still the default. `--scale 3` turns a 1200x800 canvas
  into a 3600x2400 PNG, `--scale 1` into a 1200x800 one, and fractions work.
  The layout does not change. With an `.svg` output the flag warns and the
  SVG is unchanged. A scale whose image would pass 16384 x 16384 pixels exits
  1 naming the largest scale that fits, where `--scale 1e6` used to abort
  inside resvg with no message.
- **CLI `-o file.pdf` writes a PDF (#1833).** A `.pdf` output path used to
  get PNG bytes under a `.pdf` name. It is now a one-page PDF the size of the
  canvas at 96 dpi (a 1200x800 canvas is a 900x600 pt page), holding the
  diagram as one image at `--scale` pixels per canvas pixel (default 2), the
  same shape as the app's PDF export. A transparent theme warns and draws on
  the light background.
- **`highlight` on `scatter`, `slope` and `treemap` (#1829).** A scatter
  takes a point or a category name, a slope a series, and a treemap a node:
  naming a branch keeps everything inside it. The rest recedes at reduced
  opacity and keeps its colour, as on `bar`, `line` and `pie`.
- **`highlight` on `bar`, `line` and `pie` (#1829).** `highlight Nassau` (or
  a comma list) keeps the named categories, series or slices at full strength
  and recedes the rest at reduced opacity; a receded element keeps its colour.
  On a stacked or grouped bar a series name works too. Documented once, in the
  language reference's new §1.13, with the other chart types that take it.
- **Chart frame: `subtitle`, `source`, `footnote` and `byline` on every
  chart type.** A subtitle draws under the title; footnotes (repeatable), a
  `Source: …` line and a byline draw under the chart, in that order, in one
  type scale (title 20 > subtitle 15 > body 13 > footer 11). One shared
  component places them on every chart, following the title's alignment. A
  chart that sizes itself grows by the frame; at a size the caller sets, the
  drawing shrinks to make room. PERT's project summary line now sits in the
  frame's subtitle slot, in its type, and an authored `subtitle` replaces it
  (#1827).
  - **Breaking:** a lowercase `subtitle …`, `source …`, `footnote …` or
    `byline …` line starting in column 1 is now the directive in every chart
    type, not a data row, node, task or participant. Capitalise the name
    (`Source 12`, a node `Footnote`) to keep it as content.
  - **Breaking:** the footer note is spelled `footnote`, not `note`, in every
    chart type — the data charts' `note` directive (unreleased) is renamed
    with no alias. `note` stays the note-card element only.
  - **Breaking:** map's `caption` directive is removed with no alias; write
    `source …` or `footnote …` instead.
- **New chart type: `swot`.** A SWOT analysis in four fixed panels:
  strengths and weaknesses on top (internal), opportunities and threats
  below (external), whatever the source order. Each section is a keyword
  line (`strengths`, `weaknesses`, `opportunities`, `threats`) with an
  optional label and colour; items indent under it and take kanban-style
  metadata. `tag`, `active-tag`, `palette`, `x-label`, `y-label`,
  `no-axes` and `no-tint-items` are supported. A tagged row is tinted
  12% of its tag colour. Hovering a panel dims the other three, and a
  legend entry dims the items without its value. `parseSwot` and
  `renderSwot` are exported from `@diagrammo/dgmo/advanced`.
- **`interactiveFolds: false` draws the fold bar without the button.** A new
  option on `render()` and on the block renderer (`renderDgmoBlock` from
  `@diagrammo/dgmo/block`), default `true`. Pass `false` where a click on a
  fold toggle does nothing, such as a docs site that has not turned folding
  on. The SVG then has no toggle cue (pointer cursor, hover highlight, bar
  preview), and its toggles lose `role="button"`, `aria-expanded`, `tabindex`
  and an action-worded label ("Collapse note" reads "Note"). The collapse bar
  on a folded thing stays, with `data-line-number` and the `data-*-toggle`
  attributes. An SVG with no toggle is unchanged.
- **Every foldable chart type now takes a `collapsed` source marker.** Add the
  bare `collapsed` flag (or `collapsed: true`) to a sitemap page or
  `[Container]`, a boxes-and-lines `[Group]`, a timeline `[Lane]`, a
  journey-map or raci `[Phase]`, or the opening line of a multi-line sequence
  note. The thing then starts folded in every render path, with the collapse
  bar: the app, Obsidian, the docs sites, the CLI and every export. A pert
  `[group] collapsed` is now honoured by the export too. Each fold carries the
  full toggle markup (`data-line-number` names the marker's line). New exports
  seed a host's fold state from the source:
  `unionCollapsedSitemapNodes`, `collapsedBLGroupsFromSource`,
  `collapsedPertGroupIdsFromSource`, `collapsedJourneyPhasesFromSource`,
  `collapsedRaciPhasesFromSource` and `collapsedSequenceNoteLinesFromSource`.
  `applyNoteCollapsedMarkerAtLine` writes the note marker. c4 groups take no
  fold: c4 folds by drill level.

- **The four collapse-marker source edits are public exports.**
  `applyCollapsedMarker`, `applyCollapsedMarkerAtLine`,
  `applyGroupHeaderCollapsedMarkerAtLine` and
  `applyIndentedGroupCollapsedMarkerAtLine` add or remove the `collapsed`
  marker on one source line. A host that binds the static SVG's collapse
  toggles writes their result back to its document. They moved here from the
  desktop app so the Obsidian plugin can share them.

- `era` ends may name an element instead of a date, and the band follows it. In gantt an end names a task or a `[Group]` (`era Design -> Build Crunch orange`); in timeline it names an event or a `[Lane]`. A named start takes the element's start and a named end its end; ends may mix with dates and `+offsets` (diagrammo/diagrammo#2373, diagrammo/diagrammo#2405).

- **`dgmo install gemini` and `dgmo install antigravity` set up Google's
  two CLIs.** Each adds a `dgmo` entry to the `mcpServers` key of its
  config — `~/.gemini/settings.json` for Gemini CLI (or
  `.gemini/settings.json` with `--scope project`),
  `~/.gemini/config/mcp_config.json` for Antigravity CLI — and keeps
  every other server and setting in the file. Both get the
  `dgmo-diagramming` skill in `~/.gemini/skills/`. A bare `dgmo install`
  detects them from those files or from `gemini` / `agy` on the PATH.

- **`dgmo install opencode` sets up OpenCode.** It adds a `dgmo` entry
  under `mcp` → `servers` in `~/.config/opencode/opencode.json` (or an
  existing `opencode.jsonc`; `./opencode.json` with `--scope project`),
  in the `{ "type": "local", "command": ["dgmo", "mcp"] }` shape OpenCode
  2.x writes itself, and keeps every other server and setting. A config
  that keeps its servers right under `mcp` (OpenCode 1.x's shape), or a
  new one when the installed OpenCode is 1.x, gets `mcp` → `dgmo` instead. The skill
  comes from the shared `~/.agents/skills/` copy, or OpenCode's own skills
  folder when the Codex plugin skips that copy. A config with comments is
  never rewritten: the install says what to add instead. A bare
  `dgmo install` detects OpenCode from `~/.config/opencode` or `opencode`
  on the PATH.

- `dgmo install` writes the skill to the shared `~/.agents/skills/dgmo-diagramming/` folder, read by Gemini CLI, OpenCode, Amp, Goose and others. A new `agents` target writes only that copy. It is skipped while the Diagrammo Codex plugin is enabled, so Codex lists the skill once.

- `marker` may name an element instead of a date and follows it: a task or `[Group]` in gantt, an event or `[Lane]` in timeline. It sits at the element's start (diagrammo/diagrammo#2407).

- bracket: hovering a match keeps every match that fed it (back to round 1), its path to the final and the wires between them lit, and fades the rest; hovering the final lights the whole bracket. Works in embeds through the baked hover CSS, with its own cap `MAX_LINEAGE_GROUPS` so a 128-entrant bracket keeps it (diagrammo/diagrammo#2425).

- countdown: hovering any band cell, on every tier, outlines it, lifts its row label, and names it on a readout line above the band ("2031 · 5 years away"; the now cell says "now", the target cell says the countdown's title, a clock gauge says its live value). Static exports draw unchanged.

- Journey map: a step limit (`JOURNEY_MAX_STEPS`, counted across all phases). Past it the map draws the first steps in source order, a phase cut mid-way keeps its header, and an error (`E_JOURNEY_TOO_MANY_STEPS`) names the count on the first step not drawn.

- **sankey** — a column holds at most `MAX_SANKEY_NODES_PER_COLUMN` (50) nodes. Past it the first 50 are drawn and the error `E_SANKEY_TOO_MANY_NODES` on the first link over the limit names the count and suggests grouping small targets (#2462).

- **Whiteboard notes draw simple markdown.** In a sticky note, `**bold**`
  and `*italic*` / `_italic_` draw styled with the markers hidden, and a
  line starting `- `, `• ` or `1. ` is a list item whose wrapped lines hang
  under its text. The fit measures the drawn text, so a note still shrinks,
  wraps and cuts with `…` inside its card. `fitWhiteboardNote` (from
  `@diagrammo/dgmo/advanced`) returns the styled lines for other surfaces.
  Notes with no markdown draw as before.

- `W_NOTES_TALLER_THAN_CHART`: warns when a faceted line chart's notes list is taller than the chart above it.

- A misspelled keyword now warns on its line with a did-you-mean, instead of being read silently as a name or dropped (diagrammo/diagrammo#2503). Four new warning codes: `W_UNKNOWN_DIRECTIVE` (`direction-xx` in org, `generatons` in family, `[interfce]` and `B extend A` in class, `mrege feature` and `chery-pick` in version-control), `W_DIRECTIVE_AFTER_CONTENT` (an org setting below the first node), `W_UNCLOSED_BRACKET` (an org `[` with no `]`) and `W_UNRECOGNIZED_LINE` (a sankey link with a wrong arrow such as `=>`, which used to vanish, and an arrow-shaped state such as `=>` or `-x-`). Wordcloud warns on `max 0` and an unknown `rotate` value; tech-radar's unrecognized-line warning gains a did-you-mean and now also fires for a misspelled `rings` line.

- `$…$` math in any text on any chart type — labels, notes, descriptions, titles — draws as plain Unicode: `$O(10^4)$` → O(10⁴), `$x_2 \times y$` → x₂ × y, Greek letters, relations and arrows. Dollar amounts stay money. A span with no plain-text form (`\frac`, a `q` superscript) is drawn as typed with warning `W_MATH_UNSUPPORTED`. New export `rewriteMathText` for hosts that call the per-type renderers (diagrammo/diagrammo#2527).

### Changed

- **Sitemap: hovering a card lights the card, every edge touching it and every
  card at the other end, in or out** (#2312). A section or the root also
  lights the pages under it; the rest dims. Each card carries the list in
  `data-neighbors`, and the exported SVG's baked hover CSS dims by it too.
- **Sitemap: cards no longer show a chip for the active colour group**
  (#2312). The card colour already shows that value, so the legend's eye
  toggle is gone; `hide` in source still hides any group's chips.
- **Kanban: cards no longer show a chip for the swimlane group or the active
  colour group** (#2311). The lane and the card colour already show those
  values. The `compactMeta` render option and the `cm` view-state field are
  removed.
- **Bar and line: `facet N` sets the panels per row** (#2306). The count rides
  on the `facet` line; the separate `columns N` line no longer applies to bar
  and line charts. Bare `facet` still fits as many panels as the width holds.
  `columns` stays for block and heatmap.

- **treemap: `radial` is renamed `sunburst` (diagrammo/diagrammo#1857).**
  A breaking rename with no alias: `radial` is now an error
  (`E_TREEMAP_RADIAL_RENAMED`) whose message names `sunburst`. In
  `/advanced`, `renderTreemapRadial*`, `layoutTreemapRadial`, `RadialCell` and
  `RadialLayoutResult` are now `renderTreemapSunburst*`,
  `layoutTreemapSunburst`, `SunburstCell` and `SunburstLayoutResult`;
  `TreemapOptions.radial` is `sunburst`, and the SVG class
  `dgmo-treemap-radial` is `dgmo-treemap-sunburst`.

- **One line per axis (decision #60, diagrammo/diagrammo#2115).** `x-axis`,
  `y-axis` and `y-right-axis` take an axis's title, range and scale on one
  line, every part optional: `y-axis Range (yards) 0.1..100,000 log`,
  `y-axis 0..`, `y-axis log`. They replace `x-label`, `y-label`,
  `y-right-label`, `x-min`, `x-max`, `y-min`, `y-max`, `x-scale`, `y-scale`
  and the function chart's `x 0 to 250` (now `x-axis 0..250`); each old form
  is an error (`E_AXIS_OLD_DIRECTIVE`) naming the line to write. Quadrant and
  SWOT end labels move to `x-axis Low, High`. The dual-axis line's series
  headers become `y-axis` / `y-right-axis` and the right axis now takes its
  own range and scale.

- **A `note`, a `highlight` and a category `marker` sit indented under the row
  they belong to (diagrammo/diagrammo#2078, diagrammo/diagrammo#2080).** On
  bar, line, pie, scatter and slope the row above names the datum, so the line
  no longer repeats it: `Nassau 1100` then `  note Record haul`, or
  `  highlight`. A line's series and a stack or group bar's series take their
  `highlight` under the name in the indented series block; a scatter group
  under its `[Group]` header; a line's series band under its `band` line. A
  note on a row of several series starts with the series (`note APAC …`); on
  slope with the period (`note 2025 …`). Under a numeric category a `marker`
  needs no `x`. The chart-level `note <datum>`, `highlight <name>` and
  category `marker` on these charts warn and show the indented form; nothing
  else changes for the other chart types. Per-export `--highlight` still
  names elements and replaces the indented lines.
- **The advanced types' overlay doc comment lists every overlay** — `mean`,
  `median`, `target`, `trend`, `moving-average`, `extremes`, `pareto`.
- **goal: `now` is renamed `actual` (#1973).** `now` is an error that names
  `actual`. `ParsedGoal` now carries `measures` (one entry for a single goal)
  instead of top-level `now` / `target` / `hasTarget` / `color`.

- **Boxes-and-lines groups nest four deep (#1840).** The cap was two, too
  shallow for account → VPC → subnet → service; a third `[Group]` was dropped
  with a warning. Groups now nest to depth 4, and a fifth level is refused
  with the same warning.

- **`--width` with `--height` comes back exactly that size (#1833).** A
  chart type that lays out onto the canvas — pie, polar area, radar, funnel,
  venn, chord and the radial treemap — was trimmed to its content and scaled
  back up, so only one side matched: `--width 1000 --height 600` gave a pie
  978x600 and a venn 518x600. With both sides asked for, `render()` now keeps
  that canvas, in SVG, PNG and PDF alike. The data charts already did; chart
  types that size themselves from their content (flowchart, org, sequence,
  map and others) are unchanged.
- **`wordcloud` draws every word in one hue (#1931).** Words took the next
  palette colour each, so the hues encoded nothing; size already carries the
  weight. Every word is now the palette's primary, the same default a
  single-series `bar` takes. Gallery `wordcloud` re-baselined.
- **A single-series bar chart draws in one hue.** Every bar used to take the
  next palette colour, so the hues meant nothing and the first bar was red
  whatever its value. Positive bars now take the palette's primary and
  negative bars its red, the diverging hue. A row's own colour, the chart's
  `color` directive and a lone series' colour still win; multi-series bars
  keep one hue per series (#1829).
- **A static render draws its legend as a plain key.** The CLI, `render()`,
  exports and embeds no longer draw the app's interactive legend: no group
  pill, no capsule behind it, no swimlane or eye switch, and no inactive
  group pills. The key is the group's name as a caption, then a swatch and
  the full label per entry, wrapped onto as many rows as it needs — never
  truncated with an ellipsis and never cut to "+N more". A data chart's series
  key has no caption. `render()` now renders with `exportMode` on, as the
  app's export always has. The app's live preview is unchanged.
- **`dgmo install codex` installs the Diagrammo Codex plugin.** It adds the
  `diagrammo/skills` marketplace and installs `diagrammo@diagrammo` — the dgmo
  MCP server and the `dgmo-diagramming` skill in one package — then removes
  the `~/.codex/skills/dgmo-diagramming` copy and `[mcp_servers.dgmo]` entry
  an earlier install wrote. The copied skill never updated, so it kept
  offering chart types dgmo had moved past. Update the plugin with
  `codex plugin marketplace upgrade diagrammo`. `--scope project`, or a Codex
  without `codex plugin`, keeps the file copy.

- **Node notes, org/sitemap containers and the flowchart/state title each
  have one drawer.** Output is byte-identical. Five renderers call
  `renderNodeNote`, org and sitemap call `renderContainerCard`, and
  flowchart and state share `renderGraphTitle`.
- **Sequence participant shapes are drawn from data by one drawer.** Output
  is byte-identical. The cylinder cap sizes are now the shared constants
  `SEQUENCE_CYLINDER_RY` and `SEQUENCE_QUEUE_CAP` in `shape-caps.ts`.
- **A raci phase's toggle is `data-group-toggle`, not `data-section-toggle`.**
  It now matches every other group fold.
- **`applyCollapsedMarker` treats only a `key:` after the label as metadata.**
  Given the parsed label of `Products blue`, it now writes
  `Products blue collapsed: true`. It used to write
  `Products blue, collapsed: true`, which parsed as a page named
  `Products blue,`.

- **`else <label>` in a sequence diagram now parses as `else if <label>`.**
  It was an error, and agents kept writing it even with the language
  reference in context. With no open `if` at that indent it is still an error.
  `else if` with no condition now says so.

- **Changelog entries are fragments in `changelog.d/`
  (diagrammo/diagrammo#2340).** Each change adds one file; the release folds
  them into `CHANGELOG.md` under the new version and deletes them, so two
  landings on the same day no longer conflict on `CHANGELOG.md`.

- Line charts: the high and low points use the same open ring as every other point; their value label marks them. The filled dot read as an unexplained second kind of point.

- Codex without the plugin now gets its skill from `~/.agents/skills`, and the old `~/.codex/skills/dgmo-diagramming` copy is removed, because Codex reads both folders and listed the skill twice.

- Language reference: the two-colour heat and `region-heat` ramps are documented as a straight fade, and the flowchart node-colour bullet says colour comes from the shape.

- line: a note is a quiet callout — a small dot in the series colour, a grey hairline leader ending in a tick, and a bold headline over a muted description. The text splits at its first `·`, else its first colon followed by a space; text with neither is all headline. A callout with no room for two rows sets them on one. Placement, the crossing fix and the numbered key are unchanged; bar captions, scatter and slope notes keep their form (diagrammo/diagrammo#2385).

- AI authoring guidance: comments in generated DGMO stay under 40 characters per line, so a longer note breaks across several `//` lines (diagrammo/diagrammo#2387).

- `dgmo put`, the MCP `put_space_diagram` tool and `scripts/space-put.sh` no longer list the whole space before each write: the folder path goes to the Cloud, which resolves it. A write in a large space read ~1,190 database rows first; a 975-file agent batch spent the Cloud's whole daily read budget (diagrammo/diagrammo#2414). `dgmo get --id` reads the folder list only. Every space call now names itself as `x-diagrammo-client: dgmo/<version>`.

- Arc diagrams with more than 50 nodes no longer draw node labels, which piled into an unreadable smear under the spine. Hovering a node shows its label and its neighbours' labels; moving off hides them. A static export (PNG, SVG) shows none. Diagrams of 50 nodes or fewer draw exactly as before.

- bar: a chart draws at most `BAR_MAX_CATEGORIES` categories. Past it, the first that many are drawn and the error `E_BAR_TOO_MANY_CATEGORIES` names the count, on the first category left out (diagrammo/diagrammo#2419).

- Tag legends show only the values something in the diagram uses; a group with no used value draws no pill. Newly applied to body, family, event-line, cycle, journey map, kanban, SWOT, ER, state, boxes-and-lines, ownership, PERT, sequence, C4, infra, calendar, map, bracket and timeline (gantt, org, sitemap, mindmap, treemap, block and whiteboard already did). One shared rule, `keepUsedTagValues` (diagrammo/diagrammo#2422).

- boxplot: a chart draws at most `BOXPLOT_MAX_GROUPS` groups. Past it, the first that many are drawn and the error `E_BOXPLOT_TOO_MANY_GROUPS` names the count, on the first group left out (diagrammo/diagrammo#2424).
- boxplot: crowded group names rotate and thin through the shared category-label planner instead of overprinting; `n` lines move to the hover when they do not fit. Hovering a box, its whiskers or an outlier prints the group's full name on the axis (diagrammo/diagrammo#2424).

- Cycle: a cycle draws at most `CYCLE_MAX_STEPS` steps (the ring filled at the 15° least arc a step keeps). Past it nothing is drawn, and the error `E_CYCLE_TOO_MANY_STEPS` on the first step past the limit names the count. A cycle cut short would not close, so no partial ring is drawn.

- `CycleLayoutNode` gains `labelLines`, the step name as drawn.

- dot: a chart draws at most `DOT_MAX_ROWS` rows. Past it, the first that many are drawn and the error `E_DOT_TOO_MANY_ROWS` names the count, on the first row left out (diagrammo/diagrammo#2432).
- dot: crowded row names drop to one line, then thin, instead of overprinting; `gap` values move to the hover when rows are thinner than a line. Hovering a row's dots, connector or name bolds the name, prints its values and fades the other rows (diagrammo/diagrammo#2432).

- **event-line** draws at most `EVENT_LINE_MAX_EVENTS` (50) events. Past it the first 50 in date order are drawn and an error (`E_EVENT_LINE_TOO_MANY_EVENTS`) names the count and the date the chart stops at, so a 300-event chart no longer shrinks to an unreadable strip (diagrammo/diagrammo#2434).

- funnel: a chart draws at most `FUNNEL_MAX_STAGES` stages. Past it, the first that many are drawn and the error `E_FUNNEL_TOO_MANY_STAGES` names the count, on the first stage left out. Side labels never overlap: when bands are thinner than a label line, a column spreads out and joins each label to its band with a leader line. Hovering a stage lights its name, value and percentage, and hovering any of those lights its stage (diagrammo/diagrammo#2439).

- A goal draws at most 20 bar measures, or 8 thermometer or gauge measures
  (`GOAL_MAX_MEASURES`, `GOAL_MAX_CELLS`). Past the limit, the first that many
  are drawn and an error names the count.

- Pie: a pie (and its waffle) draws at most 12 slices (`MAX_PIE_SLICES`). Past that the 11 largest keep their order and the rest fold into one trailing "Other" slice, with the warning `W_PIE_TOO_MANY_SLICES`. A 200-row paste no longer draws a fan of hairline wedges. (diagrammo/diagrammo#2456)

- polar-area: a chart draws at most `MAX_POLAR_AREA_WEDGES` wedges. Past it, the first that many are drawn and the error `E_POLAR_AREA_TOO_MANY_WEDGES` names the count, on the first wedge left out, and suggests a bar chart for a long category list. 200 wedges no longer overprint every label in one unreadable ring (diagrammo/diagrammo#2457).

- slope: a chart draws at most `MAX_SLOPE_ROWS` rows (`src/slope/limits.ts`), the most whose end labels all stack inside the plot at the readable floor. Past it, the first that many are drawn and the error `E_SLOPE_TOO_MANY_ROWS` names the count, on the first row left out, and suggests marking a few rows with `highlight` or using a line chart. The end-label font now steps down no further than the shared readable floor (`MIN_READABLE_TYPE_PX`) instead of 7px. 300 rows no longer tangle into an unreadable mass with labels past the canvas edges (diagrammo/diagrammo#2465).

- line: a faceted chart's notes no longer touch any plot. Each note is a numbered tick under its panel's x axis, joined to its date by a hairline, numbered across the chart in the series colour; the text goes to one notes list under the grid, above the chart `footnote`, replacing the per-panel keys. Every panel is the same height; the grid makes room for the list within the canvas. Lines indented under a `note` are its body, laid out like a `footnote` and drawn in full. Hovering a tick shows a dashed rule, a ring on the point and the note (CSS inside the SVG); static exports draw the same layout without hover (diagrammo/diagrammo#2491).

- Org charts draw at most 13 reports under one parent or in one container and 50 people in all; past either limit the rest are left out and one error on the first line left out says how many, so a 250-report chart no longer draws a 42,000 px canvas (diagrammo/diagrammo#2504).
- Tech radars draw at most 5 blips in one ring of one quadrant and 80 in all; past either limit the rest are left out with one error, so the legend no longer shrinks the radar to a stub or runs off the export (diagrammo/diagrammo#2504).

- A diagram with only its chart-type line now behaves the same in every chart type: it reports one `E_EMPTY_DIAGRAM` error naming what is missing ("No links found", "No tasks found"), draws the error card, and the CLI exits 1. Before, some types exited 1 with no reason, some wrote a blank image, and some drew the card but exited 0. `live-link` and `whiteboard` are exempt, as before.

- **map:** the bundled city list now holds every national and first-level regional capital in any country, at any size, so `poi Innsbruck`, `poi Salzburg`, `poi Bern` and `poi Vaduz` resolve (diagrammo/diagrammo#2531). The list grows from about 2,000 to about 5,300 cities. A small capital never takes a bundled airport code (`MAN` stays Manchester), and the basemap's orientation dots still show only the larger cities. City data is refreshed from GeoNames: `Wellington` now resolves to New Zealand's capital and `Georgetown` to Guyana's on a world map; `Antwerpen` keeps working as an alias for the renamed `Antwerp`.

- **Arc chord: groups are set apart on the ring and named outside it** (diagrammo/diagrammo#2543, replacing the curved names of diagrammo/diagrammo#2529). A wider gap separates each `[Group]`, its segments take the full group colour, and a bracket in that colour spans its nodes outside every node label, with the group name beyond it as straight bold text. A long name wraps onto two lines; the ring shrinks so every bracket and name fits. Hovering the name or bracket highlights the group's nodes and ribbons. A chord diagram without groups is unchanged.

### Fixed

- **C4: metadata rows fit their cards** (#2360). Component cards now show
  metadata rows, as the guide says. A container or component drawn as an
  external is sized for its rows. A queue card keeps its name, description and
  rows clear of both end curves, and is one cap width wider.
- **Export: a German (`locale de-DE`) chart exports to PNG again
  (diagrammo/diagrammo#2293).** The number formatter's no-break space was
  serialised as `&nbsp;`, which strict XML rejects; it is now written as
  `&#160;`.
- **`format compact`: a small value keeps its own unit instead of printing as
  `0B` (diagrammo/diagrammo#2294).** The chart still shares one unit, but a value
  that unit would round to zero, or lose more than a quarter of, takes its own:
  `3M` beside `20B`.
- **Boxes-and-lines: an edge into a box under a group title no longer runs
  through the title (diagrammo/diagrammo#2299).** The edge's final drop moves
  sideways to clear the title text, still landing on the box. It was likeliest
  with per-group direction, where a single-column group centres its box under
  the title.
- **Calendar: upright `layout months` over New Year no longer overlaps its
  month headers (diagrammo/diagrammo#2298).** The year now sits on a second
  line under the month name, so "Dec 2026" and "Jan 2027" no longer collide.
- **Calendar: an event-only calendar no longer shows a "Not logged" legend pill
  (diagrammo/diagrammo#2297).** The blank-day entry now appears in a tag
  group's legend only when some day carries that tag.
- **Calendar: a test pins that an export shows only the open group's legend key
  (diagrammo/diagrammo#2296).** A calendar with a `heat` group and a `tag` group
  exports one key by design, and `active-tag` picks which. No renderer change.

- **Waterfall and dot state a word unit once, on the value-axis title
  (diagrammo/diagrammo#2295).** `unit pp` no longer prints `pp` on every tick
  and value label; a symbol unit (`%`) still stays on every number.
- **completion: `tag` stays a metadata key for gantt and infra
  (diagrammo/diagrammo#2290).** Tag entries before the data zone get their
  alias completions again.

- **state: end transitions no longer loop around the whole diagram
  (diagrammo/diagrammo#1891).** `[*]` written as a transition target is now
  its own final state, drawn as a ringed bullseye (UML) and placed by the
  layout after the last state; `[*]` as a source stays the filled start dot.
  One node used to serve both, so every `X -> [*]` was a back edge to the
  first rank. Arrivals into a start or final circle now spread around it
  rather than per box side, and a state export holds text at the 7px floor
  as the flowchart does (#1688).

- **boxes-and-lines, block: a long word wraps instead of ending in "…"
  (diagrammo/diagrammo#2172).** A boxes-and-lines box without a description now
  widens to its widest label word, up to the width of a described box; a word
  wider than that shrinks the font and then breaks at a character, and "…" now
  marks only a label with more lines than the box holds. A block leaf,
  collapsed container or container header wraps onto as many lines as its
  label needs and grows to hold them, instead of cutting the label at the
  cell's width (a span-6 band stopped at about 100 characters).

- **swimlane, heatmap, boxes-and-lines, polar-area, pert, treemap, bar, line,
  er, event-line: nothing rises into the title gap any more
  (diagrammo/diagrammo#2117).** Outside the gallery, ten chart types still put
  ink above the body band or closer than the legend gap: top-down swimlane
  lanes, a heatmap's rotated column labels, a boxes-and-lines note above its
  box or an edge arcing over the top row, a pert or er edge label on an edge
  along the top row, a treemap's 72px names, the first name of a long
  horizontal bar chart, a y-axis title longer than its plot (now ended in `…`
  with the full title on hover), and event-line dots with every card below
  the spine. Each now reserves that ink. The export fit measures an arc by
  the span it sweeps, not its whole circle, so a polar-area export is no
  longer padded for a circle it never draws. The title-gap test now also
  walks `stress/`. Sequence at the maximum `stroke-weight` is left: the theme
  thickens strokes after layout, so the renderer cannot reserve them.

- **line, area: point values and the mean / median / target labels keep off
  the lines (diagrammo/diagrammo#2106).** Point values knew only the point
  dots, so a value printed over the series line on a steep climb and over a
  mean or median line it sat next to; the overlay end labels avoided only
  each other, so "mean 441" printed over the last point. The series lines and
  every overlay line (mean, median, target, trend, moving average) are now
  obstacles: a point value also tries the four diagonals, and is dropped to
  hover when no spot is clear; an overlay label tries the other side of its
  line, then a step farther off, before falling back to being pushed apart.

- **line: hovering a legend entry on a chart with an uncertainty band now
  emphasises it (diagrammo/diagrammo#2099).** With one line and one band the
  legend hover did nothing. Hovering the line now recedes the band, hovering
  the band recedes the line, and leaving restores both.

- **A word unit is stated once, on the value-axis title, not after every
  number (diagrammo/diagrammo#2088).** `unit votes` used to print `100 votes`
  on every tick and bar label, crowding and clipping them. On bar, line,
  scatter, function, boxplot and histogram, a unit that starts with a letter
  now leaves the ticks and labels bare and goes on the value-axis title:
  `Crew votes` stays as written, `Crew` becomes `Crew (votes)`, no title
  becomes `Votes`. Symbol units (`%`, `°`) and axis-less charts are unchanged;
  the generated description keeps `40 votes`.

- **treemap: the heat legend shows the diverging ramp's neutral midpoint
  (diagrammo/diagrammo#1991).** For heat data that crosses zero, the cells run
  red · neutral · green with the neutral at 0, but the legend bar faded red
  straight to green. The bar now draws the ramp's own stops, with the neutral
  at 0's place along it. A `heat` line naming two colours gets its
  neutral midpoint too. A one-sign ramp is unchanged.
- **map: a basemap name no longer sits inside the legend
  (diagrammo/diagrammo#1990).** Country and water names were checked against
  the legend with a box centred on their baseline, so a large name such as
  "Canada" could pass while its letters rose into the legend. The box now
  covers the letters; the name moves to its next spot, or is dropped.
- **bar: notes too crowded for captions become numbered marks with a key.**
  When any bar note finds no clear spot, every note becomes a small numbered
  disc at its bar's end and the text moves to a key under the chart.
- **A crowded bar's note wraps to the bar's width, down to one word
  (diagrammo/diagrammo#2136).** The 64px floor on the caption wrap is now 24px.
- **A line, scatter or slope note's leader keeps off data lines, points and
  other leaders**, not only its text. It falls back to the old rule only when
  no clear spot exists.
- **calendar-heatmap tag mode:** a tag group may come after its entries, a
  declared tag value wins over a number, and an empty day draws as an outlined
  cell so a gray tag reads apart from "Not logged".
- **boxplot:** the top tick sits on the plot's top edge, and the canvas is the
  exact requested size.

- **bar: a note stands above its column, and annotation text is never behind
  a bar (diagrammo/diagrammo#2078).** A note on a column sits over the bar and
  its value label, with room reserved above the plot when the bar is tall,
  instead of ringing the bar's top and running its leader across it; past a
  horizontal bar's end it stands to the right. A `band`'s label moves to a
  clear spot in the band and is drawn over the data with a halo, on every
  chart that takes `band`; an `era`'s title on bar is drawn over the bars.
- **A note keeps its bar through `sort` and the other settle steps.** Notes
  had been resolved to category positions before the bars were reordered.

- **flowchart: a retry loop no longer runs along the edge it returns on
  (diagrammo/diagrammo#2034).** A back edge between nodes in adjacent ranks, such as
  `<OK?> -no-> [Pay]` after `[Pay] -> <OK?>`, now leaves the lower node's side
  and returns as an elbow beside the column (below the row under
  `direction-lr`), with its label on the elbow's leg. It was drawn a few pixels
  from the forward edge, crossing it, with the label between the two. The
  elbow is kept only where no other node is in its way and it adds no
  crossing; back edges that skip ranks keep dagre's route. Gallery fixture
  `flowchart-retry`.

- **mindmap: a long label wraps instead of ending in "…"
  (diagrammo/diagrammo#1843).** A label
  that did not fit three lines at the smallest type was cut with an ellipsis,
  so a 79-character leaf lost its last words. Past three lines the node now
  grows taller, up to eight lines — enough for 80 characters of the widest
  Latin glyph in the narrowest node — and a word wider than the node breaks
  between characters. Only a label longer than that is still cut, with its
  full text in the tooltip. Descriptions keep their two-line cap.

- **infra: split paths that rejoin no longer make compute exponential
  (diagrammo/diagrammo#2026).** Each split that reconverged downstream doubled
  the latency-path list, so a chain of twenty diamonds took about a second and
  a few more never finished. Paths with the same latency, uptime and availability
  now fold into one weighted entry; percentiles and averages are unchanged.

- **A day-scale date axis starting on the 1st of a month drew no ticks.**
  Since the date tick density change (#1830), a gantt, timeline or dated line
  chart spanning up to about three months and starting on the 1st came back
  with an empty axis: the day before the 1st was computed as 31 December of
  the same year instead of the year before, so ticks started a year late.

- **A node or tag value named after a chart type no longer breaks the diagram (#1942).**
  In boxes-and-lines, org, mindmap, kanban and journey-map, a `Family`,
  `Kanban` or `Timeline` line near the top was read as a second chart
  declaration and failed with `Expected chart type ..., got "family"`. Only
  the first content line is the declaration now.

- **A large state, flowchart, class or ER diagram no longer stalls in the
  layout search.** Past 80 nodes plus edges the plain layout is drawn as is,
  without trying and scoring alternative placements, whose crossing count grew
  with the square of the diagram. Smaller diagrams keep the layout they had.
- **State and flowchart curves go around groups they do not belong to.** An
  edge between two states outside a group no longer cuts through that group's
  box: the layout search now counts such passes against a placement, and an
  edge no placement can keep clear is bent around the box's nearest side. In
  the published ship-battle state example, the Combat edges into Losses no
  longer run through Aftermath. This is the first part of the spline-routing
  work (diagrammo/diagrammo#1839).

- **A sankey node or scatter category named `constructor` no longer crashes
  the render.** Node and category colours were kept in a plain object, so a
  name such as `constructor`, `toString` or `__proto__` read an inherited
  member instead of falling back to the palette, and `mix()` threw. The maps
  now have no prototype.
- **Unfolding removes an indented `collapsed: true` line.** `foldAtLine`
  edited only the folded line itself, so in org, sitemap and infra an
  indented marker under a node or `[group]` survived the unfold click and the
  thing stayed folded. Only the immediate child line is removed, never a
  nested node's own marker.
- **An org `[Team]` header takes the bare `collapsed` flag.** A header
  written `[Gun Deck] collapsed` now folds the team, as it does in sitemap and
  c4. A person's line stays colon-form only, since a trailing word could be
  part of a name.
- **The fold cue no longer leaks between diagrams on one page.** The cue's
  `<style>` applied to the whole page, so a dark and a light diagram shared
  the last one's hover step. Its rules are now scoped to
  `[data-dgmo-cue="light"|"dark"]`, which `render()` sets on the SVG root. A
  host inserting `toggleCueCss()` itself sets that attribute (exported as
  `TOGGLE_CUE_ATTR` from `@diagrammo/dgmo/advanced`) on the diagram's
  container.
- **The editor colours a chart-specific keyword only in its own chart type.**
  A word like `roles` (raci) or `hours` (clock) was coloured as a keyword in
  every diagram, so a kanban card reading "Review the roles model" showed one
  word in keyword colour. The highlighter now reads the chart type from the
  first line. A diagram whose first line names no chart type is coloured as
  before.

- **A kanban card holds its title in Arabic and at any length.** Arabic text
  is now measured at the width it draws, so a card sized from it no longer
  lets the title run past its edge. A title longer than the card's limit
  ends in `…`, with the full text in its tooltip, instead of widening the
  whole column.

- **Boxes-and-lines: a group's unlinked boxes leave no holes in its grid
  (diagrammo/diagrammo#2062).** A box with no lines now fills the first free
  cell of its group, line by line, so empty cells come only at the end of a
  line and the frame shrinks to fit. A cell an arrow runs through stays
  empty.
- **Boxes-and-lines: sibling group frames line up
  (diagrammo/diagrammo#2062).** A top-level group whose frame shares no side
  with any other now slides across the flow, with everything in it, until its
  top or bottom (left or right under `direction TB`) meets another frame's.
  A move is kept only when it adds no crossing, overlap, box an arrow runs
  through, or unplaced label. Folding or unfolding a group still moves
  nothing.
- **Boxes-and-lines: folding a group no longer leaves an arrow through a box
  (diagrammo/diagrammo#2062).** When a fold keeps every box in place, an
  arrow that now runs through a box bends round it, one arrow at a time.
  A bend is kept when it clears more than it costs, a line through a box
  counting as two crossings, and never when it cuts across another group.

- Step lines: value labels keep off the risers and treads as drawn, so a label no longer sits on another series' step (diagrammo/diagrammo#2369).
- Line charts: an extreme the line ends on is printed once, as the latest value, not a second time with a leader.

- Journey map: in static renders (CLI, PNG, docs) a scored step's `thought:` now appears only in its bubble above the face, not again in the step card. Interactive renders keep it on the card. (diagrammo/diagrammo#2371)

- gantt: a malformed `era` line says what an era takes, instead of reporting it as a task missing a duration.
- gantt: an impossible date (`2026-02-30`) in an era, marker or holiday is an error instead of rolling into the next month.
- gantt: a lone color word after an era's dates (`era 2026-01-30 -> 2026-02-20 blue`) colors the band instead of becoming its label.
- gantt: a task-named era that ends before it starts warns instead of silently drawing nothing.

- tech-radar: a ring declared `Full Sail as f` now resolves `ring: f`; `alias` and `aka` still work.
- gantt: a plan that ends exactly on a sprint boundary no longer draws an empty sprint after it (a milestone on the boundary still gets its sprint).
- metadata: a comma-separated segment with no `key:` (`label: Paris, France, size: 5`) is dropped with a `W_UNKEYED_METADATA_SEGMENT` warning that names it and says to quote the value, and the pairs after it still apply.
- treemap, icicle, sunburst: an untagged parent takes the neutral fill instead of the tag group's first entry.
- sequence: a note just before a `==` section pushes the divider down, so the gap below the divider is the same with or without the note.

- A line chart's note leaders no longer cross each other, another note's text
  or a high/low value label. A note boxed in by notes placed before it is
  placed earlier, and a leader may cross the data line before it crosses
  another note.

- Gantt: two copies of the same chart on one page (a light and a dark render, two embeds) no longer paint with each other's gradients and clip paths. Every `id` a gantt defines now carries a per-render scope, so an uncertain task's fade always uses its own theme's colours.

- Map: a region name's leader line no longer crosses a route leg. A subject region whose centroid sits under a route now slides its name to open ground inside its own shape first, so North Carolina on a Carolina-coast route reads in place instead of leadering across the route. (diagrammo/diagrammo#2389)

- Arc diagrams: a long node label stays inside the canvas in both layouts. It wraps onto up to three lines first, as many as the node's slot holds side by side, and the last line is cut with `…` only when wrapping is not enough; the node then carries its full name in `data-full-text` and shows it while hovered. A rotated label's reach is capped at a third of the plot and at the room left of its own dot, and a preview whose labels reach past the container's height is scaled down to fit instead of running off the bottom (diagrammo/diagrammo#2417).

- arc `layout chord`: labels of thin segments no longer overprint. Crowded labels move to a column beside the ring with a dotted leader back to their segment; uncrowded labels stay in place (diagrammo/diagrammo#2418).

- Body chart: a tag legend that wraps onto several rows no longer runs into the figures' heads. The band under the title now grows to the legend's drawn height.
- Body chart, front and back views: a label column taller than the figures no longer hangs below them. The figures and the column are centred on one midline.

- Body chart: a long title, part name or note no longer runs off the canvas. The title wraps to two lines, names to two and notes to three, then cut with `…`; a cut piece keeps its full text in `data-full-text`. The label column grows to hold wrapped notes (#2421).
- Legends (every chart): a group name wider than half the legend is cut with `…`, and an export key's entry wider than a whole row is cut to the row instead of running to its natural width. A legend moved onto an inset drawing is held inside the canvas (#2421).

- Boxes-and-lines: a long group name no longer runs outside its group box and off the canvas. It wraps to the box's width (up to three lines), and only the last line is cut with `…`. The group's contents move down to make room for the extra lines. The full name stays in the group's hover title and `data-full-text`. Short names draw exactly as before (diagrammo/diagrammo#2423).

- C4: a long element name wraps inside its card (at most 3 lines, then `…`) and the card grows to hold it; a long relationship label wraps to 200px (at most 3 lines, then `…`) on a knockout that fits it; a long title wraps to 2 lines, then `…`. Cut text keeps its full words in `data-full-text`. Short labels draw as before (diagrammo/diagrammo#2426).

- Calendar: a long title, tag value or summary no longer widens the canvas, so the whole chart no longer shrinks. The canvas takes the grid's width; the title wraps to at most three lines and the summary to two, then each ends in `…`; a legend value wider than the grid is cut with `…`. A cut title or summary keeps its full text in `data-full-text` (#2427).

- Cycle: the whole drawing stays on the canvas. The renderer measures what it drew (ring, arrowheads, nodes, step numbers, edge labels) and lays the ring out again in a smaller box while any of it leaves the canvas, so uneven span weights with a tag legend and `autonumber` no longer run the ring off the bottom. The edge-label fit no longer grows the ring.

- Cycle: long text stays inside its shape. A step name too wide for the widest box (or a circle) wraps to at most `STEP_LABEL_MAX_LINES` lines and the header strip grows to hold them; a description stops at `DESC_MAX_LINES` lines; the `center` text wraps inside the ring's clearance at its smallest font. The last line that cannot fit ends in `…`, and a cut step or centre text keeps its full words in `data-full-text` for hover and screen readers. Short names draw exactly as before.

- dot: long series names wrap to two lines within an even share of the plot, then end in `…`, instead of overprinting each other, the first row's name and the canvas edge. The strip above the first row grows to fit them, and a cut name keeps its full text in `data-full-text` (diagrammo/diagrammo#2433).

- A word longer than its line in a description body now breaks across lines (at `_`, `-` or camelCase first, else between characters) instead of running out of its card. This is the shared wrapper, so it applies to event-line, boxes-and-lines, countdown, pyramid, cycle, ring, sequence and diagram notes (diagrammo/diagrammo#2435).
- **event-line**: a description is capped at `DESC_MAX_LINES` lines per card, the last ending in `…` with the full text kept in `data-full-text`; a chart title wider than the canvas is cut with `…` instead of running off the edge (diagrammo/diagrammo#2435).

- flowchart, state: the canvas now holds every edge, arrowhead and edge label. In a dense graph, edges routed around the outside of the nodes no longer run off the canvas (diagrammo/diagrammo#2436).

- **function**: a function whose values grow past `FUNCTION_MAX_ABS_Y` (1e15) on the x range, such as `exp(1000*x)` on `0..10`, now raises an error (`E_FUNCTION_OVERFLOW`) on its line and is not drawn; the other functions still plot. With none left, the chart shows the error. A large but legal range prints compact tick labels (`10T`) instead of digits wider than the canvas (diagrammo/diagrammo#2437).

- A legend no longer runs into or off the right edge of the canvas. Rows wrap,
  and a long entry is cut with `…`, to the canvas less the frame's inset on
  both sides, and the frame never moves a legend past that inset edge. Seen on
  function, radar, scatter and treemap charts; the fix is in the shared legend,
  so every chart with a top legend gets it. A legend beside an inline title
  keeps its width.

- funnel: the chart no longer lies about small and zero stages. A stage's width is proportional to its value with no 14% floor; a zero stage has zero width, and a non-zero stage too thin to see is a 1–4px hairline that still keeps its order. A conversion of 0 after 0 shows `—`, never `NaN%`; an exact 0% shows `0%`; `<1%` is only for a share strictly between 0 and 1%. A non-zero value is never printed as `0` (diagrammo/diagrammo#2440).

- funnel: a long stage name no longer pushes the bands off the canvas. The name column and the value/percent column are each capped at `LABEL_COLUMN_MAX_SHARE` of the width; a label past the cap wraps (three lines for names, two on the right), then ends in `…`, and keeps its full text in `data-full-text`. The plot never gets narrower than a fixed minimum or centred outside the canvas; a canvas too narrow for it shows a short message instead of drawing nothing (diagrammo/diagrammo#2441).

- **gantt**: a gantt draws at most `GANTT_MAX_TASKS` (100) tasks, counted across all groups. Past it the first 100 tasks in source order are drawn at normal row height, with their groups; dependency arrows onto tasks not drawn are left out; and one error (`E_GANTT_TOO_MANY_TASKS`) on the first task not drawn names the count. Before, 300 tasks scaled the chart down to hairlines (diagrammo/diagrammo#2442).

- A goal's title and its readout no longer overprint or run off the canvas. The
  readout is measured first and its band name is cut with `…` to half the row;
  the title wraps in the room left (up to three lines, then `…`) and the bar
  moves down. When both are long, the readout takes its own line under the
  title. The same fit applies to the bullet rows, the thermometer and gauge
  faces, and their grids. A cut title or band name keeps its full text in
  `data-full-text`.

- A goal with many measures no longer cuts off the rows past the pane's
  bottom without a word. On screen the drawn goal scales to fit both the width
  and the height of the preview; an export stays fitted to its content.

- Heatmap: a heatmap draws at most 50 rows and 50 columns (`HEATMAP_MAX_ROWS`, `HEATMAP_MAX_COLS`); past either, the first ones are drawn and one error names the counts. Row and rotated column names thin to every k-th one instead of overprinting, and hovering a cell bolds its row and column names (showing a thinned or cut name in full), fades the others and draws a faint crosshair along its row and column.

- **infra**: an infra diagram draws at most `INFRA_MAX_NODES` (100) nodes, counting entry points and forward-referenced stubs. Past it nothing is drawn and one error (`E_INFRA_TOO_MANY_NODES`) on the first node past the limit names the count; a diagram with nodes dropped would misstate the system and its computed load. Before, a 200-node chain drew as one invisible hairline (diagrammo/diagrammo#2446).
- **infra**: a long thin layout (a chain longer than 4,000 px and at least 4× longer than it is deep) now wraps into bands like lines of text, so a 100-node chain draws about 3,300 × 2,000 px instead of 29,000 × 200. A wrap never splits a group; edges between bands route through the gap. Shorter layouts are unchanged (diagrammo/diagrammo#2446).

- Journey map: the curve area no longer runs into the phase panels when no step has an emotion caption. The layout now owns the area's bottom edge, and the panels sit a fixed gap (`CURVE_AREA_PANEL_GAP`) below it in every case.

- Line charts cap their x-axis names the way bar charts do: long names no
  longer run diagonally across most of the drawing and squeeze the plot into a
  corner (#2450). Names over the cap wrap to two lines, flat or rotated, and
  only what still does not fit ends in `…`.
- The same two-line wrap applies to every chart that caps rotated category
  names: bar charts on a long vertical axis and box plots' group names. Short
  names draw exactly as before.
- A cut category name keeps its whole text in `data-full-text` instead of an
  `<svg><title>` tooltip.

- Map: a region whose name fits inside its own shape is labelled there, clear of the POI that blocks its centroid, before a leader callout is tried — Texas under an Austin POI now reads in place instead of leadering off the Gulf coast. A callout leader no longer runs through a POI marker or the room beside it where the POI's label sits. (diagrammo/diagrammo#2451)

- **Map: long text stays on the canvas (diagrammo/diagrammo#2453).** The title
  and subtitle wrap to two lines at word breaks, then end in `…`; the legend
  and everything below the banner move down by the extra lines. POI and route
  labels are cut to 40% of the canvas width (between 120 and 320 px) and end
  in `…`, because every placement path lays them out as one line. Any cut
  text keeps the whole string in `data-full-text`.

- **mindmap**: a mindmap draws at most `MAX_MINDMAP_NODES` (100) nodes, the title root included. Past it the first 100 nodes in source order are drawn, and one error (`E_MINDMAP_TOO_MANY_NODES`) on the first node not drawn names the count and suggests collapsing branches or splitting the map. Before, 3,900 nodes scaled the map down to one hairline (diagrammo/diagrammo#2454).

- **mindmap**: a mindmap nests at most `MAX_MINDMAP_DEPTH` (12) levels, the root as level 1. Deeper lines and their descriptions are left out, so the map draws down to the limit, and one error (`E_MINDMAP_TOO_DEEP`) on the first line too deep names the limit and suggests flattening the branch or splitting the map. Before, a 60-level chain drew as one unreadable strip (diagrammo/diagrammo#2455).

- polar-area: a long wedge label no longer runs off the canvas. The ring shrinks first, down to a minimum radius, until every label fits on one line beside it; then a label wraps at word boundaries onto up to three lines, its value line kept whole; then it ends in `…` and keeps its full text in `data-full-text`. Labels crowded together on one side move apart, away from the ring, and a moved label gets a leader line back to its wedge (diagrammo/diagrammo#2458).

- A quadrant chart with very long axis labels, quadrant names or point names
  keeps every label on the canvas and apart. Axis labels shrink, then wrap to
  two lines along their axis; quadrant names wrap to at most three lines and
  point names to two. Past those limits the text ends in `…` and the full
  words stay in the label's `data-full-text`. A point name with no free spot
  for two lines drops to one, and the last resort places a label where it
  overlaps least rather than anywhere.

- **raci**: a matrix wider or taller than the canvas now scales to fit both ways instead of cutting off the right columns and the bottom rows, and the marker legend moves to its own row when it would not fit beside the title. A matrix draws at most `MAX_RACI_ROLES` (16) roles and `MAX_RACI_TASKS` (40) tasks; past either, the first that many are drawn and an error (`E_RACI_TOO_MANY_ROLES`, `E_RACI_TOO_MANY_TASKS`) on the first role or task left out names the limit and suggests splitting the matrix by phase (diagrammo/diagrammo#2460).

- Ring: a long ring label stays on the top half of its ring and ends in `…`
  instead of wrapping round the circle and being clipped mid-word. A centre
  label too wide for the centre disc moves outside the rings, at the end of a
  dashed leader from the disc, wherever it keeps the most text. Description
  titles wrap to two lines, then end in `…`. Cut labels keep their full text
  for hover.

- **sankey** — a crowded column now fits the canvas. Node gaps shrink until bars average 8px and names shrink to the smallest readable size (11px); only past both does the drawing grow taller, so no node, name or the title is laid out off the canvas (#2462).

- **sankey** — hovering or selecting a node now lights its flow closure (every flow into and out of it, and the path upstream and downstream, the same set `highlight <node>` lights) and dims every other node and flow. Exported SVGs bake the same hover as CSS, with no script (#2463).

- Scatter: a long point name no longer runs off the canvas or over the axis. It moves to the side of its point with room, wraps to two lines no wider than 30% of the plot, then ends in `…`; a cut name keeps its full text in `data-full-text` (diagrammo/diagrammo#2464).
- Scatter: a long x-axis title wraps to two lines within the plot's width, then ends in `…`, and the bottom margin grows to hold the second line.

- Treemap: a long leaf name wraps to fill its cell at the largest size that fits, from a 10px floor up to 72px, instead of one tiny line cut with `…`. A name turns vertical only when the wrapped horizontal name cannot fit at the floor. Only the last line is cut, and a cut name keeps its full text in `data-full-text` (diagrammo/diagrammo#2466).

- Kanban card descriptions now wrap to the card width in SVG, PNG and PDF exports instead of running into the next column; each description line wraps on its own and the card grows to fit (diagrammo/diagrammo#2488).

- CLI PNG, PDF and `--outline-text` output: a label holding a symbol the bundled Inter font lacks (such as ⏻) no longer draws as a row of empty boxes. When the only font on the machine that has the symbol would redraw the whole label, the symbol is left out with a warning, as emoji already are; SVG output keeps it (diagrammo/diagrammo#2489).

- gantt: a marker more than the chart's own length outside the tasks' dates, or an era that does not come within that distance of them, is now dropped with a warning naming it. Before, it was drawn far off the canvas and PNG export crashed (diagrammo/diagrammo#2493). Nearer markers and eras are drawn as before. Validation (CLI, MCP, editor) now also reports gantt's scheduling warnings.

- State: a tag on a transition line (`Placed o: Warehouse -picked-> Packed`, or on the target) now tags the state instead of becoming part of its name (diagrammo/diagrammo#2498).

- Empty-body hints for `bar`, `funnel`, `scatter`, `heatmap`, `function`, `sankey`, `histogram`, `wordcloud`, `arc` and `quadrant` quote the current syntax (`Item A 3 4`, `columns Jan, Feb`), and a test parses each one.
- The CLI exits 1 whenever it writes an error card (a `cycle` with no nodes, a `bar` with an empty `mirror`), not only for an empty diagram.
- The CLI no longer adds "nothing reported why" after warnings that already say why.

- Sitemap: repeated indented `description:` lines under one page now accumulate into a multi-line description, as the guide says. They used to overwrite each other, so only the last line showed (diagrammo/diagrammo#2507).

- Class, ER and infra diagrams now accept class, table, column and node names in any script (CJK, Arabic, Greek and others). They used to fail with "No classes found", "No tables found" or "Unexpected line". Infra node names may also start with an emoji. Class names still start uppercase in cased scripts; caseless scripts such as CJK and Arabic are accepted as they are. PNG output still leaves emoji out (diagrammo/diagrammo#2508).

- Dates that are not on the calendar (`2020-02-30`, `2020-13-01`, `Feb 30`, `2026-13-45`) are now an error with the line number in timeline, countdown and event-line, instead of drawing "Feb 30" or "undefined 1" or rolling to the next month. The item is dropped.
- A timeline span that ends before it starts (`2022 -> 2020`) is an error.
- Event-line reports an out-of-range time (`25:99`) and an unpadded date (`2026-1-1`, "use YYYY-MM-DD") instead of a misleading "out of order" error.
- Family `b:` and `d:` years that are not numbers, fall outside 1 to next year, or put death before birth give a warning (`W_FAMILY_IMPLAUSIBLE_YEAR`); the person still draws.

- Ordinary renders no longer warn about fonts or canvas (#2510). The ER primary-key icon is now `●`, the version-control merge and cherry prefixes are `↘` and `←` (the old glyphs are not in Inter). Bidi isolate marks around waffle names are ignored by the font-coverage check. jsdom's "Not implemented: HTMLCanvasElement's getContext()" no longer reaches stderr on wordcloud renders.

- **Map: a `poi` that names a country or US state now says so.** `poi Maryland` used to report "Unknown place — not in the gazetteer", which read as "Maryland is not on the map". It now reports `E_MAP_POI_IS_REGION`: the name is a US state, not a point; write it on its own line to shade it, or pin its largest city (`poi Baltimore`). `dgmo map-search` gives the same answer for a region name, and its no-match hint now shows coordinate syntax that parses (`poi <lat> <lon> as <alias>`) (diagrammo/diagrammo#2530).

- Mindmaps: collapsing or expanding a branch no longer changes any branch's colour or moves branches between the left and right sides. Branch colours follow source order, and a folded branch keeps its full weight when the sides are balanced (diagrammo/diagrammo#2544).

### Security

- `encodeDiagramUrl` (and so `dgmo share`, the MCP `share_diagram` tool, embed toolbar links and error-card links) now carries the diagram in the URL fragment only. Links used to repeat it in the query string, which the browser sends to `online.diagrammo.app` on every open — against the promise that nothing is uploaded (diagrammo/diagrammo#2363). `decodeDiagramUrl` still reads `?dgmo=` links made before this.

## [0.96.0] - 2026-11-02

### Added

- **`dgmo install copilot` wires up the MCP server** for GitHub Copilot
  CLI. It adds a `dgmo` entry to `~/.copilot/mcp-config.json`, or to
  `.github/mcp.json` with `--scope project`, and keeps every other
  server in the file. A bare `dgmo install` now detects Copilot from
  `~/.copilot`, and the Copilot instructions file is written only
  inside a repo.

### Changed

- **An export is framed to its diagram, not to the sheet it was drawn
  on** (minor: export output changes). Charts that centre their drawing
  on the 1200 x 800 export sheet — sequence, ring, pyramid, cycle, venn,
  pie, radar, funnel and others — used to export with bands of
  background on either side. `renderForExport()` and `render()` (so the
  CLI and the MCP server too) now shrink the frame to what is drawn plus
  `EXPORT_FIT_PAD`, repaint the background at the new bounds, and size
  the root width and height to match, so a PNG is the size of the
  diagram. A requested `width` / `height` still applies, after the fit.
  The frame only shrinks when every drawn element could be measured; a
  chart that cannot be (a map) keeps its canvas. Charts that already
  size themselves from their content are unchanged. `fitSvgToContent`
  and `measureSvgContent` are exported for a host that serializes its
  own live SVG for export.

### Removed

- **The `sketch` chart type is gone; `whiteboard` is the one canvas**
  (breaking; the sketch retirement, #1669). A file whose first line is
  `sketch` no longer parses: it fails as an unknown chart type, and the
  message suggests `whiteboard`. The `advanced` entry point no longer
  exports the sketch parser, emitter, layout, renderer, collapse,
  geometry, visuals and colour model (`parseSketch`, `renderSketch`,
  `SKETCH_GEOMETRY`, `SKETCH_VISUALS`, `sketchColors`,
  `CONTAINER_FILL_OPACITY` and the rest).

### Fixed

- **A mindmap's title root no longer offers a collapse toggle.** Its
  source line is the `mindmap <title>` declaration, which cannot carry a
  `collapsed` marker, so collapsing it wrote `collapsed: true` into the
  title and expanding could not bring the branches back. The title-derived
  root now draws no `data-node-toggle`; a root inferred from a real node
  line (a mindmap with no title) still collapses as before.

## [0.95.0] - 2026-10-29

### Added

- **Copy a diagram as an image.** The embed toolbar gains a picture
  button beside copy-source. It puts the diagram, as currently shown in
  light or dark, on the clipboard as a 2x PNG on its palette
  background. `showCopyImage` follows `showCopy` unless set. Client
  surfaces share the handler through the new zero-import
  `@diagrammo/dgmo/copy-image` entry; the button is removed where the
  browser cannot write a PNG to the clipboard.
- **A whiteboard container rectangle labels itself at the top.** A
  rectangle that encloses another shape, note or image draws its label
  top centre in 16px semibold, clear of the shapes inside it. `label:
top` or `label: middle` overrides the automatic choice.

### Changed

- **Whiteboard drawing bands.** Shapes, sticky notes, arrows and lines
  share one band, so file order decides which sits on top. An arrow or
  line always paints just above the latest box it is attached to.
- **A whiteboard middle label keeps clear of overlapping shapes.**
- **Collapse toggles no longer take a Tab stop.** The preview's arrow,
  j and k selection reaches them instead, including sequence group
  toggles.

## [0.94.0] - 2026-10-28

### Changed

- **A sequence group with one member cannot collapse.** Collapsing it
  would only swap the participant's name for the group's, so the
  request is ignored and its frame carries no toggle.

### Fixed

- **Collapsing a sequence group no longer moves the other columns.** The
  collapsed box keeps the slot of its first member, and two collapsed
  groups that share a name stay two columns.
- **Inline markdown no longer stalls on a line of unmatched `[` or `](`.**
  The link scan was quadratic to cubic in line length; it is now linear.
- **Edge labels stay clear of boxes** in infra, sitemap and whiteboard
  diagrams.
- **Quadrant point labels no longer collide** when points cluster.
- **Heatmap axis labels are capped** so a long one cannot size the plot
  or leave the canvas.
- **Gantt axis ticks sit on the bars' exact dates**, and an era is
  labelled on the part of its band the plot shows.
- **A flowchart's export title is centred** on the fitted canvas.
- **Word cloud words no longer overlap** where their glyphs are drawn.

## [0.93.0] - 2026-10-26

### Added

- **A whiteboard names its colours.** A tag block whose entries name
  colours (`tag Meaning` / `  Blocked red`) gives each colour a meaning,
  and a board with two or more colours draws a legend above it. Pointing
  at a legend entry highlights the elements that wear it.
- **`@diagrammo/dgmo/advanced` exports the palette reader** —
  `extractPaletteDirective`, `choosePalette` and the `PaletteDirective`
  type — so a caller of the per-chart renderers reads a file's `palette`
  line the same way `render()` does.

### Fixed

- **The built-in palettes survive a bundler that honours `sideEffects`.**
  Vite 8.3 dropped their self-registration and `getPalette()` returned
  nothing. The registry now registers the seven built-ins itself.
- **A sequence diagram fits its container** — no sideways scroll in a
  preview — and a fitted canvas clips no label.
- **A wrapped participant name keeps its space** in a sequence diagram,
  and its box grows to fit it.
- **An ER diagram widens the gap between ranks** when a relationship
  label does not fit it.
- **A `palette` line no longer becomes a node** when a chart parser is
  called directly: sequence, journey map, cycle, ring, pyramid, RACI and
  whiteboard each lift it themselves.
- **A short category axis never drops a name.** Twelve categories or
  fewer rotate their labels instead of skipping every other one.
- **A body chart escapes double quotes in tag values** written into
  attributes, so a tag value cannot add an attribute of its own.
- **A countdown's calendar band redraws itself** once its day has passed
  on a page built earlier.
- **Map clock cards keep their time** under the live ticker on a
  prerendered page, and are sized for the widest status they can show.

### Changed

- Flowchart, state, class and ER layouts stop trying shuffled seeds after
  two in a row that do not improve, so a diagram that cannot reach zero
  crossings renders faster. The chosen layout is unchanged on every
  gallery fixture and example.
- Each chart's export handler lives beside the chart instead of in one
  shared file. No import path changes.

## [0.92.1] - 2026-10-20

### Fixed

- **A Gantt chart's label column is capped at a third of the chart width.**
  A long task name now wraps instead of squeezing the bars into a sliver.
- **A timeline's swimlane label column is capped the same way.**
- **Time-axis labels no longer run together on a narrow chart.** Timeline
  and Gantt axes measure their labels and step to a coarser round interval
  — months by 1, 2, 3 or 6, years by 1, 2, 5 or 10.

## [0.92.0] - 2026-10-20

### Added

- **`sourceOpen` starts an embed with its source panel expanded.** It
  implies `source`.
- **A fence accepts a share link after the live-link keyword.**
- **A truncated node carries its full text in `data-full-text`,** so screen
  readers and tooltips can reach it.
- **Legend hover works in exported and embedded SVG** for every chart that
  has tags — line, timeline, class, ER, function, body, treemap, kanban,
  family, map, journey map and bracket.

### Changed

- **The whiteboard draws its elements in bands by kind,** keeping file order
  inside each band.
- **Boxes-and-lines layouts count arrows that pass through other groups**
  and avoid them where they can.

### Fixed

- **Long flowchart labels wrap,** and notes stay off edge lines and clear of
  other shapes.
- **mapshaper is raised to 0.7.84,** which drops three vulnerable
  transitive packages.

## [0.91.1] - 2026-10-14

### Fixed

- **A sankey band that skips a column no longer runs through that
  column's nodes.** It now passes the column in its own reserved slot, and
  the column's nodes move aside. Sankeys with no such band draw as before.

## [0.91.0] - 2026-10-14

### Added

- **`dgmo put`, `dgmo get` and `dgmo ls` keep a diagram in a Cloud space.**
  `put <file> --space <id>` writes by folder and title, and a re-run
  updates the same diagram. `get` prints the source, and `ls` lists the
  diagrams with their folder paths. The key comes from `DGMO_API_KEY`.
  `--json` works on every verb, and a failure exits 1 with the status named.
  `get` matches folder and title without regard to ASCII case, as the Cloud
  does, so `dgmo get --title system` finds a diagram put as `System`.
- **`putSpaceDiagram`, `getSpaceDiagram`, `listSpaceDiagrams` and
  `CloudSpaceError`** are exported from `@diagrammo/dgmo/advanced`, so
  other tools use the same client as the CLI.
- **`validateDiagram` is the one validation for both MCP servers.** It
  returns the parse diagnostics, or the resolve diagnostics for a map with
  `mapData`, plus the flowchart structure check. An invalid colour blocks.
  `formatDiagramValidation` writes the report text. A flowchart that is not
  one connected flow reports the new code `E_FLOWCHART_STRUCTURE`.
- **Agent reference helpers.** `referenceForChartType`,
  `formatChartTypeList`, `formatExamples` and `isExampleFor` give an agent
  the per-type language slice, the chart-type list (beta types marked,
  internal ones hidden) and the gallery examples.
- **`renderDgmoBlock` takes `paletteOverride`.** It beats the diagram's own
  `palette` line, so a per-embed choice wins over the file. The drawing, the
  error card and the lightbox background all follow it.

### Changed

- **Flowchart, state, class and ER diagrams cross fewer lines.** The layout
  tries several dagre placements and keeps one only if it has fewer
  crossings and overlaps, adds no crossing and draws no edge backward. Over
  the 13 flowchart and state fixtures, crossings fell from 9 to 2. A diagram
  with nothing to fix lays out as before. Sitemap and infra keep their
  single placement, because the search did not help them.

### Fixed

- **A class diagram's canvas takes in its edge routes.** An edge routed left
  of every class could be drawn outside the picture.
- **The error card draws the current Diagrammo D mark.** Its "Edit & fix
  this diagram" link still showed the retired dark-square logo.

## [0.90.0] - 2026-10-10

### Added

- **Whiteboard, a new beta chart type.** A free-form board on an infinite
  canvas: rectangle, ellipse, database and queue shapes, free arrows and
  lines, text, images and pen ink, all at pixel positions. Shape and note
  labels take indented lines as further label lines. A bare `whiteboard`
  line is a valid blank board. An image the CLI cannot rasterise to PNG
  (WebP) draws a labelled placeholder.
- **Whiteboard sticky notes.** `note [text] at: X Y` draws a folded-corner
  card in a soft hue of your choice, 160 x 99 by default. The `no-notes`
  flag, or the `showNotes` render option, hides every note, and any arrow or
  line attached to a hidden note goes with it.
- **Whiteboard arrows and lines.** `line` is an arrow with no head, and both
  take `style: dashed`. `heads: both` puts a head at each end. `bend: N`
  draws one curve, N pixels off the straight chord, with heads following it.
  An end dropped inside a shape or note attaches to it, aimed at its centre
  and clipped at its border.
- **Whiteboard shape fill.** `fill: solid | outline` on shapes. The default
  stays the soft tint. A solid shape's outline is a shade toward its label
  colour, so a database cap or ellipse rim stays visible.
- **Whiteboard labels fit their shapes.** A label wraps to the shape, shrinks
  from 14px (notes 12px) down to 9px, and only then is cut with an
  ellipsis. A queue's label sits between its caps, and every shape label has
  a halo in the shape's fill. The ink codec (`encodeInk`, `decodeInk`) and
  the label, geometry and connector helpers are exported from
  `@diagrammo/dgmo/advanced` for editors.
- **A `palette` line picks a diagram's built-in palette on any chart type.**
  `palette nord` uses Nord in the caller's light or dark; `palette nord dark`
  pins the mode too. An unknown name or mode warns and falls back to the next
  palette down. The new `paletteOverride` render option beats the file's line,
  which beats the Slate default, and the CLI's `--palette` flag, when typed,
  is that override. A pin to light keeps a transparent background.
- **An embedded `palette <Name>` block draws.** Its `light` and `dark`
  sections are checked like a theme file, and a failing block falls back with
  a warning on each bad line. Embeds take the same palette choice for their
  error card and lightbox background.
- **Autocomplete offers `palette`** on every chart type, with the built-in
  ids as values, once `pal` is typed.
- **Sketch reports its hops.** `sketchEdgeGeometry` lists where each line has
  a hop, and the new `sketchLabelSpot` returns the point nearest a line's
  middle whose label clears them all.
- **Sankey cycles draw.** A flow that closes a loop is drawn as a return
  ribbon in a lane under the nodes, and the real columns keep their width.

### Changed

- **Sankey labels all sit to the right of their node.** A margin is reserved
  for the last column, and a label too long for its room is cut with an
  ellipsis and keeps its full name in a tooltip.
- **`theme` is retired as a line.** Raci and wireframe no longer read
  `palette` or `theme` as options, and the language reference drops `theme`.

### Removed

- **`shape:` is gone from sketch.** The app draws every sketch box as a plain
  card, so export no longer differs from it with type badges or sticky
  bodies. A written `shape:` is the error `E_SKETCH_SHAPE_UNSUPPORTED`, and
  the rest of the box is kept. It is no longer offered in autocomplete.
  `SKETCH_SHAPE_KINDS`, `SketchShapeKind` and `isSketchShapeKind` are removed.

### Fixed

- **A multi-word tag group no longer breaks rendering.** `tag Ended in as o`
  threw on a timeline and lost its tag value on sequence and ER diagrams. Every
  parser and lookup, including the mindmap, gantt, kanban, journey-map, C4 and
  timeline swimlane legends, now keys the group by its slug.
- **A timeline's swimlane legend shows in view mode** (and so in export)
  when a saved view hands back the group's slug.
- **Rotated first category labels on bar and line charts are no longer
  clipped.** The left margin grows by exactly the label's overhang.
- **Sketch line hops leave no stub** where the hop is longer than the
  segment it sits on. A node metadata key with a space (`timesync t: PTP`)
  no longer leaves the chart blank.
- **A `palette` line no longer breaks gantt, org or mindmap.** They drew it
  as a task or a node.

## [0.89.0] - 2026-10-06

### Added

- **Theme files are validated.** `validateThemeFile` takes a hand-written
  palette and either returns a `PaletteConfig` the renderers already take, or
  refuses it with every problem named at once: an unknown colour name or
  field, a reused built-in id, or text that fails contrast on the fill it is
  drawn on, in both light and dark.
- **A rendered diagram is named by its title.** The root `aria-label` reads
  `<title> — <Type> diagram`, so a screen reader hears which diagram it is.
- **Legend pills and the swimlane "Group by" icon are keyboard buttons** on a
  live render (gantt, kanban, timeline and every tagged chart). A static
  render — the CLI, a docs embed — keeps them inert.

### Fixed

- A sequence row whose label crosses a bar with no return gets room, so the
  label is no longer drawn on the bar.
- A class diagram refuses a tag block and `active-tag` with one warning,
  instead of drawing the block's values as a class.
- A map with relief no longer writes every land path twice; one large map's
  SVG drops by about a sixth.
- Sequential server-side renders reuse one jsdom window, cutting most of a
  small chart's render time in the CLI, the MCP server and every docs plugin.
- A boxes-and-lines diagram draws with fewer crossing lines: the layout
  search now improves its best ordering one box at a time, keeping a move only
  when the drawing gets strictly cleaner.
- Autocomplete no longer offers `palette` and `theme` lines, which no chart
  type reads and most of them broke on.
- `source-map-js` is raised to 1.2.2 for an event-loop denial-of-service
  advisory (GHSA-68fv-2mgg-jv7q).

## [0.88.0] - 2026-10-01

### Added

- **Every rendered diagram describes itself to a screen reader.** `render()`
  now puts a `<desc>` as the root `<svg>`'s first child, wired with
  `aria-describedby`, holding one or two sentences built from the parsed
  model — what a flowchart draws, a sequence's participants, a chart's
  series — rather than only the chart type's name. Every chart type has a
  summarizer; `SUMMARIZERS` is a full `Record<ChartTypeId, …>`, so a new
  chart type without one is a compile error.
- `GanttInteractiveOptions` gains an optional `fitToContainer` flag, which
  lays a tall chart out to the container's shape so it fills the width.

### Fixed

- Gantt and timeline charts shrunk to fit a preview keep room for their
  title, legend and time-axis labels, which are drawn at full size; the top
  labels no longer land on the legend and the bottom ones no longer fall off
  the SVG. The timeline's group toggle stays inside its band.
- A Gantt chart shorter than about six months is scaled to its own span
  instead of padded out by days, so an hours-long project gets hour ticks
  rather than slivers inside one day column.
- A label containing `$&` or `$'` is written into the `<desc>` literally.

## [0.87.0] - 2026-09-30

### Changed

- **BREAKING: the SVG sanitizer is now a supported export —
  `sanitizeSvgInPlace(root)`, node only.** It moves out of the private
  embed-bundle module to the package root, so any host can sanitize markup
  before inserting it, and dgmo's own live-DOM chart mount is now wired
  through it on every render and on the error-card fallback, which
  previously had no scrub at all. The removed-element set widened from
  `script`/`foreignObject` to also drop `iframe`, `frame`, `object`,
  `embed`, `base`, `link` and `meta`; a SMIL `<animate>`/`<animateMotion>`
  targeting `href`/`xlink:href` is stripped, closing a click-time URL
  rewrite the static-attribute allowlist couldn't see; and a mount now
  takes only the `<svg>` it finds rather than everything a hostile document
  put beside it. A string-in/string-out `sanitizeSvgMarkup` was added and
  then withdrawn — round-tripping SVG through a string reopens the class of
  parser/serializer mismatch DOMPurify's own mXSS bypasses live in — so a
  caller that only holds markup (React's `dangerouslySetInnerHTML` and
  similar) parses into a detached node, sanitizes, then inserts, the same
  order `auto`/`element` already used.

### Fixed

- **Edges in a boxes-and-lines diagram no longer cross through labels,
  boxes, groups or each other.** Five kinds of collision went unguarded: a
  line running through another edge's label, through a box or group that
  isn't its own, through a group's title, two line ends crowded under 16px
  apart, and a label sitting astride a group border. Label placement now
  first tries a spot clear of every other edge's line and of its own
  group's border and title; the parallel-edge fan that used to straighten a
  routed detour back into a collision no longer runs after scoring;
  back-edge ports spread across a box face instead of stacking; and line
  ends closer than 16px are pushed apart. Across 49 real diagrams, lines
  through labels dropped from 10 to 1 and crowded line ends from 257 to 16.
- **A collapsed sequence section's notes no longer push the next section
  down.** A note inside a collapsed section isn't drawn, but the room
  reserved for it still landed on the first visible message — the opening
  message of the next expanded section — so every collapsed note above
  piled up as blank space before that section's divider. On the reported
  diagram this left a 668px gap where the correct gap is 56px.
- **Hovering a chart segment now dims its matching legend entry too, not
  just its neighbouring marks.** The pairing only ran one direction —
  hovering a legend entry dimmed marks — so hovering a mark left every
  legend row at full strength, the one moment someone hovering wants to
  know which colour they're looking at. Both hover paths, live interaction
  and the CSS baked into static/embedded output, now dim the legend entry
  that doesn't match the hovered mark.
- **A timeline event's label can no longer inject markup into its hover
  tooltip.** The tooltip was built by interpolating the label straight into
  an HTML string and assigning it with `innerHTML`, so a label containing
  markup reached the live document unescaped. The label is now escaped
  through the same helper the embed path already uses.
- **A boxes-and-lines layout search no longer loses placed labels, or
  produces a different result, depending on how busy the machine is.** The
  search's stopping point was a 5-second wall-clock backstop, which could
  fire under ordinary load on an ordinary diagram and silently drop labels
  with no diagnostic. It's now bounded by a fixed amount of
  candidate-generation work instead, so the result no longer depends on
  machine load. The `budgetMs` layout option is removed.

### Performance

- **Boxes-and-lines layout search is significantly faster, with unchanged
  output.** Candidate scoring — counting line overlaps and crossings — was
  about 45% of search time; it now skips points and segments outside a
  bounding box and compares squared distances instead of calling
  `Math.hypot`, up to 20x faster on that path. Seeding also stops early
  once a base configuration already scores perfectly, and the seed count
  for small diagrams (12 nodes or fewer) drops from 80 to 20. Measured
  across 20 real diagrams, total search time drops from 6.1s to 3.3s, with
  most individual diagrams 5-10x faster.

## [0.86.0] - 2026-09-20

### Added

- **A map's layout is now data, so it can be computed once and drawn
  somewhere else.** `MapLayout.projection` and `MapLayoutInset.projection`
  were live d3-geo functions, and a live function is the one thing that
  cannot cross a `postMessage` boundary — so anything wanting a map drawn
  had to lay the whole map out again on the thread that draws. They are now
  `projectionParams`: the construction spec (kind, parallels, center,
  rotate, recorded as the inputs they were given rather than read back
  through getters that round-trip through radians) plus the fitted scale,
  translate and clip extent. `rebuildMapProjection` turns that back into a
  projection that projects, inverts and clips bit-identically. Two new
  entries let a caller holding a layout use it: `renderMapLayout` draws a
  layout that has already been computed — `renderMap` is now that layout
  step plus the same draw, so export, CLI and static output are unchanged
  and all 106 gallery snapshots still match — and
  `createMapGeoQueryForLayout` binds the inspector to the layout that was
  actually drawn instead of re-running parse, resolve and layout to build a
  second one.

### Fixed

- **An edge label crossing into a group no longer cuts a notch out of
  it.** Labels were placed against node boxes and collapsed groups only, on
  the rule that an expanded group's interior is valid label space. That is
  right for a label whose edge lives in the group and says nothing about one
  that merely crosses the boundary, so the search reported a clean placement
  having never looked, and the renderer — which draws edge labels last, over
  everything — cut the label's knockout halo through the group's fill,
  border and title. Obstacles are now built per edge: an expanded group is
  valid space for a label exactly when it contains **both** endpoints, and
  containment is transitive, so a label on an edge inside a child group is
  not evicted from that child's ancestors, while a label between two sibling
  children may use the parent's corridor but neither child's interior.
- **A label longer than the edge it names is no longer dropped on top of the
  node boxes at either end.** The search gave up 40px from the line; it now
  widens to a measured 56px, which is what clears the labels that were
  landing on boxes without trading back the detachment defect that a wider
  window reintroduces.
- **A cross-group label now gets a corridor wide enough to sit in.** Room
  was being reserved by widening the gap between two node ranks, but what a
  label crossing a boundary needs is the gap between two group **walls** —
  that gap less the padding each group box adds around its children — so the
  reservation never reached an inter-group corridor at all. Every corridor
  on one four-group pipeline measured the same 92px whatever crossed it,
  while the labels crossing them differed by 61px in width. Reservation now
  counts the walls between an edge's two endpoints, per side and per nesting
  level.
- **A label that still cannot be placed clear is now drawn opaque**, so the
  node or group title underneath stops showing through it. A label placement
  did clear keeps the 0.9 knockout it has always had.
- **Two sketch edges leaving the same side of a node no longer run on top of
  each other.** A bare node had one port per side, so two edges settling on
  the same side left from the same point with the same first handle — on the
  reported diagram, two cross-group edges ran under 7px apart for 240px and
  then crossed with no hop, because sharing a source excluded the pair from
  the hop pass. Each side carrying two or more edge ends now fans them
  across it, ordered by where each far end lies, and an end that can run
  straight keeps its place so a level edge is never bent to make room for a
  diagonal beside it. The hop exclusion narrowed to match: siblings crossing
  mid-run draw a hop.
- **A goal gauge's centre value no longer draws across its shoulder
  labels.** A long compacted value — `780k` against a 1M target — was capped
  at what a comment claimed was the clear belly between the ticks, and was
  not: the `250k` and `750k` labels are anchored inward and grow toward the
  centre. With a target, the value is now sized to the gap those two labels
  actually leave.
- **A live link asked to back off waits instead of asking again at once.** A
  429 or a 5xx meant an immediate second request, so every reader of a page
  carrying a live link doubled its traffic on an API that was already
  shedding load. A retry now waits the server's `Retry-After` when that fits
  inside the timeout, gives up rather than retrying when it does not, and
  otherwise waits a jittered, doubling delay so readers who failed together
  do not come back together.
- **`referenceSourceUrl` refuses an id that is not one.** A reference built
  by hand with a missing id interpolated straight into the URL and sent
  `/undefined/source` to the server; the 404 that came back carried no
  stack, so nothing named the caller. It now throws for anything that is not
  the id shape the parsers accept, and the next bad caller fails in its own
  process.
- The `sketch` reference no longer documents a `cloud` shape the parser has
  never accepted.

## [0.85.0] - 2026-09-10

### Added

- **A sequence diagram's participant groups can now hold one group inside
  another.** A real system is drawn in nested boxes — a Linux partition inside
  a monolith, a rack inside a data centre — and the obvious spelling for it
  produced a valid diagram that was wrong. A `[Group]` indented inside another
  parsed as a **sibling** and then captured every participant written after it,
  whatever its indentation, so a `[Monolith]` holding a camera, a nested
  `[Linux]`, and two screens came out as a one-participant Monolith beside a
  Linux holding four. Nothing reported it: validation answered _no errors or
  warnings_, and the only way to find it was to look at the picture.
  Indentation now decides containment and dedenting rejoins the outer group, to
  a maximum depth of two — the bound `boxes-and-lines` and `sketch` already
  use. A third level is refused, naming the line, and its participants join the
  group above rather than vanishing. Every lifeline still starts at the same
  height, so a second level of containment stacks another label strip above the
  participant row instead of making a box taller; the inner frame's side
  borders split the gap to the column on either side of it, and its bottom edge
  clears the outer frame's. A nested group's tag beats the one it sits inside,
  and collapsing a container takes everything in it — collapsing only the inner
  group leaves it as a single column standing inside its parent's frame.

### Fixed

- **A group frame could be drawn flush against the canvas edge, or cut by
  it.** A frame reaches past the participant box it wraps, and that box reaches
  past its own lifeline. The right margin had always accounted for both; the
  left margin accounted for neither, and had never been more than half a
  column gap. So a leftmost participant inside a `[Group]` had its frame drawn
  past a margin that did not know it was there — five pixels of clear air on
  one side against ten on the other, measured on a five-group diagram. Both
  sides now take the same measurement and a wider one, so a grouped sequence
  diagram sits clear of both edges. The right side keeps the two allowances it
  alone needs, since a note hangs to the right of its lifeline and a self-call
  loops right, and nothing reaches further left than a group frame.

## [0.84.0] - 2026-09-08

### Added

- **A diagram embedded on somebody else's site can now tell you when its edit
  link was followed.** Seven published packages render diagrams inside other
  people's documentation, and each embedded diagram offers a link into the web
  editor carrying its own source. That link is the only thing in the product
  that reaches a person who has never visited the site, and whether anybody
  ever followed one was unmeasurable: the anchor is `rel="noopener noreferrer"`
  so the editor sees no referrer, and an arrival was byte-identical to somebody
  pasting a snapshot link. The embed link now carries `via=embed`, appended
  after the payload so it can never sit between the source and the parameters
  that decode it. It is a label on a link and not a fact about a person —
  nothing about who followed it is recorded, and an ordinary share URL is
  unchanged, because only the embed writes the marker.

### Fixed

- **`boxes-and-lines` could still hand you the layout engine's error text
  instead of a diagram.** The 0.83.0 fix narrowed this escape rather than
  closing it: two routes were left on the last-resort placement taken when
  every candidate has choked — the common path, where a caller reserves no
  label space and was never wrapped at all, and the retry that drops the
  reservation, which was itself bare. Both now end in a failure that names the
  diagram, its shape and the configuration that ran out of options, and carries
  the geometry error underneath rather than splicing it into something a reader
  sees. The placement engine's own wording says nothing about which diagram and
  reads as though the diagram were malformed when it is not.

- **The published build pointed every file at a source map that was never
  shipped.** `tsup` stamps a `sourceMappingURL` comment on eight of its nine
  entries and no `files` allowlist admits `dist/*.map`, so every consumer
  loading dgmo through Vite printed one error per chunk and got nothing back —
  281 dangling comments measured on 0.83.0, and true of every release with the
  current allowlist rather than a regression. The comment is now stripped from
  the published artifact while local builds keep their maps. The rule enforced
  is the honest one: no published file may point at a map that is not itself
  published, so adding the maps to a manifest one day leaves the comments
  alone. The standalone drop-ins had the same defect and are fixed with it.

## [0.83.0] - 2026-09-03

### Fixed

- **A busy machine could hand you an error message instead of a diagram.** In
  `boxes-and-lines`, the layout search wraps every placement it tries bar one —
  the last-resort placement taken when every candidate has choked. On a loaded
  machine the search's time budget truncates its candidate pool, the layout it
  settles for leaves an edge label unresolved, and the relayout that reserves
  label space then makes a crowded graph degenerate; every candidate throws, the
  pool empties, and the unwrapped fallback let the layout engine's own
  "Not possible to find intersection inside of the rectangle" out as the
  diagram. Three failures in three loaded runs on an eight-core Linux box, none
  in five idle ones. The fallback now drops the label reservation rather than
  the diagram, because a crowded label beats no picture at all.

- **`is a cloud` and `is a queue` drew an ordinary rounded rectangle.** Two of
  C4's five shape overrides were in the spec, in the parser's valid set and in
  the shape union, and nowhere in the renderer — so both parsed, validated
  clean, and drew something indistinguishable from a card with no override at
  all. A cloud is now drawn as a cloud and a queue as a queue.

## [0.82.0] - 2026-09-02

### Fixed

- **Every diagram on a Tailwind v4 site was blank in dark mode.** A dual-render
  block ships both a light and a dark SVG and lets CSS pick one; the dark
  wrapper carried the `hidden` attribute so a page that never loaded the block
  stylesheet would show one diagram rather than two. Tailwind v4's preflight
  hides `[hidden]` with `!important` from inside `@layer base`, and for
  important declarations a layered rule outranks an unlayered one at any
  specificity — so the dark override could not win at any strength. The light
  wrapper was hidden by our own rule, the dark one by Tailwind's, and the block
  collapsed to a zero-height empty box. Measured on diagrammo.app, where all 11
  diagrams on the comparison page and all 8 on a blog post were blank.

  The dark wrapper is now hidden by an inline `display: none` instead, and the
  two reveal rules in `BLOCK_CSS` are `!important` so they beat it. The
  no-stylesheet floor is unchanged. One host is worse off than before: a site
  whose Content-Security-Policy forbids inline styles drops the attribute, and
  its floor goes back to both diagrams — a page that loaded the stylesheet is
  unaffected either way.

## [0.81.0] - 2026-09-02

### Added

- **A first line that almost names a chart type now says so.** The router does
  not fail when line 1 is not a known type — it falls through to content
  inference, and that is a supported path, so `flowchar Deploy` over
  `[A] -> [B]` drew a sequence and the only thing said about it was a warning
  phrased in the vocabulary of a chart the author never chose. The warning now
  names the word that was not understood, says what was drawn instead, and
  offers the correction. It stays a warning, because the diagram did render.

  Two guards keep it quiet: it considers only a lowercase bare first word — every
  chart type id is lowercase, while the first token of an inferred diagram is
  usually a capitalised name — and it says nothing when there is no declaration
  at all. `graph` and `journey` are mapped explicitly, edit distance being unable
  to reach them, because arriving from Mermaid is the commonest way to type a
  first line DGMO does not know.

### Changed

- **`@diagrammo/dgmo/chart-meta` is now the light entry it says it is.** Asking
  it one question — `parseDgmoChartType`, "what kind of diagram is this?" —
  pulled **1,117,251 bytes** into a consumer's bundle, measured with a one-line
  Vite app importing that single symbol. It now pulls **44,620**, a 96%
  reduction, and nothing about the function changed.

  The function had been sitting in `dgmo-router.ts`, which also owns `parseDgmo`
  and for that builds `chartTypeParsers` by mapping `CHART_TYPE_REGISTRY` at
  module scope — a top-level `.map()` over a table holding a live `parse`
  reference for all 51 chart types, which no bundler will remove. So importing
  _any_ symbol from that module pulled every parser in the library. Detection
  moves to `src/chart-type-detect.ts`, which imports no registry;
  `dgmo-router` re-exports it, so no caller changes and no export is removed.

  The eight `looksLike*` inference predicates were **not** the weight, though
  they look like the obvious suspect — removing inference entirely saved 5,598
  of the 1.1 MB. Nor were the 61 bare side-effect chunk imports in the emitted
  entry: forcing `"sideEffects": false` produced a byte-identical bundle.

  Every consumer that reads a chart type on a startup path gets this back —
  the desktop app's launch payload falls from 1,683,736 to 1,149,114 bytes
  (−32%, 36 fewer chunks) on this change alone.

  `tests/light-entries-stay-light.test.ts` holds the four light entries to a
  ceiling on how many source modules they may reach, and asserts specifically
  that `chart-meta` cannot see `chart-type-registry` or `dgmo-router` again.

### Fixed

- **Boxes-and-lines arrowheads were painted at the node centres, under the
  boxes.** Reported from inside the app on an OAuth flow: all 13 arrowheads sat
  at their target node's exact centre, and since edges paint before nodes each
  one was drawn and then covered by that node's own opaque rect — the direction
  of every flow in the diagram, gone, with no diagnostic. Three independent
  causes stacked on one file, which is why fixing any one of them still left
  arrowheads buried: the hand-rolled candidate generators routed centre to
  centre and never clipped to the node boundary; dagre's own `intersectRect`
  throws on some configurations and the edges it cannot solve kept the centre;
  and the renderer's parallel-edge fan rebuilt a port from two coordinate
  sources, taking x from the routed polyline and y from the node centre. The
  clip is now shared and applied in the generators and once more over the
  winning layout, and the fan takes both coordinates from the polyline.

  The gallery could not catch this: the committed baseline for this chart type's
  flagship fixture had every one of its 14 arrowheads buried too, so the
  reference image had been certifying a picture in which no edge shows its
  direction. That one fixture is re-baselined, out of 105.

- **An edge label lands on the line it names.** Five of thirteen labels on a
  reported diagram sat over blank canvas, the worst 216px from its edge, four of
  them parked in a column touching nothing. Layout was never at fault — across
  247 labels in 53 real diagrams none lands more than 40px from its edge as
  placement computes it. The renderer was a second source of geometry: the
  parallel-edge fan set an offset and left the routed points alone, so labels
  were placed against the routed polyline while the renderer discarded it and
  drew a fan from the endpoints. The fan is now built during layout, before
  labels are placed, and the renderer draws those points verbatim — one
  geometry, so a label cannot be placed on a curve nobody draws. The drawn
  picture is unchanged; the same formula runs one step earlier.

- **A two-way pair of edges no longer draws as an X.** `A -> B` with `B -> A` is
  fanned into two lanes, and the offsets were handed out by each edge's index in
  its group — blind to the fact that the router has usually separated the two
  ends already, so the pair could be given exactly the offsets that drag each
  edge across the other. The lane order now comes from where each edge's own
  ports sit, and the offset runs perpendicular to the line between the two
  boxes rather than straight down the page, which is what a plain y offset gave
  and which separates nothing on a top-to-bottom diagram. Measured over the 43
  real boxes-and-lines diagrams here, crossings from two-way pairs go 7 → 0 and
  overlap runs 10 → 2.

- **An edge's explicit `color:` reaches the stroke.** §1.5 documents the long
  form as the only way to colour an edge, and the value arrived on the layout
  edge correctly — but edge colour consulted tag metadata and nothing else, so
  `A -calls-> B color: red` parsed clean, warned about nothing, and drew in the
  default stroke. An explicit colour now wins over a tag-derived one: a tag names
  a category that happens to have a colour, where `color:` is the author naming
  this edge's colour outright. The arrowhead follows, the marker set being keyed
  on the resolved colour.

- **A numbered heatmap row label is a label, not the first value of the row.**
  `columns` fixes an exact value count, so `Compound 1 5 4 3` against three
  columns was never ambiguous — but the heatmap path asked for the values
  without saying how many it expected, so the greedy trailing-number walk ate
  the `1`. The label became `Compound`, the row carried four values against
  three columns, every cell shifted one column left, and nothing warned. A
  plausible-looking heatmap with every cell in the wrong place is the worst
  shape a parse failure can take. Reported from outside against 0.75.0.

- **The first keystroke gets a real answer.** Typing `f` into an empty file was
  answered with the legacy parser's own seven supported types out of 51,
  omitting `flowchart` — the likeliest thing the person was starting to type —
  and that message is what the app's parse card shows, so it was the product's
  opening move. It now names the word, suggests against every chart type, and
  when there is nothing to correct says what line 1 is for with two examples.
  It also leads rather than trails, being the root cause of the complaints about
  the lines beneath it. And a suggestion now requires at least one character of
  the original to survive, so `f` and `zz` get no suggestion instead of a
  confident wrong one.

- **A transposition counts as one slip, and ties are broken on purpose.** Plain
  edit distance charges 2 for the commonest typing slip — right keys, wrong
  order — where a person sees one, which on short chart type ids is the
  difference between a right answer and a wrong one. Distance is now optimal
  string alignment, so `bra` is 1 from `bar` and `sequnece` reaches `sequence`
  at 1. Ties no longer fall to registry order either, which had made
  two-character ids magnets: almost any three-character typo sits within two
  edits of `er` or `c4`, and both `bra` and `pei` were answered "Did you mean
  'er'?". A candidate sharing the input's first letter now wins, then one closer
  in length.

- **`parseVisualization`'s documentation is published again.** A const inserted
  between the JSDoc block and the function it documents stopped the comment
  attaching to anything exported, so it dropped out of the published type
  declarations — a change to the public type surface, caught by the API
  tripwire. Also fixes that tripwire's own blind spot: it normalised
  `from './x-HASH.js'` and `import('./x-HASH.js')` but not the bare
  `import './chunk-HASH.js';` form, which is most of `block.d.ts`, so that file
  diffed against its baseline on any build that reshuffled a chunk and the
  printed advice was to re-baseline. A tripwire that cries wolf a few times is
  decoration.

## [0.80.0] - 2026-09-01

### Added

- **A diagnostic now carries the sentence that fixes it.** 84 diagnostics in
  the registry ship a `hint` — the sentence saying what to DO, where the
  message only says what is wrong — and until now nothing but
  `dgmo diagnostics --json` could see one. `emit()` built its error from line,
  message, severity and code and never read the hint, so every one of those
  sentences was written and then dropped one function before any consumer
  could render it. A `DgmoError` gains an optional `hint`, and hints are
  backfilled by code at the parse boundary, so a hint travels however its
  diagnostic was constructed — seven codes build theirs without `emit()` and
  would otherwise still lose it. The advice on `E_ARROW_SUBSTRING_IN_LABEL`
  was corrected in the same change rather than published as it stood: it
  recommended `A -> B: uses -> to chain`, which is the one form that breaks
  silently — in boxes-and-lines that parses clean and invents a node named
  `B: uses to chain`. It now says to reword the label between the dashes, and
  warns off the colon form by name.

- **Sketch edge routing can be asked for a route without a whole layout, and
  hands back the cubic it drew.** A caller that has rectangles and edges but
  no layout — a canvas placing its own cards, moving them a frame at a time
  under a drag — no longer has to fabricate a line number, a shape and a
  resolved slot per node to satisfy fields the routing never reads. The result
  now carries its curve as four points, so a consumer needing a tangent for an
  arrowhead, or a point seated in from an end, has them rather than parsing
  this module's own output back.

### Fixed

- **An untagged marker on a tagged map paints neutral, not orange.** Orange is
  a colour an author may declare as a tag value, so a marker falling through
  to the orange fallback was indistinguishable from a tagged one — and where
  the map's tag group tags regions or connector legs, that orange appeared
  nowhere in the legend beside it. On any map that declares a tag group a
  marker's last step is now the palette neutral; orange survives only where no
  tag group is declared at all. A marker naming a value its group never
  declares lands on the same neutral, matching what an unknown region value
  has always done.

- **Every declared tag group's default reaches a marker.** DGMO's convention
  is universal — an element naming no value for a tag group IS that group's
  default, and declaring the "no value" case is the author's job, by making it
  the group's own first entry (`NA gray`). Markers were the one place that
  convention stopped: a group's default reached a marker only if some other
  marker already used that group. It now reaches every marker, and a diagram
  that wants its markers untagged says so with an `NA` first entry like
  everything else.

- **A sketch group's own tag colours its frame, like every other chart type.**
  A tagged group and an untagged one rendered byte-identical, so writing a tag
  value on a group line changed the file and nothing you could see. Sketch was
  left out of the group-frame recipe that boxes-and-lines, infra, c4, state
  and pert were given, while the spec said it had it. It now delegates to the
  same `groupFill` / `groupStroke` as the rest — a tenth of the tag colour in
  the fill with the meaning in the outline, not the wash a sketch group used
  to get. An untagged group does not move a pixel.

### Changed

- The pert subtitle reads its weight from the shared caption constant instead
  of a literal. The value is identical and nothing renders differently; the
  constant now means something, where it had been exported and imported
  nowhere while its six siblings were all read by that same renderer.

## [0.79.0] - 2026-08-31

### Added

- **A group line can carry a tag value, and the group's frame takes that
  value's colour.** Writing `[Backend] s: Red` now tints the container the same
  way a tag value has always tinted a node, in boxes-and-lines, infra, kanban,
  c4, state and pert. The recipe existed already but lived inside the org
  chart's own renderer, so six chart types had implemented the uncoloured
  branch and none of them the coloured one; there is now one implementation
  rather than six. Two of those six were worse than a missing tint before this,
  and both are fixed on the way: a state diagram silently created an ordinary
  state literally named `"[Backend]"` and orphaned everything inside it, its
  only complaint being that the phantom state connected to nothing, and c4
  rejected the line outright and drew the whole diagram as an error card. Not
  everything is uniform, deliberately — a c4 boundary keeps its fainter wash
  because it nests inside an already-tinted parent, and a kanban column tints
  its header band rather than a rectangle around its cards, a column being a
  lane. A group with no tag value, or one naming a value the group does not
  declare, stays neutral (a group cannot be given a colour, #585).
- **The whole text-fitting ladder is available to a surface that draws a
  diagram by hand** — `measureText`, `truncateText`, `wrapTextToWidth`,
  `breakAtoms` and `fitWrapped` all join the advanced entry point. The desktop
  app's live sketch board draws its own nodes rather than handing off to a
  renderer, so it had no way to answer "how wide will this name be" before
  reserving room for a field, and its rename box took the width of the name
  already declared — type a longer one and it ran out of box. The alternative
  was a second copy of Inter's advance-width table in the app, kept in step
  with this one by nobody (a label that overruns the shapes beside it, #586).
- **A consumer can ask which tag value a mark wears, not only what colour it
  is.** `resolveTagValue` answers the same question one step earlier than
  `resolveTagColor`, which now calls it, so "which value is this" and "what
  colour is it" cannot disagree about a group's default, about a container, or
  about the spelling an author typed. Colour cannot stand in for the value,
  because two values may be authored the same colour. `HOVER_DIM_OPACITY` is
  exported beside it for a surface that is drawn in React rather than through
  the injected hover stylesheet, so it does not have to restate the number
  (the sketch canvas legend's missing hover highlight, #599).

### Fixed

- **A universal directive written in a sketch is recognised instead of being
  drawn as a shape.** A top-level `no-title` fell past sketch's four
  hand-rolled directive checks into the content block and parsed as a shape
  card named `no-title`, with no diagnostic at all; `no-notes` did the same.
  This was not a hypothetical typo — the editor's autocomplete offers
  `no-title` inside a sketch, described as "Hide the diagram title", and taking
  the suggestion drew a card named after the directive. Sketch now consults the
  shared token set for anything it does not hand-roll, so a flag added to the
  universal set next year is recognised here the day it is added rather than
  becoming the next phantom card. `no-title` also does what it says: the title
  stops being drawn while `sketch Ship` stays in the source, which is a
  different state from clearing the title on the canvas, and that difference is
  pinned by a test (a no-title line in a sketch silently becoming a shape card,
  #607).
- **A c4 diagram now names a tag group nobody has switched to, instead of
  drawing it as nothing at all.** With two tag groups declared, the inactive
  one rendered as silence — not a collapsed pill, not a name — so a reader
  could not tell a second colouring dimension existed, which is worse than
  being unable to reach it. The same two groups on a boxes-and-lines chart had
  always shown their pill; both branch on the same line, and c4 simply never
  asked for it. Only the name is drawn and never the entries, because an
  inactive group's swatches would name colours that appear nowhere on the
  screen. In the app the pill is clickable and flips the dimension with no
  app-side change; a diagram rendered from the command line shows a pill nobody
  can click, and knowing the dimension is there beats not knowing (a c4 diagram
  giving no sign a second tag group exists, #567).
- **A sketch group reserves exactly the frame it draws, so a shape authored
  beside it stays where it was put.** The frame was measured from its children's
  footprints while the collision rectangle behind it was measured from their
  unit squares, which are the footprint plus the gap that keeps the next shape
  off it — so every group claimed one half-slot more than it drew, on its right
  and bottom edges, invisibly. A shape sitting in that margin was shoved to the
  nearest free slot the next time the file was opened, and on the desktop
  canvas that reads as lost work: a board came back rearranged with the frame
  plainly not touching the box it had displaced. The gap belongs between
  shapes, and their own unit squares already enforce it. All 105 gallery
  snapshots are unchanged, so no board anyone renders today was sitting in that
  margin (#597).
- **A shape inside an inner box reports the slot it is actually drawn at.**
  Every child of a box two levels deep was emitted with the slot of that box's
  own corner — the same value for all of them — while the pixel coordinates two
  lines below correctly added the child's own offset, so two shapes drawn 192px
  apart both answered `5,-9`. Nothing reading pixels noticed, but the desktop
  canvas reads slots, so it stacked every member of an inner group on one point
  and wrote that stack back to the file on the next edit. The stack is a real
  overlap, so the resolver moved one of the pair to clear it, which widened the
  group, which displaced unrelated boxes elsewhere on the board — a file that
  lost its arrangement in a different place on every open, because the repair
  was computed correctly every time and then discarded. Opening such a file now
  reflows once and every subsequent open is byte-identical, verified by opening,
  saving and opening again, twice over (#597).
- **A long identifier breaks where a reader would break it.** Wrapping split on
  whitespace and nothing else, so `SpyglassFeedService` and
  `powder_store_queue` were each one unbreakable word and fell through to a
  chop by character — mid-word, and unreadable. Underscores and hyphens now
  break after the separator, so it stays on the line it ends, and camelCase
  breaks with nothing inserted, with the last capital of an acronym run kept
  with the word that follows it, so `HTTPServer` gives `HTTP` and `Server`. The
  pieces concatenate rather than being rejoined with a space, so segmenting a
  token that already fits is a no-op and nothing that fits today can move: all
  292 test files and 9,341 tests pass unchanged across 49 call sites (#586).

### Changed

- Internal only, with nothing visible in a rendered diagram: a render is given
  30 seconds rather than the 5-second default a busy laptop could not meet, so
  the pre-push gate stops refusing pushes whose code is fine; the build fails
  early and by name when this checkout's `node_modules` has been left as
  symlinks to a deleted worktree, instead of dying several steps later on a
  package that is right there in the lockfile; abandoned gate worktrees are
  swept rather than accumulating, eleven of them having reached 6.1 GB; and the
  sketch geometry documentation, which quoted a footprint the library stopped
  drawing three days earlier, is corrected and pinned by a test so a change to
  the cell size fails there instead of silently making three documents wrong.

## [0.78.0] - 2026-08-29

### Fixed

- **A sketch with many shapes on the same spot lays out in a fraction of the
  time.** Shapes authored at one coordinate are nudged apart by searching
  outward for a free slot, and each shape was re-walking every ring the one
  before it had already found full. Slots are only ever taken while a diagram
  is laid out, never given back, so a ring that was full once stays full — and
  a search can now start where the last one finished. 800 shapes stacked on
  three slots fell from 927ms to 9.9ms, and the cost now grows almost in step
  with the number of shapes rather than far ahead of it. The candidate list
  that search built and sorted for every ring is gone too. Neither change can
  move a shape: a 322-shape crowded diagram lays out to byte-for-byte the same
  coordinates as before.

### Added

- **`dgmo --now <instant>` pins the current moment**, so the chart types that
  draw it — `clock` and `countdown` — render the same picture every time
  instead of a different one every second. Any date-time the runtime can parse
  works (`--now 2026-01-15T09:00:00Z`); without the flag they read the real
  clock exactly as before. This is what let the visual-regression gallery start
  covering them: four chart types had shipped with no rendered evidence at all,
  so nothing caught a rendering regression in `c4`, `clock`, `countdown` or
  `wordcloud`. All four are now covered, and the gallery skips nothing.

## [0.77.0] - 2026-08-28

### Fixed

- **A colour written into a sketch by hand is no longer thrown away when the
  file is rewritten.** The language lets a tag value name its own colour —
  `Deck purple` — and says an explicit one always wins, but the emitter never
  wrote that word back out, so every explicit colour in a file was silently
  replaced by the automatic rotation on the next save. It is not one swatch
  that moves: the rotation skips colours the explicit entries have claimed, so
  losing one re-seats every automatic colour after it, and a legend of three
  came back as three different colours. The desktop app rewrites the file after
  every edit, so this fired on opening a diagram and moving a single box.
- **An arrow no longer loses its own tag when the file is rewritten.** An
  authored `-ships-> bay crew: Deck` came back out as `-ships-> bay`, dropping
  the tag the renderer colours the line by — so any rewrite silently returned
  every tagged connector in a document to plain grey.
- **The shipped sketch example asked for a shape that does not exist**
  (`shape: cloud`), so the gallery had been drawing a plain rectangle for it
  and emitting a warning nobody saw.

### Changed

- **A sketch now looks like the rest of the product.** Placed beside a
  boxes-and-lines chart of the same content it read as a different tool, and it
  had drifted from the shared visual conventions in a dozen places — none of
  them ever a decision. It is drawn at the size every other card-shaped chart
  type uses, so its labels stay readable in a preview pane instead of rendering
  at roughly half the intended weight; its arrowheads, title, edge labels,
  corner radii, strokes and name sizes all now come from the shared values; and
  a label is coloured for contrast rather than tinted with its own tag, which
  had been putting pale green text on a pale green card.
- ⚠️ **A container in a sketch is now a neutral backdrop rather than a wash of
  its own tag colour.** Its tag is still in the source, still cascades to
  everything inside it, and still colours those; what is gone is the tint on
  the group box itself, which everything inside was swimming in. This is the
  trade boxes-and-lines already makes.
- **Boxes-and-lines corners match everything else** — its cards and group boxes
  were rounder than every other chart type's, from a local number that had
  drifted from the shared one.

### Added

- **The pieces a second drawing surface needs to draw a sketch identically** —
  the colour model, the typeface, the chart type's visual weights, the legend's
  geometry and the tag-colour resolvers are all exported now. The desktop app's
  live sketch board draws itself rather than handing off to a renderer, and had
  been inventing its own answers, so the diagram you edited and the diagram you
  exported were not the same picture. One source for each fact, both surfaces.
- **A legend can reserve room after its last entry**, so an authoring control
  can sit on the same rhythm as the values instead of beside the capsule.

## [0.76.0] - 2026-08-26

### Fixed

- **A dual-render embed no longer shows the same diagram twice on a page that
  never loaded the stylesheet.** Under the default `colorMode: 'auto'` each
  fence renders two SVGs, light and dark, and the rule hiding the one you are
  not in lived only in `BLOCK_CSS` / `remark-dgmo/client.css` — which two of
  the five framework wrappers made the consumer import by hand. A site that
  did not know to add that line printed both diagrams, stacked, on a green
  build with no warning anywhere. The dark wrapper now carries the `hidden`
  attribute, so the no-stylesheet floor is the light diagram rather than both
  of them. `hidden` is user-agent origin, so every color-mode rule still
  overrides it and toggling is unchanged.
- **Dark mode is keyed on `html.dark` as well as `[data-theme="dark"]`.**
  Tailwind, next-themes and VitePress sites mark dark with a class; Starlight
  and Docusaurus use the attribute. Shipping only the attribute left the other
  half of the ecosystem with a diagram that never toggled unless they rewrote
  the selector themselves.
- **`standalone/dist/auto.css` no longer carries a garbage rule** built from a
  comment. The re-scoping pass that re-keys the dark rules onto
  `.dgmo-theme-dark` matches the selector as a substring, and a comment
  mentioning it in bracket form was being swallowed into a rule that no
  browser could parse. The comments say it in prose now.

## [0.75.0] - 2026-08-25

### Removed

- **A PERT chart no longer draws a "Summary" card — the subtitle under the
  title carries the headline instead, once.** The card opened by restating the
  expected start and its spread, which the subtitle already says, and its other
  bullets were the P50/P80/P95 percentile dates the S-curve already marks as
  labelled reference lines. Diagrams come out 80–152px shorter. ⚠️ One thing
  went with it that nothing else says: on a backward-anchored diagram, the
  italic note naming the end-date it was pinned to, and the `(as of <today>)`
  stamp telling a recipient how fresh the past-date check is. `no-analysis` now
  hides the percentile dates entirely rather than falling back to the card.
  Pre-1.0, so there is no deprecation window: `showSummary`, `buildSummary`,
  `ResolvedPert.summaryRows` and the caption-block renderers are deleted.

### Fixed

- **A collapsed sequence group's corners stop blobbing.** It overlaid a
  rounded group box on an ordinary participant rect that was drawn first and
  never removed; the overlay hid the fill, but the sharper corner's stroke sits
  outside the rounder path, so all four corners showed a doubled, squared-off
  blob and the participant's own label was painted over. The participant is now
  drawn once, by the caller that supplies the shape and the name. Layout is
  untouched.

## [0.74.0] - 2026-08-24

### Added

- **A sequence diagram can number its own messages — write `autonumber` before
  them.** Every authored message gets its source-order number as a prefix, so a
  review or a discussion can say "step 7" and have that mean the same line
  tomorrow. Inferred return arrows stay unnumbered, and a number is allowed to
  be missing from the picture when folding hides its message — the alternative
  is renumbering everything above a fold, which is what makes a reference rot.

### Changed

- **An event-line whose dates run backwards is now an error, not a warning.**
  It had been reported at `warning` severity despite its `E_` code, and a bare
  month-day that ran backwards was quietly rolled into the following year
  instead of being reported at all — so the most common authoring slip this
  chart type can detect drew a confident, wrong timeline. An event that really
  does cross into a new year has to say so, by writing the year.

### Fixed

- **A PERT chart states how long the project takes, on every surface that draws
  it.** The expected duration and its spread reached the page only as the header
  of the optional S-curve panel, so `no-analysis` deleted the one number the
  chart type exists to produce and left the reader adding node durations along
  the critical path by eye. The subtitle that says it had existed since v0.14.1
  and was drawn by nothing: the export path — the one the CLI, the MCP server,
  share-link images and every doc-site embed take — never passed it. `no-title`
  is honoured there now too (it had reserved no height and drawn the title
  anyway, over the top of the diagram), the spread carries its unit
  (`≈ 10.4 weeks (± 1.06 weeks)`), and the analysis layer's height is measured
  at the width it will actually paint at, so a narrow canvas no longer clips the
  bottom block off the image.
- **A collapsed sequence group is sized and set like the participant it stands
  on.** It was unconditionally the height of an expanded group's frame — 80
  where a participant is 50 — so a lone collapsed group stood 30px proud of its
  neighbours and broke the row's shared top edge. Its name draws at the
  participant label's size and weight rather than the expanded header's, and an
  untagged group's collapse bar is mixed into the theme's own ground instead of
  painting full-strength muted text onto an otherwise lightly tinted canvas.
- **A number written with a long leading group is accepted** — `9495,725` reads
  as 9,495,725, as it already did with underscores. Grouping is validated on
  what follows each comma (every group exactly three digits), so a genuinely
  malformed `1,24,000` is still rejected.

## [0.73.0] - 2026-08-20

### Changed

- **BREAKING — a recurring countdown takes one whole date, on `since`, and
  `every` carries only the cadence.** The anchor used to be spread across up to
  four lines (`since`, `on`, `at`, `from`) that each held a fragment of one
  moment, so a diagram could state a day and a time that disagreed and nothing
  could say which was meant. There is now one line: `since 2015-06-14`, or
  `since 2026-01-05T09:30` when the time matters. `on`, `at` and `from` are
  deleted — they are hard errors rather than ignored lines, because a silently
  dropped anchor is a countdown that renders confidently from the wrong date. A
  bare year is no longer accepted for the same reason. A clock time written as
  `6pm` becomes `T18:00` on the anchor itself. `every month` now needs a shape
  word when you mean the nth weekday rather than the day of the month —
  `every month by last weekday`.
- **BREAKING — an org chart pulls in another file with one keyword, `import`.**
  Composition was two keywords that looked alike and behaved differently; it is
  now one, and **position decides what it does**: at column 0 it brings in tag
  groups, indented it grafts a subtree at that point. `tags shared.dgmo` is
  deleted with no fallback, as is the colon form of both. A file reference that
  does not resolve is now refused with a message naming the correct form —
  previously a misspelling drew a person named after the filename, which
  validated cleanly and looked deliberate. C4's own `import:` is unaffected and
  keeps its colon.

### Fixed

- **An error inside an imported org file names that file and its own line, and
  marks the `import` that led there.** Every resolver diagnostic was reported
  against the open document, so a mistake in a shared file drew squiggles on
  three correct lines of the file you were looking at — a misattributed error
  being worse than none at all, since it sends the reader to rewrite something
  that was right.
- **Alias integrity is enforced.** A collision, a reference that appears before
  the alias that defines it, an alias of an alias, and an over-length alias each
  raise a real diagnostic. A malformed `as` no longer silently renames the thing
  it was meant to shorten.
- **A directive written on the line straight after a tag block is no longer
  swallowed.** It was lost in silence in kanban, org, mindmap, sitemap and C4.
- **A collapsed sequence section's mark sits on the first message that
  participant sent**, rather than on something said to it.
- **A goal bar's value stays readable at any level.** Below roughly 52px of fill
  the label moves outside the bar and switches to the text colour, instead of
  painting the fill's accent onto bare grey.

### Internal

- Every registered chart type is now driven from source through to drawn output
  in the test suite; the timezone is pinned in the vitest config rather than only
  in the test script; and NUL separators are written as escapes, so the files
  holding them stop reading as binary to git and to every grep.

## [0.72.0] - 2026-08-18

### Added

- **A collapsed kanban column shows what kind of work it holds, not just how
  many.** A collapsed column drew a bold total and a rotated name, so the active
  tag's colours — the thing every expanded card carries — disappeared at exactly
  the moment the reader had least information. It now draws a stack of tag chips
  under the name: one per value of the active tag group present in that column,
  tinted like the cards they stand for and carrying that value's count. Order is
  count descending, then legend position, then value — the legend tie-break is
  what keeps two columns with the same mix stacking the same way, which is the
  whole point of drawing them. Every stack starts at one shared y, set by the
  longest rotated name's reach, and the board's shared column height grows to
  clear the tallest stack; past `COLLAPSED_CHIP_MAX_SLOTS` the stack ends in a
  `+N` mark rather than reading as a complete count.
- **A collapsed swimlane does the same, turned ninety degrees.** The lane header
  carries a ribbon of tag chips beside the name, gathered across the lane's cells
  and ordered by the same rule. A slot is a width rather than a height, and every
  ribbon starts at one shared x set by the widest collapsed lane label, so slot N
  sits at the same place in every lane. `computeSwimlaneLayout` now computes and
  returns `laneHeaderWidth` instead of taking a constant — the columns start at
  it. No ribbon is drawn when the active group _is_ the lane group, where every
  chip would repeat the total already printed beside the name.

Both degrade to exactly the previous output when no tag group is active.

### Fixed

- **A focused org chart no longer reserves the same space twice above its
  ancestor trail.** Two reservations stacked — the legend band the preview
  already draws outside the scaled group, and the full ancestor-trail height
  charged although the trail is drawn upward into the layout's own top margin.
  The layout now reports the shift it applied (`legendShift`) so the renderer can
  take it back, and `ancestorTrailReserve` charges only the shortfall. Measured
  on a four-ancestor focus in a 1400×1000 pane: topmost ink 102 diagram units
  below the box top, now 6. Export canvas for the same chart 464 → 368 px tall,
  trail unclipped and padding symmetric.
- **Org and sitemap charts centre correctly when the legend row is wider than the
  tree.** Both layouts grew the box to fit the legend and left the tree at its old
  x, hard against the left margin, so the renderer centred a box whose content was
  not centred in it. Invisible on a full chart; `focus <name>` shrinks the tree to
  a single card and makes it obvious — a four-tag-group focused card sat ~116 px
  left of centre. Nodes, containers and edge waypoints now shift by half the
  surplus.

### Removed

- **The chart-type registry's `measure` / `minDims` sizing layer.** The pair lost
  its only production caller when `src/dimensions.ts` was deleted on 2026-08-04,
  leaving 38 formulas and a shared `ContentCounts` shape exercised by nothing but
  the tests written for them.

## [0.71.0] - 2026-08-17

### Added

- **A chart type can say it is beta, and every surface reads the same answer.**
  `ChartTypeMeta.beta` marks `c4`, `sketch` and `venn`. Until now the app and
  the marketing site each held a hand-written list kept in step by a comment,
  and neither reached the CLI, the MCP server, the guides or the language
  reference — so `sketch` shipped marked on two surfaces and presented as
  finished on the rest. `dgmo types` prints ` [beta]` in the listing and puts a
  `beta` boolean on **every** entry under `--json`, so a consumer can tell "not
  beta" from "this dgmo is too old to know". The flag is a mark and never a
  filter — that is the whole difference from `internal`.
- **An org chart can fold in source: `collapsed: true`.** Collapsing a person or
  a team was runtime state and nothing else, wiped on every content change, so
  a folded subtree survived neither save, export, share link nor embed. Org was
  the last chart type in that position. The marker is accepted same-line on a
  person, indented under one, and on a `[Team]` container header; only the
  literal `true` folds, and the key never draws as an attribute row on the
  card. A plain render honours it, so an independent render and the app can no
  longer disagree about the same file.
- **A collapsed sequence group names the members it swallowed.** The box carries
  a second line listing them in source order, middle-dot separated, truncated
  to a trailing `+n` and then to a bare count as room runs out. Marks on a
  collapsed band are also targets now — each one carries the source line of the
  first hidden message touching that participant, so clicking it opens the fold
  and goes there, where previously about three-quarters of the band was dead to
  the pointer.
- **`active-tag` naming a group the diagram never declared is now a warning**
  (`W_ACTIVE_TAG_NO_MATCH`), with the declared names and a did-you-mean. It was
  returned unchecked, so a typo or a renamed group rendered in flat neutral
  colours at exit code 0 — indistinguishable from a diagram that has no tags at
  all. Wired into the twelve parsers that take the directive and have tag
  groups; it stays silent on `active-tag none`, on a group declared but empty,
  and on the app's runtime override.

### Fixed

- **A goal bar's fill is a level again rather than a floating lens.** The fill
  asked for the track's corner radius at its own width, and SVG clamps `rx` to
  half the width while `ry` clamps to half the height — so anything under 8.4%
  of target on a 620px track drew as a vertical lens rather than as a distance.
  The fill now carries no radius and is clipped to the track, so the shape has
  stopped being a function of its own width and there is no threshold left to
  fall below at any track size. The level is drawn as its own marker at the
  fill's right end, which is what the removed stroke was carrying.
- **A cartesian category axis measures its labels before drawing them.** Thirty
  daily dates drew all thirty at full width on top of each other — each label
  was more than twice as wide as its slot, with no measurement, no rotation and
  no stride anywhere in either the bar or the line path. One shared plan now
  decides for both: draw flat, thin to every other one, rotate, then thin the
  rotated ones, with the bottom margin following the plan instead of a
  hardcoded 64. Thinned labels are also spread evenly with both ends kept, so
  the last one no longer lands one slot from its neighbour — the exact
  collision the thinning existed to prevent.
- **Legend entries have a real hit target, and an exported org chart's legend
  hovers.** An entry was a 4px dot and some glyph strokes, so the gap between
  them and the padding around the capsule were dead to the pointer, which reads
  as hover being broken rather than as a miss. Separately, the hover CSS baked
  into an exported SVG — what keeps a diagram in a docs page interactive with
  no JavaScript — was emitted only for enumerated charts, so a pie chart's
  legend worked and an org chart's did nothing. Seven types gained it: org, c4,
  sitemap, sequence, sketch, boxes-and-lines and gantt.
- **A collapsed sequence group is drawn in the same type as an expanded one,
  and its toggle says which group.** The collapsed box redrew the name two
  points larger at a weight that resolves to Regular, and the gap widened as
  the preview narrowed because only one of the two sizes was scaled. The
  toggle's entire accessible name was a native tooltip reading "Click to
  expand", so a screen reader learned the gesture and never the group; both
  toggles now carry a label built from the group and its members, and the
  native tooltip is gone.
- **Infra keys its tag attributes by the group rather than the alias.** A node
  tagged through `tag Fleet as f` was stamped `data-tag-f` while the legend
  marked the active group as `fleet`, so infra was the one chart in the
  tag-group family whose exported legend could not be given working hover. With
  both sides agreeing it now emits legend-to-mark rules like the rest.
- **wireframe and raci refuse `active-tag` and tag blocks instead of discarding
  them.** wireframe parsed whole `tag` blocks — validating names, assigning
  palette colours — and nothing read the result; its elements carry a flag list,
  not tag metadata, so there was never anything for a tag value to colour. raci
  has no tag groups at all. Both now warn and name what does drive appearance.
  wireframe also stored its header options under the raw source key, so
  `Palette nord` landed under `Palette` and every canonical lookup missed it.

## [0.70.0] - 2026-08-13

### Added

- **The event-line `now` pin takes a color.** `now` and `now <date>` accept an
  optional trailing color word, the same way the directives that already peel
  one do — so the marker for today can be told apart from the milestones
  around it without recoloring anything else on the line. Omitting it keeps
  the previous appearance exactly.
- **A spaced tag-group name is now called out as a probable missed `as`.**
  Writing a group whose name contains a space is legal, but it is far more
  often a forgotten `as` alias than a deliberate two-word group. It raises a
  warning naming the alias you probably meant; the diagram still renders.
- **The rules for which directives carry a trailing color are exported.** The
  editor integration reads them from here instead of every host keeping its
  own copy, so a directive that gains a trailing color is highlighted
  everywhere as soon as this package ships it.

### Fixed

- The language reference no longer cites the diagnostic codes deleted in
  0.43.0, which have raised nothing for twenty-seven releases.

## [0.69.0] - 2026-08-11

### Added

- **An org chart can ship focused on one subtree.** `focus <name>` is now a
  top-level directive (decision #54), so re-rooting the chart to one person's
  or team's subtree — with the ancestor breadcrumb trail — survives export,
  share links and embeds instead of living only as app state. The target
  matches case-insensitively, containers included; a name that resolves to
  nothing is a warning, never an error.
- **The event-line `now` pin says when "now" was.** The marker's tab used to
  print the word `now`, which reads identically on the day a roadmap was
  drawn and two years later. The tab is now captioned with the date the pin
  resolved to — today's date for a computed `now`, the pinned date for
  `now <date>`, at the grain the author wrote — through the same formatter
  the event cards use. An explicit caption still wins.

### Changed

- **Labels on solid fills now pick their color the way eyes do.** In
  `fill-solid` mode the text-on-fill color was chosen by a WCAG-ratio
  heuristic with that formula's known mid-tone blind spot: a gray box got
  dark ink on medium gray (APCA Lc 37) when white (Lc 68) is nearly twice as
  readable. The picker now scores both palette text tokens with APCA — the
  perceptual contrast algorithm — and takes the stronger one. Measured across
  all 154 palette solid fills, 30 flipped to the stronger choice; tinted
  (default) fills are unchanged. A registry-wide guard test now enforces the
  pick and fails any future palette whose best option falls under Lc 45.
- **Embed block toolbars no longer double up hover labels.** Hosts with their
  own tooltip system (Obsidian) showed both the styled tooltip and the
  OS-native one, which lags the pointer across the tightly packed icons. The
  toolbar buttons carry `aria-label` instead of native `title` attributes,
  and a guard test keeps it that way.

## [0.68.0] - 2026-08-11

### Changed

- **Every render path lays out a sketch the way the editor does.** The editor had turned off two auto-layout behaviours — re-anchoring the drawing to its top-left corner on every change, and ordering shapes that contest the same slot by declaration order rather than by where they sit — but the library kept both on, so the CLI, the documentation wrappers and a live link could lay out the same sketch differently from the app that drew it. Both now default off in the library itself, and the defaults live in one exported constant (`SKETCH_AUTO_LAYOUT_DEFAULTS`) that the editor reads instead of keeping a copy that can drift. The one visible difference outside the editor: when two shapes contest the same slot, the geometrically-left one now wins over the declared-first one.

## [0.67.0] - 2026-08-10

### Added

- **A folded section in a sequence diagram says who is inside it.** Collapsing a phase used to leave a band reading "Fraud screening (5 messages)" and nothing else, so the fold destroyed the thing the diagram was being read for, and the lifelines running through it untouched read as "nobody was involved" rather than "you cannot see this yet". The band now carries a row of participant marks, one per column: filled in the participant's own tag colour when it sends, a ring in that colour when it only ever receives, and a faint tick when the fold never touches it — an empty column is otherwise ambiguous between absent and overlooked. Marks are sized in three steps by how many hidden messages touch each participant. The band is a button, so the participants involved also go into its accessible name, where a screen reader gets the whole answer with none of the marks.

### Fixed

- **A section label is readable in both states.** The dashed lifelines ran straight through the title of a section band, folded or not, and the band is a tint rather than a fill so it hid nothing on its own. Each lifeline is now drawn as runs of dashes with the label's box taken out of it — cut rather than painted over, because a background-coloured patch would show as an opaque box under `--theme transparent`, which has no background to match.
- **An activation bar with no return stops short of the next message.** A bar closed implicitly had its bottom edge pinned to whatever happened next, so a message line merely passing over that participant landed exactly on the edge and the bar read as though it terminated in an arrow. Implicitly-closed bars now stop 8px short; a bar closed by an explicit return still ends on that return, which is its own arrow leaving it. Reported with a screenshot.

### Changed

- **A folded band wears the legend's background instead of a heavy tint.** It was the section tint at 25% light and 35% dark, which made the one thing on the canvas you cannot read the loudest thing on it. A folded band is a container holding something hidden, which is what the legend's capsule is, so it now takes that same colour from that same function and the two cannot drift. An expanded band keeps its faint tint: it divides rather than contains, and one reads as a rule across the diagram while the other reads as a panel sitting in it.

## [0.66.0] - 2026-08-10

### Fixed

- **A map inside a documentation page draws a map again.** Since 0.62.0 the library has read no basemap files on its own — the host hands them over — but the embed block that renders a ` ```dgmo ` fence had no way to accept them, so a map on a docs site built with any of the Astro, Docusaurus, Fumadocs, Nextra or VitePress integrations came out as the "this map has no basemap data" card instead of a diagram. The block now takes the basemaps like every other entry point does, and reads them only for a fence that turns out to be a map.

## [0.65.0] - 2026-08-10

### Added

- **A plain web page can watch a diagram somebody is showing.** A live link previously only worked on a page built through the remark pipeline, so a hand-written page, a content management system or an intranet had no way to display a diagram that stays current (issue #163). `<dgmo-diagram watch="dgm_7f2a91">` is now that route, and writing `live-link <id>` as the element's source does the same thing — one is the pointer spelled in HTML, the other the same pointer spelled in DGMO. Every failure draws something: withdrawn, missing and unreachable each render the live-link card and a sentence, because an empty box is indistinguishable from a page still loading. It resolves once at load and never polls — a reader's arrival is the refresh, and a timer would spend the publisher's quota redrawing for nobody.

### Fixed

- **Text is measured in the face it is actually drawn in.** Runs set at the middle weight render bold — only the regular and bold faces ship, and font matching walks upward above weight 500 — but they were being measured as regular, so roughly twenty places sized their boxes too narrow for their own text: chart titles, legends, the shared node card, sequence, pert, block, mindmap, treemap, boxes-and-lines and bracket among them.
- **Non-Latin text is measured per script instead of at one flat Latin average** (issue #170). Every character outside the generated Inter table was charged 0.603 of an em, which is wrong in both directions at once: Chinese, Japanese and Korean are a full em, so a Japanese label measured about 40% narrow, wrapped past its box and truncated to something that still did not fit; Devanagari, Thai and Arabic render several codepoints as one cluster, so charging each one separately measured them 45–63% too wide and any box sized from that came out huge. Latin measurement is bit-identical — nothing below U+0300 changes path. Only the full-width row is a fact of the writing system; the other ratios are estimates that depend on the machine's fallback face, and they are two to four times closer than the flat number they replace. Truncation and hard breaking now step by grapheme cluster, so a cut can only land where a reader sees a boundary — never between a Devanagari consonant and its vowel sign, and never inside a surrogate pair.
- **A table column that cannot be parsed is reported instead of silently deleted.** One mistyped constraint removed the whole column from an entity-relationship diagram with no error, no warning and a zero exit code — the parser returned nothing and the caller dropped it. A diagram that renders looks finished, which makes this the worst available behaviour. The comma form is the one that gets typed, because every other chart type takes comma-separated metadata and these space-separated columns are the deliberate carve-out for SQL habits, so `fk, nullable` now errors and names the fix. Any indented line under a table that is neither a column nor a relationship errors too, rather than vanishing.
- **An edge label is no longer crossed by its own connector.**
- **Header and legend text is centred by the renderer** using the baseline the format provides, rather than a hand-tuned constant that was only ever right for one font at one size.
- **A violation message wraps by run**, so the quoted names inside it stay bold across the line break.

### Changed

- **The published copyright names Diagrammo LLC**, the company that now exists, across the library and the standalone drop-in package.

## [0.64.0] - 2026-08-07

### Changed

- 🔴 **The browser drop-ins moved to their own package, `@diagrammo/dgmo-standalone`.** `dist/auto.js` and `dist/element.js` were **3,797 KB of the 9,784 KB** every `npm i @diagrammo/dgmo` unpacked — 39% — for two files no npm consumer can reach: there is no `exports` entry for either, so a bundler never resolves them and an `import` cannot name them. The only way to load one is a `<script src>` on a page we do not own. The library is now **5,996 KB unpacked and 1,835 KB packed, down 39% and 40%**.
- **Nothing loses a capability.** The drop-ins work exactly as before, from the same CDNs, at a URL that swaps one package name: `unpkg.com/@diagrammo/dgmo-standalone@<version>/dist/element.js`. `brew install dgmo` and `@diagrammo/dgmo-mcp` are unaffected — both compile the library into their own bundle and carried neither file.
- **The two packages share one version, always.** `element.js` bakes `unpkg.com/@diagrammo/dgmo@<VERSION>/dist/map-data/` into itself at build time, so a standalone published at a version the library never published is a package whose maps 404. `scripts/release.sh dgmo <version>` bumps both manifests in one step. Verified on this release: the baked URL resolves and all three basemaps return 200.

Landed on the measurement rather than the intuition — jsDelivr served the drop-ins 42 times last month against 4,641 npm downloads of the library, roughly 110 installs paying for the two files per genuine use.

## [0.63.0] - 2026-08-07

### Fixed

- 🔴 **Text in a script Inter does not cover rasterised to nothing at all.** The renderer ran with system fonts switched off precisely _because_ the bundled Inter was found, which made the `system-ui, …, sans-serif` tail of the font stack inert. Inter has no CJK, Devanagari, Tamil, Arabic, Hebrew or Thai — and never did, upstream included — so a diagram in any of them drew nothing: not a missing-glyph box, nothing, silently, exit code 0. A bar chart labelled 日本語 rasterised to pixels byte-identical to one labelled with a Private Use codepoint that exists in no font on earth. System fallback is on now at both rasterising call sites; Latin output is byte-identical across the change, because Inter is still loaded explicitly and named as the default family.
- This only fixes the machine doing the rendering. A machine with no font for the script — a bare CI container, most Docker images — still draws nothing, so the CLI and the MCP server now **warn** when a diagram carries characters no bundled glyph can draw, naming the script. It is phrased as portability rather than failure: with fallback on, the image usually _is_ correct where it was made, and the risk is the next machine.

### Added

- **`textFromSvg`, `uncoveredCharacters` and `fontPortabilityWarning`** on the advanced entry, for a host that rasterises and wants to report the same thing. Coverage is read from a manifest generated out of the real subset output rather than from the range tables that produced it — the build asked for 1,815 codepoints and got 1,784, so only the bytes describe the font.

## [0.62.1] - 2026-08-07

### Fixed

- 🔴 **A map that cannot find its basemap now says so, instead of blaming the diagram.** The CLI read only the parse pass, which cannot see a resolver failure, so a perfectly good file came back as _"the input may be empty, invalid, or use an unsupported chart type"_ — the sentence that made a CLI published without its map data read as a bad fixture for an afternoon. It now prints the diagnostics `render()` actually reported, in both plain and `--json` output, and guesses only when nothing was reported at all — without ever asserting the input is invalid.
- **`E_MAP_DATA_NOT_SUPPLIED` tells its two readers apart.** _No basemap was passed_ and _the loader you passed threw_ are opposite problems with opposite fixes, and both got the same advice to "pass `mapData`" — which sends a host that already does to the wrong file entirely. The error now quotes what the loader reported, and says when the assets are missing from the installed package rather than from your code.
- **An ampersand in a label no longer breaks the exported SVG.** `Sailing & Rigging` could reach an attribute value as a bare `&`, and an XML parser rejects the whole file — _malformed entity reference_ — which is how those bytes are served through embeds and share links. Four of 92 gallery fixtures hit it, and because it is data-dependent it would reach a reader rather than show up in a sweep. The escape pass deliberately skips an `&` that already opens a character reference, so it is a no-op on output that was already correct.
- **The body chart's shading no longer depends on how the host parses markup.** `<linearGradient>` is the one case-sensitive element this renderer emits, and writing it as markup lets HTML parsing lowercase it into `<lineargradient>` — not an SVG element, so the figures render flat with nothing in the output to say why. The gradients are built with DOM calls now; output under jsdom and the browser is byte-identical.

## [0.62.0] - 2026-08-06

### Changed

- 🔴 **The `dgmo` command moved to its own package, `@diagrammo/dgmo-cli`.** The library stopped carrying a binary it did not need: installing `@diagrammo/dgmo` to parse and render in your own code no longer drags in the CLI's fonts, basemaps and headless-DOM shim. `npm i -g @diagrammo/dgmo-cli` is the install line for the command, and `brew install dgmo` follows that package too. The source still lives in this repo — two tarballs, one checkout.
- **`render()` takes no filesystem it was not handed.** A breaking change to the advanced entry: the renderer no longer reaches for files on its own, so a caller in a browser, a Worker or a bundler gets the same behaviour as one on a laptop, and a caller that needs map data passes it explicitly.

### Removed

- **The ESM twins of the browser bundles, 6.7 MB nobody imported**, and the `dimensions.ts` pass-through with its public export.

## [0.61.0] - 2026-08-05

### Removed

- 🔴 **`![[live-link:<id>]]` is no longer valid inside a `dgmo` fence.** It is the host document's markdown — Obsidian's transclusion syntax — and a fence's content is DGMO, so writing it there nests markdown inside a code fence that is itself inside markdown. It parsed cleanly and read as the category error it is. Accepted for one day (0.60.0) and withdrawn; pre-1.0, so it is gone rather than deprecated. **The note spelling is unaffected where it belongs**: on its own line in a note or document body, which is the surface it was designed for. Pasting a **share link** into a fence still works, and should — a URL is not markup, and it is what a person does with a link they were handed.

### Added

- **`parseCloudReferenceFence` and `parseCloudReferenceEmbed`**, so each surface names itself. The removed behaviour came from a parser named for nothing in particular: three of the four callers of `parseCloudReference` wanted _"what may a fence contain"_ and got _"any of the three spellings, anywhere"_. `parseCloudReference` survives for a host scanning raw note text, where all three legitimately turn up, and now says in its own doc comment that a fence must not use it.

## [0.60.0] - 2026-08-04

### Fixed

- 🔴 **Paste a share link into a fence and it now draws the diagram it points at.** It used to say _"Unsupported chart type"_ — and so did `![[live-link:dgm_7f2a91]]`, the spelling designed for a note. Spec §38.6 has claimed since it was written that a live link's three spellings "parse identically"; only `live-link <id>` ever did, because only it names a chart type on its first line. The other two fell past the router into the visualization parser and came back as an error naming a chart type nobody typed, which is wrong twice over: the syntax was valid, and the message sent the author hunting for a typo in a line that says exactly what it means. Every surface had it — the desktop app, the web editor and all five docs wrappers, not just the one it was noticed on. The router now asks the live-link parser whether the first line _is_ a pointer, and the parser resolves a whole-line target instead of reading it as a stray directive. `/d/<id>`, `/view/<id>` and `/public/diagrams/<id>/source` are all accepted, on any origin, because self-hosting is why the host is not checked.
- **A pinned share link now names the pin it has to lose.** `…/d/dgm_7f2a91?at=2026-03-12` also collected the generic message; it is claimed deliberately so that the pinned-revision error — a live link always shows the publisher's current version — reaches the person who wrote the `?at=`. Only the **declaration** line can be a pointer, so a link inside another chart type's content is left alone, and a URL that is not a diagram path is not claimed at all.

### Added

- **`@diagrammo/dgmo/live-link-resolve` — asking the Cloud what a pointer points at, and reading the answer.** `fetchLiveLink(ref, options)` makes the request and resolves 200/404/410/5xx into four outcomes: `ok`, `gone` (withdrawn by its author, which is deliberate and not a failure), `missing` (a typo, or never published) and `unavailable` (network, timeout, 5xx, 429 — try again later). The split is the whole point: a host that cannot tell `gone` from `unavailable` keeps publishing a diagram somebody took back, and one that cannot tell `unavailable` from `missing` throws away a good cached copy over a single dropped request. It never throws, because a caller that has to tell a rejected promise from a 410 will get it wrong.
- This step previously lived inside `remark-dgmo`, where four of the five docs wrappers could reach it and nothing else could — which is how `vitepress-dgmo` came to ship a release announcing live links it could not render. It is now beside the parser and the card renderer, where a live link is a chart type rather than a markdown feature. **Its own subpath**, separate from `./cloud-reference`, so that resolving costs a caller no renderer and parsing costs a caller no network: the built entry is 1.9 KB over a 1.4 KB shared chunk, with no render graph in it. `fetchImpl` is injected for a host with its own client — Obsidian's `requestUrl` adapts in three lines — and the default is **bound to the global**, because `fetch` is a WebIDL operation whose `this` must be the global and holding it on an options bag makes every call a method call.
- What did **not** move is everything that is a build's opinion: the committed cache, the failure table, and what stops a build. A note being opened has no build to stop, which is the whole reason the two had to come apart.

## [0.59.0] - 2026-08-03

### Changed

- 🔴 **A quoted name is a delimiter everywhere, not label text in nine chart types.** Quoting is the language's only escape hatch for a reserved character in a name (spec §2.2), so a parser that renders the quotes does not merely look wrong — it removes the only way to write `Order | Items` at all. **boxes-and-lines, sequence, org, sitemap, kanban, c4, gantt, pert** and the shared **tag** path all rendered them; all now peel. `peelQuotedName` moved out of the boxes-and-lines parser into `utils/parsing.ts` and every type shares it. It is deliberately stricter than the neighbouring `stripQuotes`: it peels only when both ends carry the same quote character and the name has no interior quote, because the language has **no escape form** — so `say "hi" loudly`, and a card named `Repair the foretops'l`, are left exactly as typed.
- **A quoted declaration and a bare reference are now one entity.** Each type peels at the declaration _before_ the id or normalization key is computed, and again wherever a name is resolved — c4 and gantt aliases bind to the peeled name, so `as oi` points at `Order | Items` rather than at the quoted literal. gantt's dependency targets, its dotted `[Group].Task` resolver, and pert's indented `-> Target` lines peel too.

### Fixed

- **A hyphen in a boxes-and-lines node name is name text, not a wrap point turned into a space.** `Alpha-One` rendered as `Alpha One`, silently — nothing was wrong with the parse, so `validate` reported nothing. The label fitter split on spaces, hyphens and camelCase humps to find wrap points, discarded the separators, then rejoined with a space, so `us-east-1` and `AlphaOne` were mangled the same way. Chunks now carry whether a space preceded them and a hyphen rides the chunk it followed: a label that fits is reproduced verbatim, and one that wraps still breaks after the hyphen.
- **A hyphenated key on an infra declaration line no longer eats half the node name.** `Api Gateway latency-ms: 50` rendered a node labelled `Api Gateway latency-` and warned about an unknown key `ms` — a key nobody wrote. `COMPONENT_RE`'s metadata pattern did not admit a hyphen, so the lazy name group absorbed everything up to the last hyphen before the colon, and the same line with a quoted name did not match at all. **Every infra property is spelled with a hyphen, so this was the common case rather than a corner.** The warning now names the key the author wrote and the indented form it belongs in (spec §4.3).
- **`is a <type>` after a quoted infra name** gave the generic catch-all instead of the message explaining that infra has no such declaration — losing it precisely where it was needed most.
- **A quoted tag group no longer warns about its own slug.** `tag "Trust Zone" as tz` then `Api tz: Internal` applied the tag and then warned `Unknown metadata key "trust-zone"` about the key the parser had just produced: the alias registry admitted only the spellings an author types, while the metadata cut resolves them to the DOM-safe slug. Only ever visible on the spaced form the spec recommends.
- **A quoted tag value no longer disagrees with itself.** `"High | Risk"` was peeled on the assignment side and left quoted on the declaration side, so it rendered with quotes in the legend and then failed to match its own assignment.
- **An infra group declared without colors no longer vanishes.**
- **A gantt alias on a positional-duration line binds**, so the dependency that names it resolves.
- **The editor stopped offering `"Order` as a name** — the completion extractor split on the pipe and kept the fragment.

### Added

- **gantt completion suggests tasks written the modern way**, rather than only the older spelling.

## [0.58.0] - 2026-08-01

### Added

- **`live-link` — a pointer to a published diagram is now a chart type.** A `.dgmo` file can name a diagram published to Diagrammo Cloud instead of carrying its own drawing, and whoever opens it sees the publisher's current version. Until now that file could not exist: `parseFirstLine` validates the first token against a hand-listed set, so a file naming a reference was _"Unsupported chart type"_ — while the same text in a docs fence resolved correctly. The language knew about references in one direction only. It is ordinary DGMO grammar (a declaration line, a `url` directive, then plain English), so it inherits open, rename, move and search on day one. Spec §38, decision #53. **This ships and appears to do nothing on purpose:** every pointer renders a reference card and none resolves yet — following one is the next step.
- **`internal?: true` on `ChartTypeMeta` — routable, but never offered.** A type nobody hand-authors has no business in a picker: a "Cloud" tile would produce a file needing an id the user cannot know. The flag is honoured at five user-facing edges — `dgmo types`, the completion popup, MCP `list_chart_types`, the MCP suggester's candidate pool, and the generated AI core every model reads — and deliberately **not** inside `getAllChartTypes()`, which keeps meaning "everything routable". `internal-chart-types.test.ts` is the flag's specification; four filters at unrelated edges with nothing tying them together is a convention, not a mechanism.
- **A reference card renderer.** Pure string-built SVG, no DOM, in the shape of `error-card.ts` — it is what a CLI export produces, what a docs site shows when live-link resolution is switched off, and what a host shows before a fetch resolves. Not an error state. `parseLiveLink` and `renderLiveLinkCard` are exported so a host can draw the same card.

### Changed

- 🔴 **The reference keyword is `live-link`, not `cloud`.** `cloud abc123` in a fence and `![[cloud:abc123]]` in a note **no longer resolve** — not deprecated, simply no longer references. `cloud` named _where the thing lives_; `live-link` names _what it is_, and it is the publish dialog's own phrase, so one word now spans both sides of the exchange. Pre-1.0, so there is no dual-accept window. The module and its subpath export keep the name `cloud-reference` deliberately: renaming a subpath breaks the app's dev server while the production build stays green.
- **An error card on a type with no published guide links to the docs landing page** rather than deep-linking to a `chart-<id>` page that cannot exist.

## [0.57.0] - 2026-07-30

### Added

- **`@diagrammo/dgmo/cloud-reference` — one resolver for pointing at a diagram instead of pasting one.** A reference names a diagram living in Diagrammo Cloud, so a document stops going stale the day it is written. Three spellings, one parser, because each is native to where it gets typed: `cloud abc123` inside a fence, `![[cloud:abc123]]` in a note, or a plain share URL. Its own subpath export and **zero dependencies** — a docs wrapper can resolve a reference without pulling the render graph in behind it. A parity test asserts all three forms from one table, so a future modifier cannot land in one spelling and quietly miss the others. Consumed first by `remark-dgmo`; the CLI and the app can use the same parser rather than growing their own regexes.
- **`dataAttributes` on the standard embed block.** Emits `data-*` pairs on the wrapper so a host surface can mark its own blocks — `remark-dgmo` stamps the referenced diagram's id and the revision a page was baked from, and its client reads them back. Passed as an option rather than patched onto rendered HTML, because a wrapper editing markup by regex is how a rendering pipeline ends up with two of them. A key that is not a valid attribute name is dropped rather than escaped: the value is escaped, but the name lands in markup verbatim.
- **Block chrome for a withdrawn reference.** `BLOCK_CSS` gains rules for the placeholder shown when a referenced diagram has been unshared by its author, and for the quiet "this diagram has been updated" affordance a host client falls back to when it can see a diagram changed but cannot safely swap it in. Deliberately understated — a page peppered with badges is worse than one that is a few days behind.

## [0.56.0] - 2026-07-28

### Added

- **Sketch edges route for straightness.** The relaxer now scores curve shape — a straight run beats a single bend, and a single bend beats an S — weighted below crossings but above port facing, so a straighter route wins even when its ports face slightly worse. Shape is measured from the sampled polyline (total absolute turning plus a surcharge per turn-sign flip) rather than port tangents alone, which used to miss an S built from two same-direction tangents. Back-facing ports carry a steep surcharge, so an edge leaves toward its target instead of looping over the top of its card, and two edges landing on the same bare node split onto different sides instead of stacking two arrowheads on one dot.
- **Sketch folds in place.** A collapsed box keeps its would-be expanded footprint occupied and centres the card inside it, so folding moves nothing else and unfolding is the exact inverse — for authored and flow-placed boxes alike. Authored placement also wins outright now: a card parked where its frame wouldn't fit falls back to its own cell at the authored spot instead of being shoved to the nearest frame-sized hole, and authored-at root entities are exempt from the edge-avoidance nudge.
- **Sketch card body is a markdown description.** Tags still colour the card (border, fill, legend) but no longer print as `Group: value` body rows — the body belongs to the free-text description. Over-long descriptions clamp with a `+N more in source` marker (`.sk-desc-more`, carrying `data-line-number`) instead of a silent ellipsis, so an editor can jump to the source.
- **Boxes-and-lines group collapse is stable.** Interactive collapse no longer re-runs the placement search and teleports every node: surviving nodes freeze at their previous positions, the collapsed pill anchors at its members' previous bounding-box centre, and far-side units slide back to reclaim the vacated span. Falls back to the search when previous-position coverage is incomplete or the frozen layout would collide. Collapsed pills gain a member-count chip.
- **`E_VALUE_NEGATIVE` — magnitude charts reject negative values.** Charts whose value channel encodes pure magnitude (share, radius, ribbon width, font weight) now error instead of rendering garbage: pie, polar-area, radar, funnel, sankey flows, arc link weights, wordcloud weights, and map `size:`/`width:`. Signed charts (bar, line, scatter, slope, quadrant, heatmap, map/treemap `heat:`) are untouched. The CLI now renders the error card whenever error-severity diagnostics exist — the same contract as `render()` — so a broken chart can no longer export as a misleading partial diagram.

### Fixed

- **Bar charts handle signed values with a diverging baseline.** The domain is now `[min(0, dataMin), max(0, dataMax)]`, so negative values extend the axis below zero and bars grow either direction from the 0 baseline in both orientations. Stacks accumulate positive and negative segments into separate runs, and value labels flip inside the bar when the free end sits at the plot edge. Previously an all-negative dataset collapsed the domain and bars overflowed the plot.
- **SVG attribute values escape angle brackets on serialize.** Renderers return `outerHTML`, the HTML serializer, which leaves `<` and `>` alone inside attribute values. That is inert in HTML, but a label like `A</text><script>…` landing in `data-name` makes an XML parser reject the whole document — so any `.svg` served as `image/svg+xml` or loaded via `<img>` (the Cloud render cache, wrapper embeds) silently broke on one unlucky label. All ten serialization sites now route through `utils/svg-serialize.ts`. This is a well-formedness fix, not an XSS fix: a security sweep across 20 chart types confirmed nothing escapes its attribute.
- **Sketch auto-layout stage flags and frozen origin restored** after a parallel-session clobber dropped them from main, with regression tests pinning the contract.

## [0.55.0] - 2026-07-21

### Added

- **`legend-inline` — a one-line header on every chart with a top-center legend.** Title left, series/tag legend flushed right, instead of a centered title stacked above the legend — reclaiming a header row for embeds, slides, and dashboards. Opt-in per diagram (`legend-inline`), default unchanged. It measures the legend against the width left of the title and, if it can't fit on one row, silently falls back to the stacked header and re-centers the title — so the diagram is always valid regardless of title length or entry count. Honoured by the data charts (bar, line, radar, scatter, function) and the structured tag-legend charts (state, treemap, block, event-line, boxes-and-lines, er, class, family, infra, sequence, sketch, bracket, gantt, pert); on any other chart type it emits a warning rather than silently doing nothing. See spec §1.9, decision #50.
- **Function charts get a `fill` area directive.** `fill` shades the band between each curve and the y=0 baseline — the same directive the `line` chart uses — a soft 25% tint by default, opaque under `fill-solid`. This replaces the vestigial `shade` token, which was parsed and advertised in completions but rendered nothing. See decision #52.
- **Event-line `now` marker — a "today line".** `now` (§28.6b) draws a red vertical marker at the current date/time with a quick fade-in and hover reveal, so a live roadmap shows where "today" falls against its events.
- **Version-control diagrams gain the event-line visual system + branch hover** — branches read as an event-line-style timeline with hover spotlighting.
- **Pie charts avoid label collisions with radial leader lines** — crowded slices no longer overprint their labels (#37).
- **Sketch surfaces the authored tag-color name on each TagEntry.**

### Changed

- **Sequence participant order now follows first appearance in messages, not declaration order.** A bare participant declaration (`Name t: Group`) assigns a tag/type only — it no longer pins a column. Placement comes from the order the arrows reach a participant, so you can tag just the exceptions (an External or Customer) without dragging them out of message-flow order; use `position:` to pin one deliberately. This brings the renderer into line with the long-documented spec §2.2 ordering priority. See decision #51.

### Fixed

- **Clock digital time renders as fixed-width cells** so it stays uniform across WebKit and resvg (no more jitter between preview and export).
- **`legend-inline` on a chart type that can't host it now warns** ("not supported for this chart type; title and legend render stacked") instead of silently doing nothing or, on clock, erroring as if it were a zone row.
- **Sequence message labels no longer clip off the canvas at tight scale** (#35).
- **Boxes-and-lines diagrams stay inside the viewport, and collapse-all works.**
- **Function expressions evaluate without `new Function`** — CSP-safe, no dynamic code generation.

## [0.54.0] - 2026-07-20

### Added

- **Emphasis directives `highlight` / `dim` (sankey).** A chart-level way to push one element into the foreground or background while keeping every element's own hue — a red flow that recedes is still red. Resolves to a baked SVG opacity attribute, so it survives PNG/SVG export with no interactivity dependency. `dim <name>` recedes the named element(s); `highlight <name>` recedes everything outside the named element's flow closure. Shipped on `sankey` only; `family`'s existing `highlight` is unchanged and both now share one dim constant. Registering these also closed a pre-existing gap where `family`'s `highlight` had completions but no editor syntax highlighting. See spec §1.11, decision #49.
- **`default-rps` on infra now works.** It was parse-accepted, listed in completions, and read by nobody; it now sets the fallback entry RPS used when the `Edge`/`Internet` node omits an explicit `rps:` (an explicit `rps:` and the app's slider still win).
- **A light `./completion` subpath for editor integrations.** Autocomplete data — the per-chart-type directive registries and symbol extractors — now ships as its own entry point instead of only being reachable through `/advanced`. Anything building editor support can import it without pulling in the parsers and renderers: the new subpath's dependency closure is a fraction of `/advanced`'s. The same data remains exported from `/advanced` for existing callers.
- **Swimlane diagrams offer edge completions.** Swimlane was the one chart type with no completion descriptor at all, so its `->` edges and node references were never suggested. The reserved `~>` form is deliberately not offered — the parser rejects it (§27.8).

### Changed

- **Thousands separators are accepted consistently across every numeric chart type.** They already worked on bar/line/pie/funnel but `treemap` (never imported the shared number helper) and `sankey` (called it behind a regex that made the comma branch dead code) silently dropped a comma-grouped number to zero, and `goal` rejected it outright. All now normalize `1,240,000` → 1240000; malformed grouping (`1,24,000`) is named and rejected rather than truncated.
- Cycle edge labels are set at the same size as node labels rather than two points smaller, so they no longer read as secondary to the text they sit between.

### Fixed

- **Infra async edges no longer under-report downstream load 2×.** An async (`~>`) edge was parsed but never read by the compute model, so a sync+async fan-out — the guide's own canonical pattern — split traffic evenly and reported half the real load on each downstream. Async edges now carry the source's full rate and are excluded from the split sum, the caller's latency percentiles, and its availability. The long-dormant "splits must sum to 100%" warning (its validator had no callers) is now wired into the parser pass.
- **Multi-series data rows warn on surplus values instead of silently welding them into the label.** `Armor 50 60 70 80` against two series used to become an axis literally named `Armor 50 60`; it now warns and prints the quoted rewrite. The quoted escape hatch itself (`"Armor 50" 60`) was broken — it left the quote characters in the label — and is fixed. Single-value rows are unaffected: the last token is the value and the rest is the label, so `Day 1 8` stays label `Day 1`, value `8`.
- **An invalid trailing color on a sankey link keeps the link.** A misspelled color used to make the line match no link form, so it silently became a phantom node and the flow vanished, surfacing only as an unrelated "No links found". The color now resolves through the shared diagnostic path — the link is built and the bad token is named on its own line with a suggestion.
- **`layout` on c4 is rejected with a diagnostic** rather than silently accepted and ignored — C4 has one layered layout; use `direction-tb` / `direction-lr` for orientation.
- **An unsupported chart type that carries a title is now diagnosed instead of silently succeeding.** Since the title moved to line 1, a line like `bubble Q3 Results` parsed as a title-bearing declaration of an unknown type and returned no error at all; only a bare `bubble` was caught. Both `parseChart` and `parseExtendedChart` had the same too-narrow guard. The detection now distinguishes a bad type declaration from the three things that legitimately lead a file — data rows, directives, and link or container syntax — so `direction LR` and friends are not mistaken for chart types. Diagrams rendered through `render()` were unaffected: the router masked this via its inference fallback, so the fix matters to direct callers of the parser API.
- **Boxes-and-lines layout search is bounded by a wall-clock budget.** The candidate-generation loop ran every configuration unconditionally, so a pathological graph could search far past the point of usefulness. Generation now stops at a deadline (default 5 seconds, an order of magnitude above what a real diagram reaches) and scores the candidates it has. Exact scoring of the top candidates is untouched, so layout quality on ordinary diagrams is unchanged.
- **Body `fill-tint` (the default) now reads as clearly lighter than `fill-solid`.** The tint was a 70%-saturated mix that, under a full-strength colored stroke on large muscle shapes, was nearly indistinguishable from the solid fill. It now uses the canonical 25%-over-theme-base tint every other chart type shares, and mixes toward the theme surface so dark theme tints correctly.

## [0.53.0] - 2026-07-18

A language-consistency release. A five-dimension audit of all 37 chart types found the universal sections had quietly fallen behind the ten newest types, plus fifteen genuine drift points where the same idea was spelled differently depending on which chart you happened to be in. Everything below is the result. **Every legacy spelling still parses** — no existing diagram breaks — but a few defaults changed on purpose, listed under Changed.

### Added

- **State diagrams can finally be colored.** They were the one structural chart with no color channel at all: no tag groups, no metadata, and the old advice ("use edge colors") stopped meaning anything when edge color was removed language-wide. States now take the standard tag system — declare `tag Phase as ph`, then write `Draft ph: Intake` — and render with the same 25% tint and solid outline as org and boxes-and-lines, legend included, `active-tag` and the `fill-*` family included. A state diagram with no tags parses exactly as before.
- **`no-legend` works everywhere.** It used to exist only on the seven newest chart types, while data charts insisted the legend was always shown and the older tag charts offered no way to hide it at all. Any chart that draws a legend now accepts `no-legend`, and the space it occupied collapses rather than leaving a gap — which is what you want when a diagram is going into a slide.
- **One spelling for layout direction, on every chart that has one.** `direction-lr` and `direction-tb` are now canonical everywhere, replacing a split where some charts wanted `direction LR` and others only accepted a `direction-tb` boolean. They read as a single completion entry instead of a keyword plus a value popup, and the last one wins if both appear. The key+value form still parses.
- **Treemap can pin its coloring dimension in the source.** `active-tag <Group | HeatLabel | none>` matches map and boxes-and-lines; previously the choice lived only in the app's runtime switcher, so it never survived an export or a share link. Naming a non-first tag group now genuinely selects it, for both fill and legend.
- **Countdown accepts am/pm.** `at 6pm` and `at 6:30pm` work and normalize to 24-hour internally, matching what clock's `hours` already allowed. Writing `at 18:00` is unchanged.
- Groups start folded with a bare `collapsed` flag on the group line (`[Backend] collapsed`), the spelling block and sketch already used, now shared by sequence, infra, gantt, kanban, mindmap, PERT, state, c4, and event-line eras. A group whose name genuinely ends in "Collapsed" is untouched — the flag is matched in lowercase.

### Changed

- **Boxes-and-lines prints box values by default.** It was the lone chart where a numeric value you typed stayed invisible until you added `show-values` — the inverse of every other chart's "everything shows, subtract what you don't want" rule. Values now render; `no-value` suppresses them. `show-values` still parses and does nothing.
- **The tech-radar blip listing renders on every surface.** It was previously always on in CLI exports but hidden in the app unless you asked for it — the only feature in the language whose default depended on where it was being drawn. Suppress it with `no-blip-legend`.
- **When a treemap has both tags and `heat:` values, the heat ramp now colors it at rest**, matching map and boxes-and-lines. Treemap alone resolved this the other way round. The full order is heat → tag → branch, and `active-tag` overrides it.
- **A trailing color on a bracket's title line now sets the winner accent** instead of being ignored, matching goal and countdown. The bracket-only `accent <color>` directive still works and is no longer documented.
- Canonical spellings, with the old ones kept as silent aliases: gantt anchors with **`start-date`** (was `start`), sprint durations use **`sp`** (was `s`, which still means _seconds_ in timeline — the collision is why), clock and map time-cards take **`workweek`** (was `days`), goal suppresses notes with **`no-notes`** (was `no-note`), and treemap with **`no-value`** (was `no-values`).
- **The data-chart `title` directive is now an error.** The title is the first line, as it is on every other chart type; the directive was a leftover second way to say the same thing. The diagnostic points at the declaration line.
- **Version-control's `direction BT` is gone.** It parsed but rendered identically to `TB` — the "newest at top" layout it implied was never built.

### Fixed

- **Org and c4 were ignoring `direction` entirely.** Both accepted the directive and neither did anything with it: org's layout was hardcoded top-down and c4's rank direction was a literal constant at four separate places. Both now genuinely lay out left-to-right when asked. Their documented default of `LR` was also fiction — both have always drawn top-down, so the docs were corrected to `TB` rather than silently re-flowing every existing diagram.
- **Journey-map's `no-legend` never worked**: the renderer honored it, but the parser rejected the word as removed syntax before it could take effect.
- Flowchart's `orientation-vertical` is gone from completion and the docs — it was offered to authors but had no implementation behind it.
- ER's `notation` is documented honestly: crow's-foot is the default and `notation labels` is the one alternative. The long-documented `notation chen` never existed in the parser.
- The unnamed heat ramp is labeled `Value` in the docs, which is what it has always rendered as.

## [0.52.0] - 2026-07-16

### Changed

- **BREAKING: `solid-fill` is gone — the `fill-*` family replaces it.** Chart fill is now a three-way choice spelled as sibling directives: `fill-tint` (the default 25% tint with a solid intent-color outline, now spellable explicitly), `fill-solid` (full intent saturation — the exact successor to `solid-fill`), and the new **`fill-outline`** (no fill at all; shapes take the theme background and the color rides entirely on the outline, for a clean line-art look). The three are mutually exclusive — when more than one appears, the last one wins. `solid-fill` was removed outright with no alias: replace it with `fill-solid`. Charts whose fill _encodes data_ ignore the family entirely (map choropleth, infra severity tints, gantt progress, tech-radar blips), and a small group honors `fill-solid` but skips `fill-outline` because hollowing the surface would erase the chart (line/function area fills, sankey/chord ribbons). Everything else renders outline for real — bar, pie, polar, funnel, scatter, treemap (colored frames with matching label ink), radar and venn (stroke-only overlaps), quadrant, arc (including group bands), bracket (winner boxes, wells, capsules), body, clock (daylight/state tints stay — they're data), countdown, journey-map, PERT tornado bars, RACI, kanban wells, state group areas, sketch, goal (hollow meter with a colored rim), and heatmap (background cells with full-intent ramp strokes). See spec §1.9 and decisions #46–47.
- **Clock and map time-cards share one status indicator** — the open/closed state is a filled colored dot on both surfaces, replacing the clock board's earlier outline ring.

### Fixed

- **Every exported sankey SVG was malformed XML.** The internal emphasis-key separator embedded a raw NUL character in a `data-` attribute; XML parsers and `data:`-URI loaders reject the file (Safari refused to display it). The separator is now a printable Unicode character, so sankey exports parse everywhere.
- **Sequence diagrams no longer reserve a phantom trailing gap** — total width now ends at the last participant instead of carrying an extra message-gap of dead space.
- **Sketch rejects out-of-range `at:` coordinates** with a diagnostic instead of silently blowing the canvas up around a runaway point.
- **Editor highlighting keeps up with the liberal date grammar**: month-name date literals (`Jan 3`, `3 January 2026`) are colored as dates (#33), and bare-dash dates (`07-04`) tokenize as a single date literal instead of two numbers and a minus (#32).

## [0.51.0] - 2026-07-14

### Added

- **A map can show the current local time at each office.** Flag any map POI with `clock` (`poi Denver clock`) and it grows a live time-card above the marker — the local time, an open/closed status dot, and the weekday when it differs from yours. **You don't type the zone:** a named city derives its IANA zone from the bundled gazetteer (sourced from GeoNames, so a border city like Austin correctly reads Central, not Mountain). A bare-coordinate pin names its zone with the valued form `clock: America/Denver` (an IANA id or a fixed `clock: UTC+9`), which also overrides a city if you ever need to. Add header `hours 9-17` + `days mon-fri` for a per-pin availability window (evaluated in each pin's own zone), and `label: El Segundo` for a multi-word office name. Cards tick every second on live surfaces (app, Obsidian, web), keep clear of the frame edge, and bake a correct snapshot in PNG/SVG exports. See spec §24B.
- **Dates can be written however is natural — one grammar across every date-bearing chart.** Gantt, PERT, timeline, event-line, and countdown now all accept slash (`7/4`), bare-dash (`07-04`), and month-name (`Jul 4`, `July 4, 2026`) dates alongside ISO — previously each type had its own parser and most demanded full `YYYY-MM-DD`. Numeric slash dates are **US month-first** by default; a `date-order dmy` directive flips the whole document to day-first, and out-of-range values self-disambiguate (`13/2` → Feb 13). **You rarely need to type a year:** a bare month-day inherits it from an explicit `year 2026` directive, from a neighbouring full date (timeline/event-line roll across New Year; gantt/pert anchor to the project start), or — only when a chart has no full date at all — the current year, with a soft hint to pin it. `no-current-year` turns that last case into an error for teams that need reproducible output. Timeline/gantt era, marker, and holiday bands accept the liberal grammar too. Every existing ISO diagram renders byte-identically — this is an additive superset, no migration. See spec §2B.
- **Clock entries now take a single anchor — a city name, an IANA id, or a UTC offset — instead of a place-then-zone pair.** Type the place the way you'd say it (`London`, `NYC`, `Los Angeles`) and a bundled gazetteer resolves it to the canonical zone and city; an explicit IANA id (`Europe/London`) still works for exactness; and a raw **UTC/GMT offset** (`UTC+5:30`, `GMT-3`) gives a _fixed_ zone that never observes DST — it carries a "no DST" marker and draws no sun line. Ambiguous city names error with the candidates; unknown ones are skipped with a did-you-mean hint. The old two-token `<place> <IANA>` form is gone; write `Europe/London as UK team` or just `London`.
- **Countdown can pin its target to a fixed time zone.** A new `tz <IANA>` directive (`tz America/New_York`, `Asia/Kolkata`, `UTC`) anchors the authored date/time to that zone so every viewer sees the _same_ remaining time and the count no longer drifts when the host carries their laptop across zones — ideal for a shared launch or livestream page. Without it, bare dates/datetimes stay viewer-local (each person's own deadline), unchanged. The footer shows the in-zone time plus a `UTC±` tag.
- **The countdown target ring now flashes subtly.** The bright ring around the target chip does a slow opacity/stroke-width breathe on live surfaces (app, Obsidian, web) so the destination pops out of a warm approach ramp. PNG/image exports bake the first frame; honours `prefers-reduced-motion`.
- **The error fall-through card now links to the online documentation**, and the link is always present (there's nothing to toggle on the failure card). It deep-links to the chart-type guide (`diagrammo.app/docs/chart-<type>/`) when the type is recoverable from the broken source — the first line usually still declares it — and falls back to the docs landing page otherwise. Present on both the SVG card (embeds/exports) and the HTML card (`/auto`, `<dgmo-diagram>`).
- **Every embed toolbar button can be turned off individually.** `showSource`, `showCopy`, `showExpand`, and `showOpenInEditor` are now fully independent — turning off the source-view toggle no longer removes copy/expand/open (they render as a plain overlay toolbar), and any single button can be shown or hidden on its own. Exposed on every surface: `renderDgmoBlock`/`buildDgmoBlockHtml` options, the `/auto` script config (`data-config` + per-element `data-show-source` / `data-show-copy` / `data-show-expand` / `data-show-editor-link`), and the `<dgmo-diagram>` element (`show-source` / `show-copy` / `show-expand` / `show-editor-link` attributes). When no button is enabled, no toolbar is emitted.

### Changed

- **An open embed source panel now collapses on its own once you move on.** When both the pointer and keyboard focus leave a block whose `</>` source view is expanded, the code panel closes automatically — the expanded source no longer lingers on the page after you're done with it. Applies to the doc-site wrappers (remark client) and the `/auto` + `<dgmo-diagram>` surfaces; clicking the toggle still works as before while you're on the block.
- **Clock horizontal boards (`direction lr`) are cleaner and easier to scan.** Subtle vertical dividers (same shade as the card border) now separate the columns; each column's detail list (place · availability · sundown) is **bottom-aligned** across the board so a title that wraps to two lines no longer pushes its icons out of row with the others; and the digital time is larger, with the seconds and am/pm sized up and pinned to the digits' top and baseline so the trio reads as one block.
- **Embedded-diagram toolbar is now an overlay** pinned to the diagram's top-right corner instead of a reserved row below the chart. The hover-reveal icon strip (source / copy / expand) no longer adds layout height, so an embedded block is exactly as tall as the chart it renders.

### Fixed

- **Countdown recurring glyph no longer renders as a squiggle.** The "repeat" icon beside a recurring event's footer was drawn from Lucide's four separate `<path>`s flattened into one string, which turned the bottom arrow's leading move into a _relative_ one — it landed off the icon. The subpath is now absolute, so the glyph reads as the intended two-arrow repeat mark.
- **Event-line: dots now sit at their true calendar position.** Clustered same-side events were being slid horizontally so their cards wouldn't overlap, which pushed dots off their date (e.g. a Jan 15 event rendering at 20% of the span instead of 4%). Dots now hold their exact date-proportional x and card collisions resolve by stacking into deeper lanes (each with its own vertical leader) instead. Dense clusters therefore grow taller rather than distorting the timeline; wide panels still widen the whole axis to relieve crowding to scale.

## [0.50.2] - 2026-07-13

### Changed

- **Embedded diagrams now have a transparent background by default**, so they blend into the host page — Obsidian, the doc-site wrappers, any surface — instead of showing a mismatched dark or light rectangle behind the chart. Standalone PNG/SVG exports are unaffected (still opaque). Background-meaningful types like `map`, whose background _is_ the ocean, stay opaque automatically. Embedders can force either behaviour with the block `background: 'transparent' | 'opaque'` option (`renderDgmoBlock`), and `normalizeSvgForEmbed(svg, { background })` exposes the same control directly.
- **Line charts now auto-fit the y-axis to the data by default** instead of forcing a 0 baseline. The axis spans a padded min→max window across all series and both y-axes, so a tight, high-valued series (e.g. a 315→395 lb strength log) fills the plot rather than hugging the top of a 0-based scale. Add `no-auto-y` to restore the 0 baseline. Line-only — bar charts keep the 0 anchor (length encodes magnitude); non-negative data never fits to a negative floor.

### Added

- **Countdown: a years-strip tier for targets more than three years out**, giving distant countdowns a legible long-range layout instead of an unreadable day count.

### Fixed

- **Clock: digital time width is pinned** so the `:SS` and am/pm segments hug the digits instead of drifting as the value changes.

## [0.50.1] - 2026-07-13

### Fixed

- **Countdown (and any large-text chart) no longer has its top clipped in responsive embeds** (Obsidian, remark-based wrappers). The embed normalizer sized every text box at a fixed height regardless of font-size, so the 40px title and 96px hero landed a hair below the tightened viewBox and browser font metrics tipped them into a clip. Text extent is now font-size-aware.

### Changed

- **Countdown recurring-event glyph is now the Lucide `repeat` icon** — matching the icon set the app and Obsidian already use — replacing the hand-drawn double-arrow.

## [0.50.0] - 2026-07-12

### Added

- **New `countdown` chart type (dynamic, live-ticking).** Count down to — or up from — a target date across every rendering surface, with a distance-as-colour band, a short-span compact layout, recurring-event support (including Nth-occurrence templates), and contextual editor highlighting for the recurrence line.
- **New `clock` world-clock chart type.** A live ticking board of world clocks across time zones, for standups, launch windows, and follow-the-sun coverage.
- **New `bracket` chart type.** Single-elimination tournament brackets with match enrichment (scores, tags, commentary, home marker), colored rounds, and layout directives.
- **New `goal` chart type.** Now/target progress with three faces, a note block, traffic-light coloring, `no-note`/`no-auto-color` opt-outs, and an auto-fit layout.
- **Swimlane lanes now own their edges** — a `lane-blocks-own-their-edges` grammar with synced anchors keeps cross-lane connectors attached correctly.
- **Flowcharts honor the space form of `direction LR` / `direction TB`.**

### Changed

- **Sketch edge routing rebuilt.** Edges route around intervening shapes, minimize edge–edge crossings, draw a visible hop where two lines cross, snap to a fixed per-side port grid, and declutter overlapping labels along their own curves with a glyph halo instead of a background rect. Shapes nudge off non-incident edges at layout time.
- **Bracket export/preview canvas sizes to content** instead of a fixed 1200×800.

## [0.49.0] - 2026-07-10

### Added

- **New `body` anatomy chart type.** Render the human body — male or female, front or back — with individually colorable muscle groups over a skin layer, for fitness, medical, and educational diagrams.
- **New `sketch` chart type.** Freeform org-style node cards (header rule + tag rows), group containers, and edges that snap to discrete ports and attach at facing-side midpoints; supports indented `>` markdown shape descriptions, a `no-descriptions` directive, and neutral edges that only take color from their own tag.
- **Family charts gain a full presentation batch.** Divorce lines, a deceased marker, child sorting, generation grouping, a `?` placeholder for unknown people, and lineage highlighting that dims everyone outside the highlighted bloodline.
- **Family generations now zebra-shade under `generations`.** Alternating generations get two rounded gray bands (matching the kanban/RACI row-band convention) so the tree reads rank by rank.
- **`no-daggers` option for family charts** hides the deceased marker for audiences where the dagger reads as morbid.
- **Solid-fill directive support for line and event-line charts.**
- **Full-screen expand button on the standard embed block toolbar**, so any embedded diagram can be opened edge-to-edge.
- **Map POI references resolve by display label** (e.g. reference a city by its name), erroring clearly when a label is ambiguous.
- **Heatmap axis labels are interactive** — hover to emphasize a row or column, click to pin the highlight — and cell value labels now scale to fill their cell.
- **Funnel charts show conversion percentages** with colored side labels and a `no-percent` opt-out.
- **Scatter charts size bubbles by area** (with a pane-fit budget) and highlight a bubble, its label, and leader line on hover.
- **Pie and treemap label polish** — pie highlights a segment's label and leader on hover; treemap sunburst gains two-line tonal labels and a wide-segment fix.
- **Arc diagrams gain group-aware coloring, collision-safe labels, and a vertical orientation.**

### Changed

- **Funnel charts redesigned** — contiguous bands with values centered inside each band, larger colored side labels, and a responsive layout so labels never clip at any pane size (no more leader lines).
- **Flowchart branches now render in source-definition order** rather than a reordered layout.
- **Infrastructure edges can now target a `[Group]` container** directly (#29).

### Fixed

- **Family chart connector cleanup** — marriage bars connect through the name-header center at a uniform height, a union's shared bus trunk dashes only when all children are adopted (and stays solid for a single adopted child), the `?` placeholder gets a solid border with a fainter fill instead of a dash, edges are occluded behind dimmed cards during lineage highlight, and a stray trailing `adopted` token after metadata is stripped.
- **Sketch rendering fixes** — collapsed group cards styled like a plain node, opaque edge-label halos so lines don't fade behind labels, edge labels centered on the line, type badges visible in solid-fill mode, and description text using the label color.
- **Invalid embed blocks now render the standard error card** instead of a blank box.
- **Solid-fill legibility improved on grouped arc bands and nested blocks.**
- **Radar and pie sizing fixes** so labels and radius survive a narrow canvas (radar value labels sit outside the web with per-series color).
- **The CLI resolves the bundled MCP server by absolute path** rather than relying on `PATH`.

## [0.48.2] - 2026-07-06

### Fixed

- **Embed source panel no longer reflows the diagram when opened.** The standard block's one-shared-frame (border + padding) was applied only while the source was open, so toggling code on added a 1px border and padding that shrank the `width:100%` SVG and shifted the icon toolbar inward. The frame box is now reserved at all times with a transparent border; opening the panel only paints the border color in. Diagram dimensions and toolbar position are identical open vs closed — a more finished expand/collapse. Affects every embed surface (marketing gallery, docs wrappers, Obsidian, `/auto`).

## [0.48.1] - 2026-07-06

### Changed

- **Embedded charts now dim on hover to match the app.** The baked-CSS hover for the data-chart family (bar, pie, funnel, heatmap, polar-area, scatter) used a faint `saturate`/`brightness` lift on the hovered group — imperceptible on muted fills, so an embedded chart (doc site, Obsidian, browser-opened `.svg`) read as having no hover feedback at all. Hovering a mark now fades every other category to `opacity: 0.18`, mirroring the desktop app's live hover exactly. The `:hover` self-emphasis floor is retained. Safe with no JavaScript: these renderers set no inline opacity on marks, so the baked `<style>` rule wins.

### Fixed

- **C4: bare text after `Name is a <type>` is again a hard error** instead of being silently dropped. After decision #28 (0.43.0) deleted the `E_*_REMOVED` diagnostic family, a non-`key: value` tail such as `User is a person Handles all requests` silently lost the trailing text (data loss). The tail now raises a parse error naming the fix (`description: …`), and — like other C4 parse errors — the diagram does not render until it is corrected. Use `User is a person, description: Handles all requests`.

### Added

- **Frozen-palette CI guard.** A test now pins the 11 recognized color names (`RECOGNIZED_COLOR_NAMES` + the `colorNames` resolver map) to their exact literal list, so adding/renaming a palette color (a breaking grammar change) fails CI rather than slipping in silently. Documents the decision-#17 invariant that was previously only asserted by prose.

## [0.48.0] - 2026-07-05

### Changed

- **BREAKING: the package is now ESM-only.** The CommonJS build (`dist/*.cjs`) and the `require` export conditions are gone; every entry resolves to its ESM output. All first-party consumers (the remark plugin and its host wrappers, the app, Obsidian, the site, and `@diagrammo/dgmo-mcp` as of its ESM release) already import the ESM build, so nothing in the ecosystem changes. External code still using `require('@diagrammo/dgmo')` must switch to `import`. The CLI (`dgmo`) is unaffected — it ships as its own self-contained binary. Dropping the duplicate CJS bundles removes ~12 MB from the unpacked package.
- **Raw `src/` is no longer published.** The tarball shipped the full TypeScript source (~5 MB) that nothing referenced at runtime (the `exports` map points only at `dist/`; map data is served from `dist/map-data/`). Removed from the published `files`.

## [0.47.0] - 2026-07-05

### Changed

- **Smaller bundles for hosts that import multiple entry points.** `index`, `block`, and `advanced` now share one code-split render pipeline (ESM) instead of each shipping a self-contained ~2.5 MB copy. A downstream bundler (esbuild / Rollup / Vite) that pulls more than one of these keeps a single copy of the pipeline — the Obsidian plugin's bundle drops from ~8.5 MB to ~4.0 MB (it imports all three). No API change; the CJS builds stay self-contained (esbuild can't code-split CJS, and `require` consumers don't bundle).

## [0.46.0] - 2026-07-05

### Changed

- **`/auto` and `<dgmo-diagram>` adopt the standard embed block (BL-114)** — both browser drop-ins now emit the canonical chrome from `@diagrammo/dgmo/block` instead of their bespoke source panel: `figure.dgmo` wrapper, hover-reveal wordless icon toolbar (`</>` view source · copy · open-in-editor) in a reserved footer row, source hidden behind a native `<details class="dgmo-source-wrap">`, and one shared frame around chart + code while the source is open. Copy still copies the raw DGMO source and the editor link keeps its UTM-tagged share URL. Errors now render as the standard `.dgmo--error` card (message + offending source, `role="alert"`) on both surfaces, replacing the old `.dgmo-error-banner`. The old chrome classes (`.dgmo-source-panel`, `.dgmo-source-toggle`, `.dgmo-source-body`, `.dgmo-source-actions`, `.dgmo-btn*`, `.dgmo-chevron`, `.dgmo-error-banner*`) are gone from both surfaces and from `dist/auto.css`, which now bundles `BLOCK_CSS` plus a `.dgmo-theme-dark`-scoped copy of its dark-mode rules.

### Fixed

- **Baked hover no longer fails on tag-group names with spaces or parentheses** (e.g. `Residents (millions)`). Legend markers now carry the same slug the marks use, and the hover injector re-slugs defensively, so `render()` no longer throws `Invalid selector` on such diagrams when a DOM is present.
- **Concurrent renders across two bundle copies no longer race on DOM globals.** Hosts that load both `@diagrammo/dgmo` and `@diagrammo/dgmo/block` (two self-contained bundles) could see one copy tear down `globalThis.document` mid-render of the other (`document is not defined`). The jsdom-globals ref-count is now shared across copies via a `Symbol.for` slot.

## [0.45.0] - 2026-07-05

### Added

- **Standard embed block (`@diagrammo/dgmo/block`)** — the one canonical "diagram + source chrome" every embed surface now shares (remark-dgmo and its five host wrappers first; `/auto`, `<dgmo-diagram>`, MCP reports, site, and Obsidian to follow). The diagram is the star: a slim wordless icon toolbar (`</>` view source · copy · open-in-editor) sits below the chart and only fades in while the pointer is over the diagram itself; source stays hidden behind a native `<details>` (zero-JS toggle); opening it draws one shared frame around chart + code so the source reads as part of the figure. Ships `renderDgmoBlock()`, `buildDgmoBlockHtml()`, `errorBlockHtml()`, `BLOCK_CSS`, and `dist/block.css` (also exported as `./block.css`).
- **`LIGHT_ROLE_STYLES`** in `@diagrammo/dgmo/highlight` — light-background companion to `NORD_ROLE_STYLES` for static source display, with a parity test tying both maps to the block stylesheet's `.dgmo-tok-*` rules.

## [0.44.1] - 2026-07-04

### Fixed

- **event-line / block**: removed the opaque full-canvas background rect. Both types now rely on the SVG's CSS `background` (and resvg's background option for PNG) like every other chart type, so transparent-theme and Obsidian embeds blend with the host instead of showing a dark box.

## [0.44.0] - 2026-07-04

### Added

- **`<dgmo-diagram>` web component** — render diagrams client-side in any HTML page (Hugo, Jekyll, MkDocs, plain HTML) via a `<script>` tag + custom element. New `./element` entry plus a self-registering `dist/element.js` bundle; map diagrams lazy-fetch their geo data so the base bundle stays lean.
- **Baked pure-CSS hover** — exported SVGs carry hover emphasis with zero JavaScript (`bakeHover` in `render()`), across the connection, tag-group, and cross-free chart families.
- **Portable view-state directives (BL-111)** — source-native markers reproduce a configured view anywhere the `.dgmo` travels: `collapsed: true` (mindmap / sequence / state / kanban / gantt / infra), `lane-by <group>` (timeline / gantt / kanban), `color-by-depth` (mindmap), `no-semantic-colors` (er), and honored `hide` (org / sitemap).
- **Treemap radial (sunburst) mode** — a bare `radial` flag renders the hierarchy as a multi-ring sunburst.
- **Multi-series radar** with legend-hover emphasis.
- Dual-axis line charts: hovering a y-axis label emphasizes its series.
- Enumerable diagnostic registry plus a `dgmo diagnostics` CLI command.

### Changed

- **BREAKING**: removed the `chord` chart-type keyword. Use `arc` with `layout chord` for circular / chord layouts.

### Fixed

- Swimlane: blocking boxes shifted out of back-edge corridors.
- Map: arrowheads tagged so legend hover keeps matching arrows lit.
- Arc / block: exported SVG sized to content instead of a fixed canvas.

## [0.43.0] - 2026-06-29

### Added

- **Rich date handling for timelines + event-lines** — BCE/CE years, sub-minute (seconds) precision, and formatted date subtitles, so historical and high-resolution timelines render to scale and read correctly.
- **Event-line `TBD` / future events** — a `TBD` date marks a not-yet-scheduled event; its position is inferred from source-order dated neighbors (interpolated into the gap with a "somewhere in here" whisker, or parked past the last dated event as an open-horizon dashed tail). Consecutive TBDs sharing a gap fan evenly.
- **Event-line** — the whole collapsed-era area is now clickable to expand; out-of-order event dates emit a warning.
- **Pie / line directives** — `hole` + center-total for pie; line fill.
- **Bar** — stack/group block headers; series on a bare bar is now rejected with clustered render wired in.
- **Arc / chord** unified behind a single layout directive (both keywords stay).
- **Solid-fill directive** honored across all fillable chart types.
- **Map** — route arcs bow outward from the route polygon.
- **CLI** — the installer now copies the sibling Claude Code slash commands (`/dgmo-diagram-this`, `/dgmo-document-project`, `/dgmo-codebase-report`), and ships a Codex skill variant of the codebase-report command.

### Changed

- **Chart-type consolidation (50 → 44)** — legacy chart-type aliases were de-surfaced and `bar-stacked` hard-removed as a distinct type; `area`, `doughnut`, `bar-stacked`, `multi-line`, `rasci`, and `daci` are no longer separate types (use the directive forms on their parent types). `language-reference.md` is now canonical-only (#23–28).
- **Event-line** — removed the spine date-tick ruler; crisper axis-break squiggle and cleaner TBD cues.

### Fixed

- **version-control** — prevent bottom clipping of diagonal commit labels.
- Consistent collapse bar across box chart types.
- **journey-map** — emotion-area framing + thought-bubble headroom.

### Removed

- Deprecated-syntax back-compat layer and legacy chart-type aliases (pre-1.0 cleanup, #28).

## [0.42.0] - 2026-06-26

### Added

- **D3 data-chart engine** — all data chart types (bar/line/pie/doughnut/area, sankey, chord, scatter, heatmap, funnel, radar, polar-area, function) now render through hand-built D3 renderers, replacing the previous ECharts engine. Full 15/15 coverage.
- **Dual y-axis line charts** — a grouped `series` block assigns series to a left or right axis, so two different scales share one line chart (§15.1.1).
- **Chart interaction model** — axis-projection hover (a crosshair that triggers across the whole plot, not just empty space), cursor→chart highlight, and on-axis values that read as emphasized ticks instead of tooltips; plus per-series tinted value labels and series-focus emphasis.

### Changed

- **Value→colour/size/width ramps are channel-named (decision #20) — BREAKING.** The ramp directive and its per-element key now share the _visual-channel_ word. boxes-and-lines: `box-metric`/`value:` → **`heat`/`heat:`**. map: `region-metric` → **`region-heat`** (`heat:`), `poi-metric` → **`poi-size`** (`size:`), `flow-metric` → **`flow-width`** (`width:`); `no-region-value` → **`no-region-heat-value`**. Each map element accepts exactly one channel key — a wrong-channel key (e.g. `size:` on a region) is now a hard error. treemap (`heat`/`heat:`) is unchanged — it was the reference pattern. No migration: the old tokens are unrecognized.
- **Event-line** — legend mute-to-dots, collapsed-era centering + hover fix, date-in-card layout, focus interactions, and tag defaults.

### Removed

- **ECharts removed — D3 is the only data-chart engine — BREAKING.** The `--engine` CLI flag and the `engine` option are gone; charts that rendered via ECharts now use the D3 renderers above.

## [0.41.0] - 2026-06-25

### Changed

- **Event-line eras are now indentation containers** — member events indent beneath the `[Name]` bracket (the same nesting idiom as org / version-control), replacing the 0.39.0 flat run-delimiter form. An indent-0 event sits outside any era; a dedent to indent 0 ends the open era. Old flat sources still parse (their events read as era-less — valid, not an error). Reverses decision #19.2 (#21).

## [0.40.0] - 2026-06-25

### Added

- **Event-line + block gallery examples** — representative `.dgmo` fixtures now ship in the package, so `get_examples('event-line')` / `get_examples('block')` and few-shot tooling return real starters for these types.

### Changed

- **Event-line** — collapsed eras render better: the summary card anchors at the date-span midpoint with a bracket stretched across the full member range, an axis-break glyph marks the folded span on the spine, the member list no longer truncates, and event-line widths adapt to content.

## [0.39.0] - 2026-06-25

### Added

- **Event-line chart type** — an annotated narrative timeline: a horizontal spine of point events, each a dot with a date caption and a leader to an org-style card, auto-alternating above/below. Distinct from `timeline` (to-scale axis with eras/markers/ranges); event-line is point events with rich prose, optionally not to scale. Supports **eras** (`[Name]` run delimiters) that bracket a contiguous run of events; an era can **collapse** to a single summary card (bulleted member list, tag-colored) with an on-spine `⊓` bracket marking its span, and expand again live in the app. `no-scale`, `side above|below`, `no-box`, `no-legend` directives.
- **Version-control chart type** — a VCS-agnostic commit DAG drawn as parallel branch lanes (the git/Mercurial/SVN branch-and-merge picture) in a "metro map" visual. Keyword-less grammar (a bare top-level line is a branch, a bare indented line is a commit); only `merge` and `cherry-pick` are required verbs. At parity with Mermaid `gitGraph` and beyond (HEAD / remote-tracking / ahead-behind, `rebase`/`reset`/`revert`/squash, step notes).
- **Block chart type** — an author-controlled grid of rectangular blocks with nested, collapsible containers, for diagrams where the 2-D arrangement _is_ the meaning (system/hardware/architecture layouts). Containment over edges; columns inferred from placement; `_` for empty cells.
- **Swimlane chart type** — cross-functional / BPMN-style swimlanes: lanes, `[Phase]` columns, and in-arrow labels.

### Changed

- **Treemap** — vertical labels for tall-narrow cells with descender-safe value spacing.

## [0.38.0] - 2026-06-24

### Added

- **Treemap chart type** — nested rectangles sized by value for hierarchies (budgets, disk usage, portfolios). Color by category (`tag`), by a value heatmap (`heat:` + a data-aware diverging/sequential ramp), or by branch; the desktop app adds a live tag/heat/branch switcher, drill-to-zoom that keeps the containing box for context, and a legend gradient-scrub hover. `depth N` and `no-*` opt-outs supported.

### Changed

- **Treemap drops `other-below`** — the small-leaf rollup into an "Other" bucket was removed; small children now render as their own cells (with a lower label-font floor so tight labels still fit). The directive is recognized but ignored with a warning so older sources don't break.

## [0.37.0] - 2026-06-23

### Changed

- **Simpler map route syntax** — route legs drop the `style:` header and use a glyph-only leg shape (e.g. `A ~> B`); silent-case handling is tightened so ambiguous routes no longer render unexpected connectors. Existing `style:`-header routes should migrate to the glyph form.
- **AI surfaces ask when the chart type is ambiguous** — the AI-core authoring guidance now instructs assistants to ask the user which chart type they want rather than guessing when the prompt is unclear.

### Added

- **Map edge value-on-hover** — hovering a weighted map edge shows its value via a native tooltip.

### Fixed

- **Map callout leaders route toward open water** instead of taking the shortest hop into crowded land, reducing label collisions.
- **Heavy map edge labels sit beside the stroke**, not on top of it, so thick connectors stay legible.
- **Infra parser** now handles quoted-name aliases, chart-type-keyword node names, and indented tags.

## [0.36.0] - 2026-06-23

### Changed

- **App-aware output for AI-generated diagrams** — the bundled `dgmo` skill now decides where a generated diagram goes based on whether the Diagrammo desktop app is installed (via the new `check_app_installed` MCP tool in `@diagrammo/dgmo-mcp` ≥0.4.0). With the app installed, the AI saves the `.dgmo` source and opens that file live in the app — in-app edits autosave back to it — instead of defaulting to an online share URL. Without the app, it falls back to the share URL. The `.dgmo` source is always saved, and a PNG/SVG is rendered only when explicitly requested.

## [0.35.0] - 2026-06-22

### Added

- **One-step AI setup — `dgmo install`** now sets up every AI assistant on your machine in a single command. With no target it auto-detects Claude Code, Codex, Claude Desktop, Cursor, Windsurf, and Copilot and configures each one non-interactively (no prompts). The CLI is the only binary you install: a new `dgmo mcp` subcommand provides the MCP server (so client configs point at `dgmo mcp` — there's no separate `dgmo-mcp` package to install). Cursor and Windsurf are wired as full MCP clients; flags `--scope user|project` and `--dry-run` are available.
- **Stays current** — `dgmo install` upgrades the MCP server to the latest; via Homebrew the server is bundled and upgrades together with `brew upgrade dgmo`. `DGMO_MCP_LATEST=1` makes `dgmo mcp` always fetch the newest server at launch.

## [0.34.0] - 2026-06-22

### Added

- **Legible boxes-and-lines edge labels, regardless of length or layout** — connector labels follow a priority ladder: (1) wrap long text onto up to 3 lines (hard-break + ellipsis bound the box), (2) if the box still overlaps a node, slide it along the line and then a small perpendicular offset into clear space while staying proximal, (3) as a last resort, re-run the layout reserving label space so a gap opens. Placement moved from the renderer into the layout (a new `label-placement` pass), and labels now paint in a dedicated layer above the nodes so a box can never clip them.

### Changed

- **Edge-label halo restyled** — borderless and semi-transparent, so the connector line stays faintly visible behind the label while the full-opacity text on top stays crisp.

## [0.33.0] - 2026-06-21

### Added

- **Multi-word quoted tag-group names** — `tag "Trust Zone" as tz` is now accepted. The display name is preserved for the legend label while a DOM-safe slug (`trust-zone`) is used wherever the name becomes a `data-tag-*` attribute, entity metadata key, or `active-tag` match target. Single-identifier names stay byte-identical. Threaded through every tag-group-consuming chart type.
- **Boxes-and-lines tier-band grouped layouts** — grouped diagrams resolve into ordered disjoint rank bands with peripheral back-edge routing, fixing the back-edge "balloon" and cross-tier collisions. Additive layout candidate gated on strict badness; no gallery drift.
- **Map place discoverability** — `searchMapLocations()` API and a `dgmo map search` CLI command resolve human place names (e.g. "New York") to paste-ready map tokens; map authoring tips steer flights toward IATA codes.
- **Journey-map persona richness** — persona accepts a §1.5 trailing-token color and supports bullets + inline markdown in the description.

### Fixed

- **sitemap** — sub-pages nested inside a container now raise an error instead of silently mis-nesting.

### Changed

- Expanded per-type authoring TIPS: boxes-and-lines categorical tag-group examples, richer journey-map / kanban / sitemap styling guidance, sequence section guidance.

## [0.32.1] - 2026-06-20

### Changed

- **Authoring TIPS quality pass** — rebalanced the per-type styling TIPS from syntax-restating toward communication/visual-quality guidance (the established house style), and refined them from a full no-tips-vs-tips A/B sweep across the renders. Notable fixes: slope no longer advises a recolor that collides with the auto-palette; pert drops a no-op `default-confidence` clause; arc/wordcloud name the real layout levers (`order appearance`, `size <min> <max>`); ring keeps values in the band label. Docs-only — no API or render-behavior change.

## [0.32.0] - 2026-06-20

### Added

- **Named-palette color enforcement** — diagram colors must now be one of the 11 named palette colors. Hex (`#e6194b`) and CSS color names (`crimson`) are rejected with a `Nearest: <name>` hint, so authoring tools fail fast instead of silently falling back. Wired through every chart parser.
- **Boxes-and-lines focus mode** — a 1-hop neighborhood transform that isolates a node and its immediate connections; opt-in layout-search progress hook.
- **Mindmap parent→child tag cascade** — a tag value on a branch flows to its sub-nodes.
- **Per-type authoring TIPS** — every one of the 35 chart types now carries a styling-tips block in the language reference (consumed by the MCP per-type guidance slice).
- **Richer map context labels** — country labels dodge collisions, respect proximity, and adapt to zoom.

### Fixed

- **Flowchart structural integrity** — a node carrying an unsupported trailing suffix (e.g. a tag-style `(Denied) s: Denied`) is salvaged with a warning instead of silently dropping the node _and_ its edge; a leading-arrow continuation line (`(Start)` then `-> Next`) now attaches to the previous node instead of orphaning it.
- **function** — a curve whose name begins with `x` (e.g. `x / 2: x / 2`) no longer collides with the `x <min> to <max>` range keyword and gets silently dropped.
- **bar** — plain `bar` given multiple series now warns (use `bar-stacked` / `multi-line`) instead of silently rendering only the first series.
- Timeline horizontal fit, mindmap canvas fit, scatter legend spacing, org focus-icon contrast, sequence participant interleave, map antimeridian POI-frame clamp.

### Performance

- Map region rings/bbox caching; boxes-and-lines layout ~27% faster via identical-output scoring fixes + pre-score sort.

### Changed

- Internal parser refactors: shared `makeFail()` diagnostic accumulator, chart-type registry min-dimension formulas, theme-base-bg helper (arch-review stories 111.2–111.5).
- Documentation: timeline events documented date-first; flowchart node color is automatic-by-shape (no tags/metadata); RACI/sitemap/c4 example fixes; stale gallery fixtures repaired.

## [0.31.0] - 2026-06-18

### Added

- **CLI colorful ASCII banner** — `dgmo` prints a slate-palette-derived gradient logo.
- **`autoTagColorCycle` export** (`/advanced`) — the canonical categorical color
  order, so consumers can match the engine's auto color-pick.
- **Boxes-and-lines `layout` coordinate block + pinned-layout bypass** — supports
  the desktop canvas editor: explicit per-node coordinates are honored (and kept
  on-canvas), including when a flat group is collapsed.
- **Card convention module** (`utils/card.ts`, `utils/visual-conventions.ts`) —
  shared card-rendering primitive (Story 111.1), adopted by the sitemap renderer.
- **Journey-map persona `color:`** — same-line `persona Name color: <token>` form
  (pipes were removed in 0.18.0).

### Changed

- Unified auto color-pick order to an RGB-seeded max-contrast cycle.
- Sharpened `slope` and `map` chart-type descriptions for selection accuracy.

### Fixed

- **Multi-map pages** — SVG `<def>` ids are namespaced per render so multiple maps
  on one page no longer ghost each other's gradients/masks.

## [0.30.0] - 2026-06-15

This release **freezes the DGMO language and locks the public API** ahead of
1.0 — the deprecated-but-working syntax forms are removed and the unstable
`/internal` entry point is retired. It contains **breaking changes**; most are
graceful (the diagram still renders best-effort while emitting a structured
error), and `dgmo migrate` covers the data-row comma change.

### Removed (breaking)

- **`/internal` subpath entry point.** Long deprecated (its banner said
  "removed in 0.17.x"); import unstable symbols from `@diagrammo/dgmo/advanced`
  instead — it is symbol-identical and documented as a permanent no-semver
  surface.
- **Gantt legacy scheduling syntax** (`parallel`, positional/explicit-date
  duration forms) → `E_GANTT_LEGACY_REMOVED`. Use the v2 arrow scheduling
  syntax; `duration:` / `start:` are canonical and unchanged.
- **Comma-separated data-row values** → `E_DATA_COMMA_REMOVED`. Data rows are
  space-separated; thousands separators are dropped (use `1_000` underscore
  grouping if needed). Run `dgmo migrate` to convert existing diagrams.
- **Bare `description <text>`** (no colon) → `E_DESCRIPTION_BARE_REMOVED` across
  infra/c4/sitemap/mindmap/journey-map. Use `description: <text>`.
- **PERT `analysis` directive** → `E_PERT_ANALYSIS_REMOVED` (was already inert).
- **Timeline positional duration** (`30d`) → `E_TIMELINE_BARE_DURATION_REMOVED`;
  `duration:` is now the canonical form.
- **C4 bare same-line `description`/`tech` tail** → `E_C4_BARE_TAIL_REMOVED`.
  Previously the bare form was silently dropped (real data loss); it now errors
  and the colon form is required.

### Changed

- **Auto-assigned tag colors.** A bare, uncolored tag value now receives a
  deterministic categorical palette color via a per-group finalize pass;
  explicit colors always win and are never reused.
- **Public API surface locked.** `chartTypes`, `ChartTypeMeta`, and `MapData`
  are promoted to the stable root (`@diagrammo/dgmo`). `/advanced` is documented
  as the permanent no-semver firehose. API.md drift fixed (slate is the default
  palette; previously-missing root exports and the `./pert` subpath documented).

### Added

- **AI authoring-guidance layer** — `AI-CORE` styling guidance plus per-type
  authoring tips, delivered to the static surfaces and the MCP per-type slice.

### Performance

- **Map.** Memoize projected region geometry across recolor; bbox pre-filter in
  `fillAt` cuts `layoutMap` by ~36%.

### Fixed

- **Map framing.** Tuck Alaska/Hawaii insets under the coast (not the canvas
  floor) and enlarge them; tall-pane albers-usa framing sinks the insets and
  nudges CONUS up; region labels are cleaned-or-dropped instead of trailing
  spaghetti leaders.

### Tests

- Added parser unit tests for `arc`, `slope`, and `wordcloud`; fixed the
  coverage glob that tried to parse `src/map/data/README.md` as JS.

## [0.28.0] - 2026-06-10

### Changed

- **New boxes-and-lines layout engine.** Boxes-and-lines diagrams now lay out
  with a placement-search engine (multi-seed dagre placement scored on the
  rendered spline geometry — true crossings, line overlaps, and edges piercing
  node boxes) instead of the previous layered engine. Across the test corpus it
  roughly halves the combined badness (fewer line crossings and fewer lines
  stepping on each other), keeps groups as readable bands, and stays stable on
  edit and collapse (small change → small visual change). Cycle-closing edges
  route as smooth peripheral swoops. Parallel edges and node notes are fully
  supported. This changes the geometry of existing boxes-and-lines diagrams.

### Removed

- **Dropped the `elkjs` dependency** (~1.4 MB). It was only used by the
  boxes-and-lines layout, now superseded by the built-in engine — smaller
  install for every consumer and a lighter script-tag bundle.

### Fixed

- **Map context labels.** Wide-but-short countries (Canada along the top of a
  US frame) and tall-but-narrow ones (Chile) keep their labels instead of being
  dropped by the antimeridian smear guard; Russia anchors over visible western
  Russia on regional projections; ocean and major-sea names outrank big
  countries which outrank minor bays and straits, and a small label budget
  always reserves room for countries so water can't crowd them out; framed
  US-state views now label the focus state itself.

## [0.27.0] - 2026-06-08

### Added

- **Node notes across five chart types.** Flowchart, state, class, ER, and
  boxes-and-lines diagrams gain `note <id>` — a floating comment bubble tethered
  to a node, placed by a shared collision-aware layout (`utils/notes/`) that
  keeps notes clear of shapes and never moves the diagram's own geometry. Notes
  collapse to a small comment-bubble badge and expand on click; colour a note
  with a trailing colour word (`note A This is a warning red`). `no-notes` opts
  out. Org and sitemap were evaluated and excluded — their indentation grammar
  conflicts with the note syntax.
- **Map: region values on choropleths.** Regions can carry their own numeric
  `value`, rendering a true choropleth alongside POIs. Tiny or POI-blocked
  regions get a leader-lined callout — placed in a reserved column on either
  edge, fanned out radially, or revealed by a zoom-out reserve — with chips kept
  off the canvas edge and high-contrast leaders.
- **Map: IATA airport codes resolve as place identifiers.** `poi JFK`,
  `route JFK -> LAX` and any three-letter IATA code resolve to airport
  coordinates through the existing name-lookup path — no new syntax. Coverage is
  large international hubs + all US scheduled-commercial airports, shipped as a
  separate optional `airports.json` asset (OurAirports, public domain; ~38 KB
  gz, loaded only for map diagrams). Resolution is case-insensitive and **by
  code only**; airports are the lowest-precedence identifier, so a token that is
  both a city and a code resolves to the **city** (with a non-blocking shadow
  hint). Editor completion lists codes as a labeled group below cities. Unknown
  codes emit `E_MAP_UNKNOWN_AIRPORT_CODE` with an `as <CODE>` hint.
- **Map: tagged connector/leg colours.** A trailing tag on a connector or route
  leg colours the line (`A ~> B l: Cruise`); focusing a leg co-highlights its
  endpoint POIs and the matching legend line, without dimming the basemap.
- **Map: undirected + labeled-undirected connector tokens.**
- **Map: population-sized city dots** as a subtle default layer (`no-cities`
  opts out), and **footprint-scaled, faded orientation backdrop labels** for
  context.
- **Map: auto-zoom for compact US region maps** — North-up framing with
  full-name labels; conic equal-area projection with a data-centered fit for
  regional maps.
- **Metric: colour ramps anchor at the data minimum** rather than zero, so
  value ranges that don't start at 0 use the full ramp.

### Changed

- **Default palette is now Slate** (was Nord), part of the Epic 108 rebrand. The
  active palette is correctly threaded into named-colour resolution so themed
  colours track the selected palette everywhere.
- **Sequence: participant position override requires a colon** — `position: N`
  (was bare `position N`). Pre-1.0, this is a hard break with no compat shim.
- Region borders now stay legible on dark themes; value ramps and segment fills
  stay strictly on-palette (no invented hues); journey-map emotion faces align
  to the curve scale; the swimlane legend toggle has a larger hit area.

### Removed

- **Trimmed the palette registry to seven curated palettes.** Dropped Dracula,
  Monokai, One Dark, Solarized, Gruvbox, and Rosé Pine — each failed the
  categorical-distinctness bar a diagram palette must meet (a single hex reused
  across distinct slots, or collapsed hues, so multi-category diagrams render
  different categories with identical colours). `getPalette()` falls back to the
  default (`slate`) for any removed id, so saved preferences and share URLs
  degrade gracefully. The kept seven: atlas, blueprint, catppuccin, nord, slate,
  tidewater, tokyo-night.

### Performance

- **World-map SVG shrunk ~75% (4.5 MB → 1.2 MB)** via render-side coordinate
  rounding, screen-space vertex thinning, and `<use>`-deduplicated coastline
  water-lines — unblocking globe/world maps in static-site builds.

### Internal

- Shared glyph-table text measurement now backs chart-type text sizing; extracted
  shared helpers for arrowhead `<marker>`s, `fitDiagramToCanvas`, and legend
  geometry; general dedup across renderers. No intended user-visible change.

## [0.26.0] - 2026-06-04

### Changed

- **Editor completion now offers only parser-valid keywords per chart type.**
  Structural keywords are sourced from a single authoritative, parser-validated
  registry (`STRUCTURAL_KEYWORDS`), with `TAG_SUPPORTING_TYPES` derived from it.
  Fixes two keywords the popup offered that the parser rejects: `tag` on RACI
  (no tag-block support) and `no-descriptions` on cycle (a removed keyword). The
  completion-conformance suite now locks structural keywords and the spec §1.3
  tag-support list against the parsers so they can't drift again.

### Removed

- **`DiagramSymbols.keywords`** (from `@diagrammo/dgmo/advanced` and the
  deprecated `/internal`). The field carried per-extractor reserved-word lists
  that nothing consumed in production; structural-keyword completion is now
  driven by `STRUCTURAL_KEYWORDS`. Breaking for any direct consumer of the
  extractor symbol shape.

### Fixed

- **Export renders no longer leave a tall band of dead space** below short
  flowchart, state, and RACI diagrams. In export mode the canvas height is now
  fitted to the scaled content; the interactive preview keeps its fit-to-pane
  behaviour.

## [0.25.3] - 2026-06-04

### Fixed

- **Pyramid descriptions no longer clip at the right edge in embeds** (Obsidian,
  remark/markdown, web embeds). `normalizeSvgForEmbed`'s string bounding-box
  estimator assumed every `<text>` was `text-anchor="middle"`, so it
  under-measured the right extent of `start`-anchored text (e.g. pyramid
  right-column descriptions) by half the text width — collapsing the tight
  viewBox and clipping that text when scaled to fit. The estimator now honors
  each element's `text-anchor` (`start`/`middle`/`end`). Benefits any chart type
  with anchored text near a margin.

## [0.25.2] - 2026-06-04

### Fixed

- **Word clouds no longer collapse to their title in embeds** (Obsidian,
  remark/markdown, web embeds). Word-cloud words are positioned with
  `transform="translate()"` and have no `x`/`y` attributes, so
  `normalizeSvgForEmbed`'s string bounding-box estimator couldn't see them — it
  measured only the title and zoomed that fragment to fill the frame. Tightening
  is now rejected when the measured box covers less than half of the renderer's
  canvas (a sign content was missed), keeping the correct full-canvas viewBox.
  Extends the embed-clipping fix in 0.25.1.

## [0.25.1] - 2026-06-04

### Fixed

- **Embedded diagrams no longer clip in hosts** (Obsidian, remark/markdown, web
  embeds). `normalizeSvgForEmbed`'s content-tightening used a string bounding-box
  estimator that ignores `<g transform>` and misparses path arc commands, so it
  could compute a shifted, out-of-bounds box that overrode each renderer's
  already-correct viewBox and cut off the right/bottom of the diagram (ER tables,
  mindmap nodes, flowchart elements). Tightening is now only applied when the
  computed box sits within the renderer's canvas — a genuine sub-rectangle —
  otherwise the renderer's correct bounds are kept.

## [0.25.0] - 2026-06-04

### Fixed

- **Legend text vertical centering** now uses an explicit `dy` offset instead of
  `dominant-baseline`, which WebKit (WKWebView / Safari) rendered inconsistently.
  Legend labels are now vertically centered in the desktop app and Obsidian.

### Removed

- Removed 9 confirmed-dead internal exports (pre-1.0 cleanup). These were never
  part of the documented public API.

### Internal

- Added a LICENSE file and a `license` field to `package.json`.
- CI now runs the hygiene trio (dead-code, duplication, and dependency checks)
  on push/PR.

## [0.24.0] - 2026-06-03

### Added

- **`normalizeSvgForEmbed` / `getEmbedSvgViewBox`** — public helpers that tighten
  a rendered SVG's `viewBox` to its content so inline embeds (Obsidian, host
  integrations) take the diagram's intrinsic aspect ratio instead of the fixed
  1200×800 export canvas. Short diagrams no longer reserve a tall dead band.
- **WYSIWYG map export** — map PNG export honors the preview pane's aspect
  ratio, and the legend reserves a top band so it no longer covers land.
- **Boxes-and-lines `show-values`** — refined value card layout.

### Fixed

- **Timeline** — fixed row height so events never overlap on short surfaces.
- **Map** — POI-only frames no longer chase a tall container's far edge.

## [0.23.0] - 2026-06-03

### Added

- **Boxes-and-lines value ramp** — a box can carry numeric `value:` metadata;
  `box-metric <label> [color]` names the value-ramp dimension and sets its hue,
  and `show-values` prints each box's number. Mirrors map's `region-metric`.
- **Higher-resolution relief** — finer relief polygons and hachure on maps.
- Map Inspect outlining — every region path is stamped with `data-iso`.

### Fixed

- **World maps fill the canvas edge-to-edge** — the global stretch-fill no
  longer leaves a padded margin; the antimeridian sits on the canvas edge with
  no fake coastline ringing the cut, and the wrap-sliver a landmass leaves on the
  far edge (Russia's Chukotka beside Alaska) is dropped.
- Decorative map overlays (relief, water-lines, rivers) no longer intercept
  region hover in WebKit.
- Region hover label is anchored to the area-weighted centroid.
- Disputed territories are merged into their parent region to fill holes.
- Horizontal time-sort timelines size their SVG to the content height instead of
  leaving a large vertical gap below the chart.

## [0.22.0] - 2026-06-03

### Added

- **Content-aware export canvas** (`mapExportDimensions`) — map exports size the
  canvas to the content's own aspect ratio instead of a fixed box, so regional
  maps no longer letterbox.
- **Colorize** — region maps with no data auto-colour every region a distinct
  pastel (greedy 4-colouring so no neighbours share a hue); `no-colorize` opts
  out.
- **New palettes** — Atlas, Slate, Blueprint (cyanotype), and Tidewater
  (nautical).
- Relief is unconditional — only `no-relief` hides it; now also shown on the US
  national Albers view.
- Coastal ocean anchors and container-region labels so zoomed-in coastal frames
  still label the surrounding ocean and the parent region.
- POI-only maps fit-zoom to their containing region.
- Route legs and labels are click-to-line navigable.

### Changed

- Wider context pad for region/choropleth maps.
- Legend controls can be app-hosted (`controlsHost: 'app'`), letting the host UI
  own the colouring controls.
- Removed the Bold palette.

### Fixed

- Antimeridian-crossing landmasses (e.g. Russia) now render in regional views.
- Ocean reads clearly as water and neutral land reads as land (contrast tuning).
- Inset coastline water-lines clipped to their box, with a water moat around
  inset borders.
- Adjacent region/POI labels no longer overlap at small scales; label halo gated
  on overflow.

### Performance

- Coastline and mask geometry collapsed into compound paths for faster
  legend-hover recolours on heavy maps.

## [0.21.1] - 2026-06-02

### Added

- **Map direct colors** — color a map with the same trailing-token idiom used
  everywhere else in dgmo, no tag group required:
  - `poi Austin red` sets a POI's marker fill directly (wins over a tag color
    and the default orange).
  - `Texas red` (or `California blue value: 92`) paints a region a flat
    categorical highlight that ignores the active colouring dimension and adds
    no legend entry — the lightweight "make this one stand out" escape hatch.
  - `region-metric Sales ($M) blue` sets the choropleth ramp hue (was always
    red). A place literally named for a color keeps it via capitalization
    (`poi Orange`).

## [0.21.0] - 2026-06-01

### Changed

- **Map syntax — one `value:` keyword** (breaking) — the `map` chart type's three
  numeric channels collapse into a single `value:`, rendered per element: region
  shade, POI marker size, edge/route-leg thickness. Replaces `score:` (regions),
  `size:` (POIs), and `weight:` (edges).
- **Map routes — origin header + arrow legs** (breaking) — a route is now
  `route <origin> [style: arc]` followed by indented `[-label->] destination`
  legs, each an edge with its own in-arrow label, `value:` thickness, and arc
  shape. Replaces the bare-stop list. Fixes two latent bugs: named-stop metadata
  is no longer silently dropped, and a loop-closing leg no longer double-draws the
  origin marker.
- **Map legend labels** — `region-metric` / `poi-metric` / `flow-metric` replace
  `metric` / `size-metric` (one `value:` keyword now drives three element
  channels that often carry different quantities).
- **Map scope** — a bare US state postal code resolves to that state
  (`poi Portland OR` → Oregon; `CA` = California) and signals US scope.

### Removed

- **Map** — the `description:` and `date:` reserved keys (no v1 surface — they now
  raise an unknown-key error instead of silently no-opping) and the
  `active-tag score` token (the value ramp is the default; select it by its
  legend name).

## [0.20.3] - 2026-05-31

### Fixed

- **Map — Antarctica** — Antarctica is no longer drawn on the world basemap.
  The natural-earth world frame is clamped to ~-58°N and global views take a
  canvas-filling stretch path with no clip, so Antarctica's -90° geometry
  spilled out the bottom of the canvas as a distorted strip. It's now omitted
  by convention (matching standard data world maps) unless explicitly
  referenced as a region.

## [0.20.2] - 2026-05-31

### Fixed

- **Map rendering** — a batch of fixes that make regional and US-states
  views render with correct geographic context instead of a tiny,
  context-free landmass:
  - Basemap is now culled by projected canvas overlap rather than a
    lat/lon bounding box, so neighbouring land is included whenever it
    actually falls inside the viewport.
  - Projected geometry is clipped to the canvas, eliminating stray
    off-canvas paths.
  - Regional POI/route maps and `us-states` (albers-usa) views now draw
    neighbouring land (e.g. South America, northern Canada) for context.
  - Hub POI labels seat above/below when both flanks are blocked.

### Docs

- Corrected the active-tag default in the language reference and a stale
  tsup dev-reload comment.

## [0.20.1] - 2026-05-30

### Fixed

- Map data loader (`src/map/load-data.ts`) now imports Node builtins
  (`fs/promises`, `url`, `path`) lazily, inside the async load path,
  rather than at module top level. The static imports were hoisted into
  `dist/index.js` and broke browser bundlers (Obsidian's esbuild, the
  app's Vite/Rollup web build) that pull dgmo in. The loader is Node-only
  by contract — the web build injects `MapData` via DI and never calls
  it — so deferring the imports keeps the node code out of the eager
  browser chunk. Mirrors the existing `await import('jsdom')` seam.

## [0.20.0] - 2026-05-30

### Added: `map` chart type

DGMO now renders geographic maps. Plot points of interest, shade
regions, and draw weighted routes/links over a world or US base map.

- **Base maps**: equirectangular world (snapped to a full Greenwich
  frame, every continent in view) and a purpose-built US projection
  (Albers conic with custom Alaska/Hawaii insets). Land fills the
  canvas; oceans render blue, lakes blue, neighbouring land neutral.
- **Points of interest** with inline labels that flip left when they
  would run off-canvas; dense clusters break into callout columns.
- **Regions** shaded by a selectable colouring dimension — `score`
  (continuous ramp) or `tag` (categorical) — with a bivariate flip
  between the two.
- **Routes/links** drawn as weighted arrows between points.
- **Legend** with hover highlighting and a score-gradient scrubber;
  hovering dims non-matching regions to neutral land.
- Natural Earth 110m rivers overlaid on world maps; crisp 10m North
  America surroundings under the US view.
- `mapNeutralLandColor` exported for hosts that dim the base map.

### ⚠ BREAKING: `description`/`technology` keywords now required (C4 + infra)

Keywordless-prose promotion is gone. In C4 and infrastructure
diagrams, a bare line under a node is no longer silently promoted to
its description — you must use the `description` (and `technology`)
keyword explicitly. The deprecation message has been corrected to
point at the keyword form. (DD-1, DD-2)

```dgmo
# Before (0.19.x) — bare prose promoted to description
Service API
  Handles all the things

# After (0.20.0)
Service API
  description: Handles all the things
```

### Fixed

- Map: blue ocean on world maps (dropped antimeridian frame-fillers);
  region-label halos use the opposite colour of the text so they
  always read; clean red score ramp with no muddy brown over green
  land; POI markers default to orange rather than the blue accent.

## [0.18.1] - 2026-05-28

### Documentation

- Regenerated `docs/language-reference.md` to spec parity. Added five
  missing sections: §13A PERT, §18 Mindmap, §21 Cycle, §22 Journey
  Map, and §26 Authoring Rules. Renumbered Tech Radar, Pyramid, Ring,
  RACI, and Colon Usage Summary to match spec ordering; swapped
  Wireframe + Tech Radar to align with spec source order. The MCP
  `get_language_reference` tool now serves complete documentation for
  every chart type.
- Migrated residual pipe-metadata examples in `README.md` to §1.4
  same-line form. The org-chart sample and the "single-line with pipe
  delimiter" prose subsection had been left out of the 0.18.0 pipe
  retirement sweep.

## [0.18.0] - 2026-05-27

### ⚠ BREAKING: `|` retired as metadata delimiter — unified §1.4 grammar

DGMO's pipe operator no longer delimits metadata. The five different
pipe-positional shapes across 17 chart types collapse into a single
same-line key-value form:

```dgmo
# Before (0.17.x)
Redis | instances: 3, latency-ms: 5
30bd Database | t: Engineering, 80%
Wisdom | Personal growth, recognition
(Submit) | primary, destructive

# After (0.18.0)
Redis instances: 3, latency-ms: 5
30bd Database t: Engineering, progress: 80
Wisdom description: "Personal growth, recognition"
(Submit) primary destructive
```

Legacy `|`-bearing lines emit `E_PIPE_OPERATOR_REMOVED` (one per
offending line). Bare-positional shapes that don't translate to a
direct comma-separated key list get keyed names:
`E_GANTT_BARE_PERCENT_REMOVED`, `E_JOURNEY_BARE_SCORE_REMOVED`,
`E_PYRAMID_BARE_DESCRIPTION_REMOVED`, `E_RING_BARE_DESCRIPTION_REMOVED`.

The `|` character still parses literally inside wireframe dropdown
options `{A | B}`, arrow labels per §1.10 (`A -file|name-> B`), and
quoted strings (`"Order | Items"`). The migration tool preserves
all three.

#### Migrate with `dgmo migrate`

````bash
dgmo migrate path/to/dir --diff           # preview
dgmo migrate path/to/dir --apply          # write (.bak sidecars by default)
dgmo migrate docs/ --embedded --apply     # .md / .mdx with fenced ```dgmo
````

The tool is dry-run by default, idempotent on re-run, and atomic
per file in `--embedded` mode (a parse-error block aborts the whole
file — no partial writes).

See `docs/migration-pipe-retirement.md` in the workspace for the
full migration walkthrough including per-chart-type recipes.

### Added — wireframe trailing-keyword flag form (§19.5)

Wireframe elements now accept a space-separated trailing keyword
list drawn from the closed 16-flag enum:

```dgmo
(Submit) primary destructive   # new — flag list
[Email] required                # new — single flag
Dashboard active                # new — flag on bare-text
```

Case-sensitive — lowercase tokens from the enum get peeled as flags
from the right of the label; capitalized labels stay verbatim.
Spec §19.5 has the authoring guidance.

### Added — `dgmo migrate` CLI subcommand

Line-by-line migration tool with a per-line classifier that
preserves wireframe dropdown braces, arrow labels (§1.10), and
quoted-name `|` characters. Surface:

```
dgmo migrate <path> [--dry-run|--apply] [--diff]
                    [--backup|--no-backup] [--embedded]
```

Also exposed in the MCP server (`@diagrammo/dgmo-mcp` 0.2.0) as
`migrate_diagram(content: string)` so LLMs can offer in-place
migration on legacy content they encounter.

### Added — `deprecatedSyntax` highlight role

The editor surfaces legacy `|` characters in a strikethrough red
deprecated-syntax color so authors see the migration prompt
visually before the parser diagnostic fires. The lezer grammar
tokenizes `|` uniformly, so surviving valid pipes (in dropdowns,
arrow labels, quoted strings) also paint as deprecated — accepted
noise during the transition.

### Added — §1.4 same-line metadata autocomplete

The diagrammo-app editor autocomplete now fires on `, ` continuation
inside an already-keyed metadata region (`Foo k: v, _` → suggests
next key). Same key set as the legacy `|` trigger; both coexist
during the transition.

### Diagnostic codes added

- `E_PIPE_OPERATOR_REMOVED` (error)
- `E_GANTT_BARE_PERCENT_REMOVED` (error)
- `E_JOURNEY_BARE_SCORE_REMOVED` (error)
- `E_PYRAMID_BARE_DESCRIPTION_REMOVED` (error)
- `E_RING_BARE_DESCRIPTION_REMOVED` (error)
- `E_TAG_DECLARED_AFTER_CONTENT` (error)
- `W_EMPTY_METADATA_VALUE` (warning)
- `W_ATTRIBUTE_AT_PARENT_INDENT` (warning)

## [0.17.0] - 2026-05-21

### ⚠ BREAKING: Sequence participant types trimmed from 9 → 4 + default

The sequence diagram retains only the types whose shape carries semantic
weight at a glance:

| Kept type  | Shape                                         |
| ---------- | --------------------------------------------- |
| `actor`    | Stick figure                                  |
| `database` | Vertical cylinder                             |
| `cache`    | Dashed vertical cylinder                      |
| `queue`    | Horizontal pipe                               |
| _default_  | Plain rectangle (used when `is a` is omitted) |

The keywords `service`, `frontend`, `networking`, `gateway`, and `external`
were **removed** — using any of them in `is a X` is a hard parse error
(`E_PARTICIPANT_TYPE_REMOVED`), one diagnostic per offending line.

```dgmo
sequence
Auth is a service       // E_PARTICIPANT_TYPE_REMOVED — drop the override
WebApp is a frontend    // E_PARTICIPANT_TYPE_REMOVED
LB is a networking      // E_PARTICIPANT_TYPE_REMOVED
API is a gateway        // E_PARTICIPANT_TYPE_REMOVED
Stripe is an external   // E_PARTICIPANT_TYPE_REMOVED
```

**Inference also shrinks** — the rule table goes from 223 → 82 rules.
Names that previously inferred to a removed type — `AuthService`, `WebApp`,
`Cloudflare`, `API Gateway`, `Stripe`, `Webhook` — now fall through to
the default rectangle. That fall-through is the intended outcome of the
trim: the differentiation went away because the underlying distinction
didn't carry its weight.

**Renderer impact:** 5 D3 helpers deleted (`renderServiceParticipant`,
`renderFrontendParticipant`, `renderNetworkingParticipant`,
`renderExternalParticipant`, `renderGatewayParticipant`) plus their
shape-dispatch switch cases (~200 lines).

**Sequence-only scope** — `external` / `database` / `cache` / `queue`
remain valid in C4, infra, and org diagrams under their own taxonomies.

#### Known breakage surfaces

Pre-existing share URLs (`online.diagrammo.app`) and third-party MDX
content via `remark-dgmo` / `astro-dgmo` / `docusaurus-plugin-dgmo` /
`fumadocs-dgmo` will surface the parse error once those wrappers
upgrade to `^0.17.0`. Share URLs do not pin a dgmo version.

#### Migration

Drop the `is a {removed-type}` override — the participant renders as
the default rectangle:

```dgmo
// Before
Auth is a service
WebApp is a frontend

// After
Auth
WebApp
```

#### Public API

- `ParticipantType` union narrowed to `'default' | 'database' | 'actor' | 'queue' | 'cache'`. Re-exported via `@diagrammo/dgmo/advanced`. Consumers that read the literal string values must update.
- `RULE_COUNT` (`participant-inference`) drops to 82 (was 223).
- `NAME_DIAGNOSTIC_CODES.PARTICIPANT_TYPE_REMOVED` and `participantTypeRemovedMessage(type)` added to `@diagrammo/dgmo/advanced`.
- `SERVICE_BORDER_RADIUS` renderer constant removed (was unused outside the deleted `renderServiceParticipant`).

## [0.16.0] - 2026-05-20

### ⚠ BREAKING: Universal trailing-token color syntax

Color is now the **trailing whitespace-delimited token** of a label region
(case-sensitive lowercase, matching one of 11 palette names: `red, orange,
yellow, green, blue, purple, teal, cyan, gray, black, white`). The old
`Label(color)` parens form is gone — parens are now literal label text.

```dgmo
Done(green)             →  Done green
[Done](green)           →  [Done] green
Swordsmanship(red) as s →  Swordsmanship red as s
era 1718 -> 1720 Foo(red) → era 1718 -> 1720 Foo red
```

**The label region** is whatever the parser hands to the color rule after
stripping its own structural terminators (`as <alias>`, `| pipe`, numeric
values, date ranges, brackets, arrow constructs). This applies uniformly
across every chart type that carries color in label position.

**Capitalize to escape**: `Red`, `Yellow`, `Green` stay as literal labels
— useful for traffic-light tag groups that want the color word as the
name itself.

**The 11-name palette is now a frozen public contract.** Adding a 12th
color name in any future release is itself a breaking grammar change
requiring a major version bump, because any user diagram with the new
word as a label would silently change behavior.

#### Edge color removed (flowchart, state, sitemap)

Edges on these three chart types no longer have a color slot. `A -(red)-> B`
parses as a label `(red)`; `A -yes-> B` and `A -no-> B` no longer auto-color
the arrow. All edges render with the default theme color. To color a _node_,
use tags. Sankey/chord links are the one exception — they carry data, so a
trailing color word after the numeric flow value colors the link
(`Source -> Target 3000 red`).

The `inferArrowColor()` function (label-semantic `yes→green`, `no→red`,
`maybe→orange`) and `matchColorParens()` helper are both deleted; their
`@diagrammo/dgmo/advanced` re-exports are gone.

#### Cycle / pyramid / ring / RACI / boxes-and-lines: pipe-shortcut

These five chart types pair the universal trailing-token form with their
existing `| color: <name>` pipe-metadata long form. Both produce the same
AST; the trailing-token form is a shortcut when color is the sole metadata:

```dgmo
Spring green                       // shortcut
Spring | color: green              // long form (equivalent)
Spring | color: green, icon: ❄     // long form REQUIRED when other keys
```

#### Accepted tradeoffs

- **No typo diagnostics**: `Done grren` parses silently as a 2-word label
  with no color. Internal corpus has a near-miss smoke test; user content
  gets no help.
- **Case-sensitivity is the escape hatch**: only lowercase recognized.
- **Lezer grammar** drops the `ColorAnnotation` token; trailing color
  words now tokenize as plain `Identifier` nodes.

### Changed

- **Static exports hide collapsed tag-group pills and the gear/cog control.**
  When a diagram is exported (PNG / SVG / PDF) via the desktop or web app,
  the legend now shows only the active tag-group capsule centered above the
  diagram. Collapsed group pills, interactive toggles, and the cog disappear
  — they convey no meaning in a static image. Interactive previews and
  shared `online.diagrammo.app` views are unchanged. The dgmo CLI also
  preserves the full legend by default; pass `exportMode: true` to
  `renderForExport()` for static-export semantics.

### Breaking changes (Type API)

- `LegendMode` literal values changed from `'fixed' | 'inline'` to
  `'preview' | 'export'`. Re-exported via `@diagrammo/dgmo/advanced`.
  Audited workspace-internal consumers (`obsidian-dgmo`,
  `diagrammo_app_site`, `remark-dgmo`, `astro-dgmo`,
  `docusaurus-plugin-dgmo`, `fumadocs-dgmo`) — zero direct usages. External
  npm consumers that read `LegendMode` literal values directly will need
  to update.
- `matchColorParens()` and `inferArrowColor()` removed from
  `@diagrammo/dgmo/advanced`. External consumers that imported them must
  drop the calls — edges no longer carry color, and `(color)` parens are
  no longer recognized.
- `GraphEdge.color`, `SitemapEdge.color`, `LayoutEdge.color` (sitemap +
  graph) fields removed from public types.

## [0.8.23] - 2026-04-22

### Added

- Pyramid diagram type — stacked hierarchy with descriptions, auto-alternating columns when content overflows, per-layer colored accent bars, and `inverted` directive for funnel orientation. Source order reads apex-first (file top = visual top).

## [0.8.22] - 2026-04-21

### Added

- Journey-map diagram type with emotion curves, thought bubbles, score faces, and lucide icons
- Cycle diagram type with canvas-aware label fitting and circle-nodes option
- Tech-radar diagram type with interactive quadrant focus, ring hover, popovers, and multi-page PDF export
- Universal node descriptions for infra, sitemap, mindmap, C4, and boxes-and-lines
- Numeric separator support (commas and underscores) in all data charts
- Collapsible groups for state diagrams
- 2-level nested group support for boxes-and-lines
- Text wrapping for mindmap node labels
- Click-to-lock on journey-map y-axis score faces
- Ring section syntax and aliases for tech-radar

### Changed

- Remove `(color)` suffix from node labels and drop explicit `alias` keyword
- Smaller ECharts bundle via selective modular imports
- Remove branding feature (`injectBranding` and `--branding` CLI flag)
- Remove mermaid quadrant parser and theme bridge
- Enrich `render()` return type with diagnostics and common-mistake detection

### Fixed

- Sequence diagram conditional label spacing
- Kanban export columns now show counts, swimlanes do not
- B&L group-to-group shorthand edges and layout alignment
- Note bullet wrapping no longer splits prefix from content
- Sequence note-message collision in collapsed group views
- Funnel chart gap removal between levels
- Group label spacing, collapse, and edge curves in boxes-and-lines
- Color `mix()` calls corrected to use percent 0-100 instead of decimal 0-1

## [0.8.19] - 2026-04-10

### Added

- Wireframe diagram type with visual-mnemonic syntax, depth shading, and group label toggle
- Mindmap diagram type with two-sided horizontal tree layout and depth-colors
- Collapsible sequence diagram groups with legend controls
- CompactViewState and `vs=` URL encoding for view state sharing
- Sprint duration unit and timeline bands for Gantt charts
- Interactive view state threaded through all export paths
- Stroke halo on sequence message labels for legibility
- Export `mix()` from public API for app color blending

### Changed

- Hide inactive legend pills in exports
- Skip SVG title in live preview (rendered in HTML instead)

### Fixed

- Expand toggle on sequence participant wrapper
- Section positioning when collapse projection is active
- Legend capsule overflow when entries barely fit single row
- Collapsed sitemap containers rendering smaller than sibling page cards
- Wireframe depth shading contrast and fill colors

## [0.8.17] - 2026-04-08

### Added

- Kanban tag-group swimlanes
- Boxes-and-lines diagram type with groups, collapse/expand, shape-mode legend, and render mode override
- Group-to-group and node-to-group linking for sitemap and boxes-and-lines
- Lezer grammar for DGMO syntax highlighting (`@diagrammo/dgmo/editor`)
- Cross-platform DGMO syntax highlighting and CLI `cat` command
- Catch-all diagnostics for unrecognized lines across all parsers
- Spec conformance test suite
- ESLint, Prettier, cspell, and pre-commit hooks
- Share link payload now includes optional filename
- Line number tracking for else/else-if block dividers in sequence diagrams

### Changed

- Standardize directive naming and remove deprecated colons
- Remove colon syntax from quadrant directives/data and arc link weights
- Change flowchart default direction from LR to TB
- Default bar charts to vertical bars, add `orientation-horizontal`
- Restrict color suffixes to 11 named colors with inline diagnostics
- Share URL base changed to online.diagrammo.app
- Centralize legend rendering across all D3 chart types
- Heatmap labels moved to top, smart rotation on overlap
- Sankey node/link colors tinted for softer appearance
- Quadrant chart label collision avoidance
- Upgrade TypeScript to 6.0, dagre to 3.0, jsdom to 29

### Fixed

- ER indented relationship regex for double-dash unlabeled form
- Gantt freeze when typing partial start date
- Horizontal bar chart ordering and label layout
- Data row parser consuming label numbers as values
- ER relationship cardinality tokenization
- Symbol extractors handling multi-word arrow labels
- Legend positioning for kanban and timeline
- Pie/doughnut/polar-area radius to prevent label truncation

### Removed

- Blue emphasis effects (replaced with dim-only highlight approach)
- ECharts tooltips from all data charts
- Zoom/pan on chord diagrams

## [0.8.0] - 2026-03-27

### Added

- Gantt chart type with scheduler, dependency arrows, critical path, tag swimlanes, hover interactivity, markers, eras, and uncertainty fade
- Editor autocomplete with completion registry, chart types, and symbol extractors
- Scatter group emphasis and cursor-driven era highlighting
- Directed/undirected chord links
- Line number tracking for xlabel, ylabel, series, eras, markers, dependencies, and tags
- Prominent emphasis styling for line/area chart points
- Dracula and Monokai color palettes
- Interactive Type legend for class diagrams
- Interactive Status legend for initiative-status diagrams
- Collapsible tag lanes with `sort:tag` directive for Gantt

### Changed

- Centralize legend rendering with shared SVG generator
- Legends moved to top placement across all diagram types
- Remove colons from org `tags`/`import` and C4 `import` directives
- Migrate all docs, gallery fixtures, and test fixtures to colon-free DSL syntax
- Scale Gantt and timeline diagrams to fit the view area
- Make whitespace optional around all arrow operators
- Remove branding watermark from exports by default
- Enforce single pipe delimiter for metadata across all parsers

### Fixed

- Scatter label collision avoidance and legend centering
- Comma-grouped number false merge and timeline era/marker colon handling
- Infra playback control speed multiplier
- Timeline bar stroke fade on ambiguous-end events
- Bar chart x-axis label crowding on dense datasets

### Removed

- Framework name leakage (ECharts/D3) from public API

## [0.6.3] - 2026-03-21

### Added

- Claude Code skill integration (`--install-claude-code-integration`)
- Codex CLI integration (`--install-codex-integration`)
- Multi-diagram symbol extraction API for editor completions
- ER diagram semantic entity coloring and layout overhaul
- Claude Code `/dgmo` skill with editing, validation, and code-to-diagram

### Changed

- Muted fill + solid outline style for all filled chart types
- Standardize legend as fixed overlay across all diagram types
- Improved infra edge routing with port ordering and collision avoidance

### Fixed

- Space-containing participant names in sequence parser
- ER diagram render stagger (pre-compute layout dimensions)
- C4 fixed overlay legend, sitemap bottom legend, infra tag groups
- Line/area chart x-axis label crowding on dense datasets

## [0.5.5] - 2026-03-12

### Added

- Tag-based swimlanes for timeline diagrams
- Universal `[Group]` syntax and tag groups for ER/timeline
- SLO threshold system for infra diagrams
- Fan-out multiplier for infra diagram connections
- Eye icon visibility toggle for org chart legend
- Palette + theme encoding in share URLs
- Venn diagram DSL redesign with highlight behavior
- Infra multi-expand layout support

### Fixed

- Initiative-status back-edge arrowheads and Y-displaced edge crossings
- Resolver dropping header lines with trailing whitespace
- Collapsed group latency using critical-path instead of child sum
- Infra diagram group collision with post-layout separation pass

## [0.4.4] - 2026-03-08

### Added

- Infra diagram type with compute engine, collapse, SLO thresholds, and system-wide metrics
- Sitemap diagram type with fixed legend, eye icons, and tag hover
- State diagram type with indent-based source inference
- Tag system for sequence diagrams
- C4 architecture diagrams (context, container, component, deployment levels with drill-down)
- Initiative-status diagram type with grid layout, containment groups, and shape inference
- Kanban board diagram type with parser, renderer, and mutations
- Sankey diagram indentation-based syntax with color annotations
- Tag group block syntax (`tag:`)
- Share URL encoding with query param and hash fragment
- Collapsible groups persisted in share URLs

### Changed

- Sequence arrow syntax v2: labeled calls and return arrows
- Remove left-arrow support (only forward arrows allowed)
- Standardize `//` as the only comment syntax across all parsers
- Universal arrow syntax and symbolic-only ER cardinality

### Fixed

- Slope chart label overflow and collision resolution
- Bar chart x-axis label collisions and ylabel spacing
- Note overlapping return arrow in sequence diagrams
- Collapsed group uptime/latency mismatch with diagram defaults

## [0.2.24] - 2026-02-27

### Added

- Org chart with import resolution, tag metadata, and legend
- Class diagrams with inline extends/implements and UML 3-compartment layout
- Timeline diagrams with eras, markers, and uncertain end dates
- Flowchart rendering
- Multi-line indented value syntax for chart properties
- CamelCase-aware text fitting and Staff actor inference
- CLI `--json` and `--chart-types` flags
- DSL language reference documentation

## [0.2.0] - 2026-02-10

### Added

- Initial release of `@diagrammo/dgmo`
- Sequence diagram parser and renderer with collapsible sections
- Data chart support (bar, line, area, pie, doughnut, radar, polar-area, funnel, scatter, heatmap, wordcloud, slope, arc, venn, quadrant)
- CLI for rendering `.dgmo` files to SVG and PNG
- 10 color palettes (bold, catppuccin, dracula, gruvbox, monokai, nord, one-dark, rose-pine, solarized, tokyo-night)
- ECharts SSR rendering
- Homebrew tap support

[0.8.22]: https://github.com/diagrammo/dgmo/compare/v0.8.19...HEAD
[0.8.19]: https://github.com/diagrammo/dgmo/compare/v0.8.17...v0.8.19
[0.8.17]: https://github.com/diagrammo/dgmo/compare/v0.8.0...v0.8.17
[0.8.0]: https://github.com/diagrammo/dgmo/compare/v0.6.3...v0.8.0
[0.6.3]: https://github.com/diagrammo/dgmo/compare/v0.5.5...v0.6.3
[0.5.5]: https://github.com/diagrammo/dgmo/compare/v0.4.4...v0.5.5
[0.4.4]: https://github.com/diagrammo/dgmo/compare/v0.2.24...v0.4.4
[0.2.24]: https://github.com/diagrammo/dgmo/compare/v0.2.0...v0.2.24
[0.2.0]: https://github.com/diagrammo/dgmo/releases/tag/v0.2.0
