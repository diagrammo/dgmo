### Changed

- A framed chart no longer serialises its own SVG to measure it, with byte-identical output (diagrammo/diagrammo#3525): the title, subtitle and footer placement measure the drawing on the live tree instead of re-reading `outerHTML` twice per render, and the export measure reads each element's attributes once instead of on every lookup (a framed 96-task gantt went from 3 text scans, 3 serialisations and 76,543 attribute reads for 1,162 elements to 1 scan, 1 serialisation and 2 reads).
