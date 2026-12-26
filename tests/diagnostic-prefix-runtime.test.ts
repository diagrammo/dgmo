// A diagnostic code's prefix predicts the severity the parser emits it at
// (#3426): E_ is an error, W_ and I_ are warnings. The registry test checks
// the authored severity; this one checks the RUNTIME severity, by parsing
// every registered example and each form the #3426 audit found drifting.
import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { listDiagnosticCodes } from '../src/diagnostics-registry';
import type { DgmoError } from '../src/diagnostics';

const prefixMismatch = (d: DgmoError): boolean => {
  const p = d.code?.[0];
  if (p === 'E') return d.severity !== 'error';
  if (p === 'W' || p === 'I') return d.severity !== 'warning';
  return false;
};

describe('diagnostic code prefix matches runtime severity (#3426)', () => {
  it('every registered example emits codes whose prefix matches severity', () => {
    const bad: string[] = [];
    for (const spec of listDiagnosticCodes()) {
      if (!spec.example) continue;
      let diagnostics: DgmoError[];
      try {
        diagnostics = parseDgmo(spec.example).diagnostics;
      } catch {
        continue;
      }
      for (const d of diagnostics.filter(prefixMismatch)) {
        bad.push(`${spec.code} example → ${d.code} at ${d.severity}`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  const forms: Array<[string, string, string, 'error' | 'warning']> = [
    [
      'event-line non-ISO date',
      'event-line X\n\n1900 Anchor\n12000 Beyond',
      'W_EVENT_LINE_BAD_DATE',
      'warning',
    ],
    [
      'event-line era chronology',
      'event-line X\n\n[A]\n  2020 First\n  2024 Late\n\n[B]\n  2022 Early',
      'W_EVENT_LINE_ERA_DATE_ORDER',
      'warning',
    ],
    [
      'event-line fast-follow token',
      'event-line X\ndirection-tb\n\n2020 A\n  one',
      'W_EVENT_LINE_UNSUPPORTED',
      'warning',
    ],
    [
      'swimlane bare name in two lanes',
      'swimlane T\nlane Customs\n  Inspect\nlane Harbor\n  Inspect\nlane Port\n  Load -> Inspect',
      'W_SWIMLANE_AMBIGUOUS_NODE',
      'warning',
    ],
    [
      'version-control duplicate commit message',
      'version-control A\n\nmain\n  Fix\n  Fix\n  cherry-pick Fix',
      'W_VERSION_CONTROL_AMBIGUOUS_REF',
      'warning',
    ],
    [
      'version-control node cap',
      ['version-control Big', '', 'main']
        .concat(Array.from({ length: 5001 }, (_, i) => `  c${i}`))
        .join('\n'),
      'W_VERSION_CONTROL_TOO_MANY_NODES',
      'warning',
    ],
    [
      'version-control unknown branch',
      'version-control U\n\nmain\n  A\n  merge ghostbranch',
      'W_VERSION_CONTROL_UNKNOWN_BRANCH',
      'warning',
    ],
    [
      'hex colour literal in a colour slot',
      'scatter\nx-axis GDP\ny-axis Power\n\n[North America] #e6194b\n  United States 76300 12700',
      'W_INVALID_COLOR',
      'warning',
    ],
    [
      'unknown colour word in a trailing slot',
      'mindmap Wine\n\ntag Style as s\n  Red red\n  Rosé pink\n\nReds s: Red\n  Cabernet',
      'W_INVALID_COLOR',
      'warning',
    ],
  ];

  it.each(forms)('%s emits %s', (_name, src, code, severity) => {
    const hit = parseDgmo(src).diagnostics.filter((d) => d.code === code);
    expect(hit.length, `no ${code}`).toBeGreaterThan(0);
    expect(hit.every((d) => d.severity === severity)).toBe(true);
  });
});
