### Fixed

- Class, ER and infra diagrams now accept class, table, column and node names in any script (CJK, Arabic, Greek and others). They used to fail with "No classes found", "No tables found" or "Unexpected line". Infra node names may also start with an emoji. Class names still start uppercase in cased scripts; caseless scripts such as CJK and Arabic are accepted as they are. PNG output still leaves emoji out (diagrammo/diagrammo#2508).
