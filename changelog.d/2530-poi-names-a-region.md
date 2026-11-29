### Fixed

- **Map: a `poi` that names a country or US state now says so.** `poi Maryland` used to report "Unknown place — not in the gazetteer", which read as "Maryland is not on the map". It now reports `E_MAP_POI_IS_REGION`: the name is a US state, not a point; write it on its own line to shade it, or pin its largest city (`poi Baltimore`). `dgmo map-search` gives the same answer for a region name, and its no-match hint now shows coordinate syntax that parses (`poi <lat> <lon> as <alias>`) (diagrammo/diagrammo#2530).
