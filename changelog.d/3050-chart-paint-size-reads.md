### Fixed

- A mounted data chart (`mountD3DataChart`) no longer reads the container's size on every redraw. It keeps the size its `ResizeObserver` last reported, so an edit at an unchanged size forces no layout; only a resize, or a host with no `ResizeObserver`, measures again (diagrammo/diagrammo#3050).
