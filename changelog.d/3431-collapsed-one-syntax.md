### Changed

- An org person folds with the bare `collapsed` flag, as on every other chart type: `Anne Bonny collapsed`, or `Anne Bonny role: Quartermaster, collapsed` after metadata. `collapsed: true` on a person, same-line or indented, now warns `W_UNKNOWN_DIRECTIVE` and folds nothing. `applyCollapsedMarker` and `applyCollapsedMarkerAtLine` lost their `form` argument and always write the bare flag (diagrammo/diagrammo#3431).

### Removed

- `applyIndentedGroupCollapsedMarkerAtLine` and the `CollapsedMarkerForm` type. `collapsed` is no longer a c4 metadata key: a c4 element folds nothing, so `collapsed: true` on it warns `W_UNKNOWN_METADATA_KEY`. `[Group] collapsed` still folds a c4 group (diagrammo/diagrammo#3431).

### Fixed

- A timeline lane's removed `[Lane] collapsed: true` folded silently; it now warns and folds nothing, like every other removed spelling (diagrammo/diagrammo#3431).
