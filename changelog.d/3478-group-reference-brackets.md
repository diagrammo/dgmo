### Changed

- Gantt and timeline reach another group's task one way: `[Backend].Deploy`, or `[Backend].[API].Deploy` for a nested group (§1.8, §13.9). The bare `Backend.Deploy` spelling is an `E_UNDECLARED_TARGET` error naming the bracketed rewrite, and a bare name is one task label, dots and all. A group is referenced with the sigil it is declared with, on every chart type (diagrammo/diagrammo#3478).
