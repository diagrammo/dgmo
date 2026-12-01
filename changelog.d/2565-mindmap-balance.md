### Changed

- **mindmap: small branches sit above and below the root.** With four or more first-level branches, the two smallest (a branch with at most two leaves) leave the sides: the earlier one in the source sits above the root, the later one below, with its leaves in a row beyond it. Folding a branch never moves it. The radial layout is unchanged (diagrammo/diagrammo#2565).

### Fixed

- **mindmap: the two sides are split as evenly as the branches allow.** The split gave each branch to the lighter side so far and never looked ahead, so a heavy branch late in the source landed on the heavier side: one branch on the left, three on the right.
- **mindmap: a map larger than its canvas no longer collapses into a narrow column.** The fit narrowed every box while the text kept its size, so labels broke inside words and the map grew taller with each pass. The map now picks node widths for the canvas shape, wider on a wide pane so labels wrap less, and what still overflows scales as one piece.
