### Changed

- Comparison charts: a declared scale named like a built-in one, on its set, now extends it instead of replacing it. `tag Status marks` with `Blocked purple` keeps every status colour and adds `Blocked`; a listed value overrides its own mark or colour. A bare `marks` takes the built-in's set; a scale named on another set still replaces it (diagrammo/diagrammo#2917).
- Comparison charts: a cell-colour tag on a verdict preset's glyph (`check`, `stars`, `score`, `trend`, `pugh`) recolours the glyph again, as on an uncoloured one, instead of drawing a dot beside it. A mark with a written or status colour, or on the author's own `dots` or `colored` ramp, keeps the dot (diagrammo/diagrammo#2917).
