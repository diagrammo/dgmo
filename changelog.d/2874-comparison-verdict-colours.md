### Changed

- Comparison: the verdict presets colour by default. `check`, `stars`, `score`, `trend` and `pugh` draw their worst value red through to their best green, with the no-change middle of `trend` (`flat`) and `pugh` (`same`) in gray, and each gets a legend line. `harvey` and `halves` measure an amount and stay in the text colour (diagrammo/diagrammo#2874, #2873).
- Comparison: `lower-better` on a criterion now also turns its row's mark colours end for end, so more support tickets going `up` is red (diagrammo/diagrammo#2874).
- Comparison: the `status` preset takes every palette colour as a cell value (`orange`, `purple`, …) and keeps `amber` (diagrammo/diagrammo#2872).

### Added

- Comparison: `no-auto-color`, a bare line, draws every mark in the text colour: no preset or `colored` ramp. Colours written on values, and status colour words, still draw (diagrammo/diagrammo#2874).
- Comparison: `W_COMPARISON_NOT_A_STATUS` warns on a `status` cell that is no palette colour and points at `tag … marks dots` (diagrammo/diagrammo#2872).
