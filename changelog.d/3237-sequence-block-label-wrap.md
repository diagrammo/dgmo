### Fixed

- Sequence: a long block label wraps like a message label — to its frame's
  width, at most 3 lines, then `…` with the full text on hover — and the room
  above the block's first message grows by its extra lines, so a long wrapped
  first message label no longer draws over it. An `else if` / `else` divider's
  label gets the same room when its first message's label reaches it
  (diagrammo/diagrammo#3237).
