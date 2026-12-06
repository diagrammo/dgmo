### Added

- Whiteboard: an arrow or line end that sits on another connector's stroke, or inside its label, is attached to that connector (`whiteboardLineAttachments`, `whiteboardConnectorLabelBox`, `WHITEBOARD_LINE_ATTACH_PX`, plus `whiteboardSegmentPoint`, `whiteboardSegmentNormal` and `whiteboardNearestOnSegment`). No new syntax: like a shape, the binding is read off where the end sits (diagrammo/diagrammo#2688).

### Fixed

- Whiteboard: a connector label no longer steps away from an arrow that ends in it, and a stroke no longer hops over another one that ends on it (diagrammo/diagrammo#2688).
