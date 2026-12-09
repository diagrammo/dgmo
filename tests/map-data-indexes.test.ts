// #2849: the map data no longer ships its derivable lookup indexes
// (`gazetteer.byName`, `airports.airportIata`); src/map/data/indexes.ts builds
// them at first use. These tests pin both halves: the shipped files are lean,
// and the derived indexes are exactly what the build used to emit.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AirportData, Gazetteer } from '../src/map/data/types';
import { airportCodeIndex, cityNameIndex } from '../src/map/data/indexes';

const DATA = resolve(__dirname, '../src/map/data');
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(DATA, name), 'utf8')) as T;

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

describe('map data indexes — not shipped (#2849)', () => {
  it('gazetteer.json carries no byName and airports.json no airportIata', () => {
    expect(Object.keys(load<Gazetteer>('gazetteer.json')).sort()).toEqual([
      'alt',
      'cities',
      'tz',
      'zones',
    ]);
    expect(Object.keys(load<AirportData>('airports.json')).sort()).toEqual([
      'airports',
      'iata',
    ]);
  });
});

describe('cityNameIndex', () => {
  const gaz = load<Gazetteer>('gazetteer.json');
  const index = cityNameIndex(gaz);

  it('lists every city once, under its folded name, in ascending index order', () => {
    let total = 0;
    for (const [key, list] of Object.entries(index)) {
      total += list.length;
      for (let k = 0; k < list.length; k++) {
        expect(fold(gaz.cities[list[k]!]![4])).toBe(key);
        if (k > 0) expect(list[k]!).toBeGreaterThan(list[k - 1]!);
      }
    }
    expect(total).toBe(gaz.cities.length);
  });

  it('keeps the keys in the codepoint order the build emitted', () => {
    const keys = Object.keys(index);
    expect(keys).toEqual([...keys].sort(cmp));
  });

  it('is built once per gazetteer', () => {
    expect(cityNameIndex(gaz)).toBe(index);
  });

  it('reads an older asset that still ships byName as is', () => {
    const byName = { portland: [0] };
    const legacy: Gazetteer = { cities: gaz.cities, alt: {}, byName };
    expect(cityNameIndex(legacy)).toBe(byName);
  });
});

describe('airportCodeIndex', () => {
  const air = load<AirportData>('airports.json');
  const index = airportCodeIndex(air);

  it('maps every folded code to its airport, in airport order', () => {
    expect(Object.keys(index)).toHaveLength(air.airports.length);
    Object.entries(index).forEach(([code, i], n) => {
      expect(code).toMatch(/^[a-z]{3}$/);
      expect(i).toBe(n);
      expect(air.iata!.slice(i * 3, i * 3 + 3)).toBe(code);
    });
    expect(air.airports[index['jfk']!]![4]).toMatch(/Kennedy/);
    expect(air.airports[index['lhr']!]![4]).toMatch(/Heathrow/);
  });

  it('is built once per asset', () => {
    expect(airportCodeIndex(air)).toBe(index);
  });

  it('reads an older asset that still ships airportIata as is', () => {
    const airportIata = { jfk: 0 };
    const legacy: AirportData = { airports: air.airports, airportIata };
    expect(airportCodeIndex(legacy)).toBe(airportIata);
  });
});
