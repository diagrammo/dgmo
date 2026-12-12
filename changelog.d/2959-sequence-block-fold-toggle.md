### Added

- Sequence: the top label of an `if` / `loop` / `parallel` block that holds a message is now a fold toggle (`data-block-toggle`), and so is a folded block's band label. At rest it draws as before. While the label is hovered, focused or armed by a first tap (`data-hover-armed`), a chevron shows before it, the frame turns solid in the accent colour and the label underlines. `data-hover-item` carries the tooltip text, for example "Fold this block — 2 branches, 5 messages". The chevron and outline carry `data-export-ignore`, and `interactiveFolds: false` removes them. A block with no message gets no toggle. Block labels are drawn after the section bands, so a host's Tab order reaches them after the sections (#2959).
- Share links: a new view-state key `cb` holds the folded sequence blocks by line. When present it is the whole set, so a link can carry a block the reader opened that the source folds (#2959).

### Fixed

- Share links: a sequence `cs` now replaces the source's section folds instead of adding to them, so a link can carry a section the reader opened. `cs: []` opens every section (#2959).
