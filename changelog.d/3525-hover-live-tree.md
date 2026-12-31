### Changed

- Baking hover CSS into a rendered SVG reads the tree the renderer just built instead of parsing the SVG string back into a second DOM, so a render no longer reparses its own output; the CSS is unchanged (diagrammo/diagrammo#3525).
