// Lookup indexes over the map data assets, derived at first use (#2849).
//
// `gazetteer.json` used to ship `byName` (folded city name → indices into
// `cities`) and `airports.json` shipped `airportIata` (folded IATA code →
// index into `airports`). Both are pure functions of data the files already
// carry, so they cost ~110 KB raw in every bundle that embeds the map data
// (the web editor's map chunk, the Obsidian plugin's main.js) for nothing.
// They are now built here, once per asset object, and memoized on it.
//
// Every place that injects `MapData` — `loadMapData`, the app's bundled JSON,
// the Obsidian plugin's vendored copy, `<dgmo-diagram>`'s fetch — goes through
// these two functions at the use site, so none of them has to rebuild anything
// itself. An asset that still carries the old index (an older vendored copy) is
// used as is.
//
// Kept free of d3/topojson imports: `completion.ts` is exported from the main
// index and imports this module.
import type { AirportData, Gazetteer } from './types';

// Byte-identical to the fold in geo.ts, completion.ts and
// scripts/build-map-data.mjs, so derived keys match what a lookup folds.
const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

const cityIndexes = new WeakMap<Gazetteer, Record<string, number[]>>();
const airportIndexes = new WeakMap<AirportData, Record<string, number>>();

/** Folded city name → indices into `gazetteer.cities`, ascending. Same keys,
 *  values and key order the build used to emit: the cities are sorted by
 *  folded name, so walking them in index order inserts the keys sorted. */
export function cityNameIndex(gazetteer: Gazetteer): Record<string, number[]> {
  if (gazetteer.byName) return gazetteer.byName;
  let index = cityIndexes.get(gazetteer);
  if (!index) {
    index = {};
    const cities = gazetteer.cities;
    for (let i = 0; i < cities.length; i++) {
      (index[fold(cities[i]![4])] ??= []).push(i);
    }
    cityIndexes.set(gazetteer, index);
  }
  return index;
}

/** Folded 3-letter IATA code → index into `airports.airports`. Read from
 *  `airports.iata` (three letters per airport, in airport order). */
export function airportCodeIndex(
  airports: AirportData
): Record<string, number> {
  if (airports.airportIata) return airports.airportIata;
  let index = airportIndexes.get(airports);
  if (!index) {
    index = {};
    const codes = airports.iata ?? '';
    const n = Math.min(airports.airports.length, Math.floor(codes.length / 3));
    for (let i = 0; i < n; i++) index[codes.slice(i * 3, i * 3 + 3)] = i;
    airportIndexes.set(airports, index);
  }
  return index;
}
