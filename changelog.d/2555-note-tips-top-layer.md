### Fixed

- **A faceted line chart's note tooltip can be read.** Each tooltip was drawn inside its own numbered tick, so every later tick and panel painted over it, and one near the canvas edge ran off the canvas. The tooltips are now one layer drawn last. A tooltip takes the other side of its tick when the first side does not fit, and is held inside the canvas when neither does (diagrammo/diagrammo#2555).
