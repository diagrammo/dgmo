### Added

- Sequence: the fit-to-width chip and the reader's controls (diagrammo/diagrammo#2969). `SequenceRenderOptions.onFitChange` reports the reader's new fit state (`{ keepOpen, showAll }`); given with `fitToWidth`, and not in an export, a chip above the diagram reads "N folded to fit · Show all" while fit folds a group, or "Full width · Fit again" under `fitToWidth: { showAll: true }`, which draws the diagram at full size with nothing folded. A tap on a group fit folded opens it and adds it to `keepOpen`. The chip takes a row above the drawing by growing the viewBox upward, so nothing drawn moves, and it carries `data-export-ignore`.

### Changed

- Sequence: under `fitToWidth`, a one-line message label wider than its arrow (a self-call's included) wraps onto two lines, at whole words, before any group folds. Fit never folds a group that holds one in `keepOpen`. A diagram that fits as it is draws exactly as without fit.
