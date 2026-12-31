### Changed

- Rendering builds less per chart, with byte-identical output (diagrammo/diagrammo#3525): the export measure compiles each attribute and style-property reader once instead of on every read (a 96-task gantt built 56,930 regular expressions for 1,157 elements), and a `function` chart lexes each expression once instead of at every sample (4,824 lexes for 4 expressions).
