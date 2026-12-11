### Fixed

- Sequence: a long message label no longer runs across the whole canvas and
  shrinks the diagram. It wraps to its arrow's width (at least about 45
  characters), the row grows to hold the lines, and past three lines it ends in
  `…` with the full text on hover and in the SVG `<title>`. `\n` in a label
  breaks the line where the author types it (diagrammo/diagrammo#2977).
