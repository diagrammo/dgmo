import { describe, expect, it } from 'vitest';
import { unitizeMeta } from '../src/utils/meta-units';
import { renderOrgForExport } from '../src/org/renderer';
import { getPalette } from '../src/palettes';

describe('unitizeMeta (#2577)', () => {
  it('moves a known suffix onto a numeric value', () => {
    expect(unitizeMeta('latency-ms', '4')).toEqual({
      key: 'latency',
      value: '4 ms',
    });
    expect(unitizeMeta('max-rps', '1500')).toEqual({
      key: 'max',
      value: '1500 rps',
    });
    expect(unitizeMeta('Size-GB', '2.5')).toEqual({
      key: 'Size',
      value: '2.5 GB',
    });
  });

  it('writes a percent flush against the number', () => {
    expect(unitizeMeta('uptime-pct', '99.9')).toEqual({
      key: 'uptime',
      value: '99.9%',
    });
  });

  it('leaves the row alone when the value is not a plain number', () => {
    expect(unitizeMeta('latency-ms', 'fast')).toEqual({
      key: 'latency-ms',
      value: 'fast',
    });
    expect(unitizeMeta('latency-ms', '4ms')).toEqual({
      key: 'latency-ms',
      value: '4ms',
    });
  });

  it('leaves unknown suffixes and bare suffix keys alone', () => {
    expect(unitizeMeta('cost-usd', '4')).toEqual({
      key: 'cost-usd',
      value: '4',
    });
    expect(unitizeMeta('ms', '4')).toEqual({ key: 'ms', value: '4' });
    expect(unitizeMeta('-ms', '4')).toEqual({ key: '-ms', value: '4' });
  });
});

describe('org cards draw unit-suffixed metadata with the unit (#2577)', () => {
  it('renders latency-ms: 4 as key "latency" and value "4 ms"', () => {
    const svg = renderOrgForExport(
      'org Units\n\nGateway\n  latency-ms: 4\n',
      'light',
      getPalette('nord').light
    );
    expect(svg).toContain('>latency<');
    expect(svg).toContain('>4 ms<');
    expect(svg).not.toContain('>latency-ms<');
  });
});
