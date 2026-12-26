### Added

- `block`: a box can be several rows tall. `[Key Partners] rows: 2` covers two
  rows, and the rows below place their boxes in the columns it leaves free, so
  a Business Model Canvas or a Lean Canvas draws in one grid. A `rows:` value
  past the last row stops at it (diagrammo/diagrammo#2841).
- `block`: `- note` lines indented under a block alone on its line are drawn
  inside the box, as bullets under its label. Notes under a row of several
  blocks warn and are left out, since no one box owns them
  (diagrammo/diagrammo#2841).
