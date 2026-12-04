### Fixed

- Italic text in diagrams now uses real Inter Italic and Bold Italic faces, shipped in `fonts/` beside Regular and Bold. Before, PNG and PDF exports drew italic labels upright, and the desktop app faked the italic by slanting upright letters, which clipped the top of the last letter. Exported SVGs embed the italic faces only when they contain italic text (diagrammo/diagrammo#2679).
