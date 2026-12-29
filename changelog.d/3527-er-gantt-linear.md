### Fixed

- Large ER diagrams and gantt charts no longer slow down with the square of their size. Working out each table's role filtered every relationship once per table, and finding a gantt group's start offset searched every group once per task; both now read an index built once. Output is unchanged (diagrammo/diagrammo#3527).
