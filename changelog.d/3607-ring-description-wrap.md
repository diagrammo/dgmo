### Fixed

- Ring: a layer description that fits the side column is no longer cut with `…` because the wrap guessed its width. Descriptions wrap by their measured width, so a sentence that fits stays on one line; one that still has to be cut keeps its whole text in `data-full-text` (diagrammo/diagrammo#3607).
