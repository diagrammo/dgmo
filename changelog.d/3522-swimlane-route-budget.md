### Fixed

- Swimlane: a diagram with nodes outside any lane (`E_SWIMLANE_UNKNOWN_LANE`) no longer takes minutes to render. Edge routing now has a fixed amount of search work per diagram, and searches that cannot beat a route already found stop early. A 146-line input that took 96 s now takes about 3 s. Every diagram in the gallery, the tests and the docs examples draws exactly as before.
