### Changed

- Map data is about 106 KB smaller raw (37 KB gzipped): `gazetteer.json` no longer ships the `byName` name index and `airports.json` replaces its `airportIata` map with `iata`, the codes three letters per airport. Both lookups are built from the data on first use, so the web editor's map chunk and every bundle that embeds the map data shrink (diagrammo/diagrammo#2849). `Gazetteer.byName` and `AirportData.airportIata` are now optional in the types; data that still carries them is read as is.
