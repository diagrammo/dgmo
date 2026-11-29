### Fixed

- Arc diagrams: a long node label stays inside the canvas in both layouts. It wraps onto up to three lines first, as many as the node's slot holds side by side, and the last line is cut with `…` only when wrapping is not enough; the node then carries its full name in `data-full-text` and shows it while hovered. A rotated label's reach is capped at a third of the plot and at the room left of its own dot, and a preview whose labels reach past the container's height is scaled down to fit instead of running off the bottom (diagrammo/diagrammo#2417).
