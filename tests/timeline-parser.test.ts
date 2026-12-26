import { describe, it, expect } from 'vitest';
import { parseVisualization } from '../src/d3';
import { getPalette } from '../src/palettes';
import { parseTimelineDate, addDurationToDate } from '../src/timeline/parser';
import { formatDateLabel } from '../src/timeline/renderer';

const palette = getPalette('nord').light;

function parse(src: string) {
  return parseVisualization(src, palette);
}

function events(src: string) {
  return parse(src).timelineEvents;
}

function diagnostics(src: string) {
  return parse(src).diagnostics;
}

function warnings(src: string) {
  return diagnostics(src).filter((d) => d.severity === 'warning');
}

describe('timeline parser — date-first syntax', () => {
  describe('point events', () => {
    it('parses year-only date', () => {
      const evts = events('timeline\n1716 Joins crew');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1716');
      expect(evts[0].endDate).toBeNull();
      expect(evts[0].label).toBe('Joins crew');
    });

    it('parses year-month date', () => {
      const evts = events('timeline\n1718-05 Blockades Charleston');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1718-05');
      expect(evts[0].endDate).toBeNull();
      expect(evts[0].label).toBe('Blockades Charleston');
    });

    it('parses full date', () => {
      const evts = events('timeline\n1718-11-22 Final battle');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1718-11-22');
    });

    it('parses datetime with HH:MM', () => {
      const evts = events('timeline\n2026-03-20 14:30 Standup Meeting');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2026-03-20 14:30');
      expect(evts[0].label).toBe('Standup Meeting');
    });

    it('liberal input + year ladder: directive, carry-forward, dmy (BL-121)', () => {
      const a = events('timeline\nyear 2026\n7/4 Independence');
      expect(a[0].date).toBe('2026-07-04');

      const b = events('timeline\n2026-11-01 Kickoff\n01-10 Launch');
      expect(b.map((e) => e.date)).toEqual(['2026-11-01', '2027-01-10']);

      const c = events('timeline\nyear 2026\ndate-order dmy\n7/4 Bastille');
      expect(c[0].date).toBe('2026-04-07');

      const d = events('timeline\nMar 3, 2026 Kickoff');
      expect(d[0].date).toBe('2026-03-03');
    });

    it('parses single-digit hour (normalized to 2-digit)', () => {
      const evts = events('timeline\n2026-03-20 9:30 Morning Standup');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2026-03-20 09:30');
      expect(evts[0].label).toBe('Morning Standup');
    });

    it('parses midnight 00:00', () => {
      const evts = events('timeline\n2026-03-20 0:00 Midnight Event');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2026-03-20 00:00');
    });

    it('parses noon 12:00', () => {
      const evts = events('timeline\n2026-03-20 12:00 Noon Event');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2026-03-20 12:00');
    });
  });

  describe('range events', () => {
    it('parses range with spaces around arrow', () => {
      const evts = events('timeline\n1716 -> 1717 Sails under Hornigold');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1716');
      expect(evts[0].endDate).toBe('1717');
      expect(evts[0].label).toBe('Sails under Hornigold');
    });

    it('parses range with no spaces around arrow', () => {
      const evts = events('timeline\n1716->1717 Sails under Hornigold');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1716');
      expect(evts[0].endDate).toBe('1717');
      expect(evts[0].label).toBe('Sails under Hornigold');
    });

    it('parses range with full dates', () => {
      const evts = events('timeline\n2024-01-15 -> 2024-03-15 Sprint Planning');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2024-01-15');
      expect(evts[0].endDate).toBe('2024-03-15');
    });

    it('parses range with datetime', () => {
      const evts = events(
        'timeline\n2024-01-15 14:30 -> 2024-01-16 09:00 Meeting'
      );
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2024-01-15 14:30');
      expect(evts[0].endDate).toBe('2024-01-16 09:00');
    });
  });

  describe('duration events', () => {
    it('parses duration after name', () => {
      const evts = events('timeline\n2026-03-20 Sprint 1 duration: 30d');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('2026-03-20');
      expect(evts[0].label).toBe('Sprint 1');
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses weeks duration', () => {
      const evts = events('timeline\n2026-03-20 Sprint 1 duration: 2w');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses months duration', () => {
      const evts = events('timeline\n2024-01 Phase 1 duration: 3m');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses year duration', () => {
      const evts = events('timeline\n2024 Long project duration: 2y');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses hour duration', () => {
      const evts = events('timeline\n2024-01-15 10:00 Session duration: 2h');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses minute duration', () => {
      const evts = events('timeline\n2024-01-15 10:00 Break duration: 30min');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('parses decimal duration', () => {
      const evts = events('timeline\n2024-01 Phase 1 duration: 1.5m');
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });

    it('duration: metadata key is canonical', () => {
      const src = 'timeline\n2026-03-20 Phase Review duration: 30d';
      const evts = events(src);
      expect(evts).toHaveLength(1);
      expect(evts[0].endDate).not.toBeNull();
    });
  });

  describe('uncertain ? suffix', () => {
    it('uncertain end date', () => {
      const evts = events('timeline\n1718 -> 1719? Rackham builds crew');
      expect(evts).toHaveLength(1);
      expect(evts[0].uncertain).toBe(true);
      expect(evts[0].endDate).toBe('1719');
    });

    it('uncertain duration', () => {
      const evts = events('timeline\n2026-03-20 Sprint 1 duration: 30d?');
      expect(evts).toHaveLength(1);
      expect(evts[0].uncertain).toBe(true);
      expect(evts[0].endDate).not.toBeNull();
    });
  });

  describe('metadata', () => {
    it('parses trailing metadata', () => {
      const evts = events(
        'timeline\ntag Pirate as p\n  Blackbeard red\n1718-05 Blockades Charleston p: Blackbeard'
      );
      expect(evts).toHaveLength(1);
      expect(evts[0].metadata['pirate']).toBe('Blackbeard');
    });

    it('parses multiple metadata keys', () => {
      const evts = events(
        'timeline\ntag Pirate as p\n  Blackbeard red\n1718-05 Blockades Charleston p: Blackbeard, color: red'
      );
      expect(evts).toHaveLength(1);
      expect(evts[0].metadata['pirate']).toBe('Blackbeard');
    });

    it('parses metadata with duration', () => {
      const evts = events(
        'timeline\ntag Team as t\n  Engineering blue\n2026-03-20 Sprint 1 duration: 30d, t: Engineering'
      );
      expect(evts).toHaveLength(1);
      expect(evts[0].label).toBe('Sprint 1');
      expect(evts[0].metadata['team']).toBe('Engineering');
      expect(evts[0].endDate).not.toBeNull();
    });
  });

  describe('groups', () => {
    it('assigns group to indented events', () => {
      const src = `timeline
[Phase 1]
  2024-01 Event A
  2024-02 Event B`;
      const evts = events(src);
      expect(evts).toHaveLength(2);
      expect(evts[0].group).toBe('Phase 1');
      expect(evts[1].group).toBe('Phase 1');
    });

    it('clears group on un-indented line', () => {
      const src = `timeline
[Phase 1]
  2024-01 Event A
2024-02 Event B`;
      const evts = events(src);
      expect(evts).toHaveLength(2);
      expect(evts[0].group).toBe('Phase 1');
      expect(evts[1].group).toBeNull();
    });

    it('parses group with trailing metadata', () => {
      const src = `timeline
tag Team as t
  British blue
[Royal Navy] t: British
  1718-07 Woodes Rogers arrives`;
      const result = parse(src);
      expect(result.timelineGroups).toHaveLength(1);
      expect(result.timelineGroups[0].metadata).toHaveProperty('team');
      expect(result.timelineGroups[0].metadata['team']).toBe('British');
    });

    it('group metadata inherits to child events', () => {
      const src = `timeline
tag Team as t
  British blue
  Pirate red
[Royal Navy] t: British
  1718-07 Woodes Rogers arrives`;
      const evts = events(src);
      expect(evts).toHaveLength(1);
      expect(evts[0].metadata['team']).toBe('British');
    });

    it('event metadata overrides group metadata', () => {
      const src = `timeline
tag Team as t
  British blue
  Pirate red
[Royal Navy] t: British
  1718-07 Woodes Rogers arrives t: Pirate`;
      const evts = events(src);
      expect(evts).toHaveLength(1);
      expect(evts[0].metadata['team']).toBe('Pirate');
    });

    it('parses group with trailing color', () => {
      const src = `timeline
[Royal Navy] blue
  1718-07 Woodes Rogers arrives`;
      const result = parse(src);
      expect(result.timelineGroups).toHaveLength(1);
      expect(result.timelineGroups[0].color).not.toBeNull();
    });
  });

  describe('duration guard', () => {
    it('does not misparse duration-like token right after date', () => {
      const evts = events('timeline\n1918 42d Street Parade');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1918');
      expect(evts[0].label).toBe('42d Street Parade');
      expect(evts[0].endDate).toBeNull();
    });

    it('keeps a leading duration-like word in the name with explicit duration', () => {
      const evts = events('timeline\n1918 42d Street Parade duration: 30d');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1918');
      expect(evts[0].label).toBe('42d Street Parade');
      expect(evts[0].endDate).not.toBeNull();
    });
  });

  describe('names starting with numbers', () => {
    it('handles numeric name prefix', () => {
      const evts = events('timeline\n1718 3rd Crusade');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('1718');
      expect(evts[0].label).toBe('3rd Crusade');
    });
  });

  describe('BCE / pre-year-1 dates (§15)', () => {
    it('parses `753 BCE` to a signed-year date', () => {
      const evts = events('timeline\n753 BCE Rome founded');
      expect(evts).toHaveLength(1);
      expect(evts[0].date).toBe('-753');
      expect(evts[0].label).toBe('Rome founded');
    });

    it('accepts the `BC` short marker', () => {
      const evts = events('timeline\n44 BC Caesar assassinated');
      expect(evts[0].date).toBe('-44');
      expect(evts[0].label).toBe('Caesar assassinated');
    });

    it('treats CE / AD as positive no-ops', () => {
      expect(events('timeline\n14 CE Augustus dies')[0].date).toBe('14');
      expect(events('timeline\n800 AD Charlemagne crowned')[0].date).toBe(
        '800'
      );
    });

    it('parses a BCE→CE range', () => {
      const evts = events('timeline\n27 BCE -> 14 CE Reign of Augustus');
      expect(evts[0].date).toBe('-27');
      expect(evts[0].endDate).toBe('14');
      expect(evts[0].label).toBe('Reign of Augustus');
    });

    it('parses BCE with month granularity', () => {
      const evts = events('timeline\n44-03 BCE Ides of March');
      expect(evts[0].date).toBe('-44-03');
    });

    it('does not treat a stray short number as a year', () => {
      const evts = events('timeline\n2020 5 alarm fire');
      expect(evts[0].date).toBe('2020');
      expect(evts[0].label).toBe('5 alarm fire');
    });

    it('reads an era-suffixed year past four digits whole (#2499)', () => {
      const evts = events(
        'timeline\n10000 BCE Farming begins\n9500 BCE Gobekli Tepe'
      );
      expect(evts.map((e) => e.date)).toEqual(['-10000', '-9500']);
      expect(evts[0].label).toBe('Farming begins');
      expect(parseTimelineDate(evts[0].date)).toBeLessThan(
        parseTimelineDate(evts[1].date)
      );
      expect(formatDateLabel('-10000')).toBe('10000 BCE');
      expect(events('timeline\n12000 CE Far future')[0].date).toBe('12000');
    });

    it('warns on and drops a plain five-digit or minus-signed year (#2499)', () => {
      for (const line of ['12000 Beyond', '-0500 BCE thing']) {
        const r = parse(`timeline\n1900 Anchor\n${line}`);
        expect(r.timelineEvents.map((e) => e.date)).toEqual(['1900']);
        const token = line.split(' ')[0];
        const w = r.diagnostics.filter(
          (d) => d.severity === 'warning' && d.line === 3
        );
        expect(w).toHaveLength(1);
        expect(w[0].message).toContain(`'${token}'`);
        expect(w[0].message).toContain('era suffix');
      }
    });

    it('does not false-match a word starting with BC/CE', () => {
      const evts = events('timeline\n2020 BCElectronics launch');
      expect(evts[0].date).toBe('2020');
      expect(evts[0].label).toBe('BCElectronics launch');
    });
  });

  describe('seconds (HH:MM:SS) (§15)', () => {
    it('parses a timestamp with seconds', () => {
      const evts = events('timeline\n2024-01-15 14:30:45 Launch');
      expect(evts[0].date).toBe('2024-01-15 14:30:45');
      expect(evts[0].label).toBe('Launch');
    });

    it('warns on out-of-range seconds', () => {
      const w = warnings('timeline\n2024-01-15 14:30:75 Bad');
      expect(w.some((d) => /Invalid time/.test(d.message))).toBe(true);
    });

    it('supports a seconds duration unit', () => {
      const evts = events('timeline\n2024-01-15 10:00:00 Boot duration: 45s');
      expect(evts[0].endDate).toBe('2024-01-15 10:00:45');
    });
  });

  describe('date primitives', () => {
    it('orders BCE dates left of CE on the numeric scale', () => {
      const jan753 = parseTimelineDate('-753');
      const dec753 = parseTimelineDate('-753-12');
      const jan752 = parseTimelineDate('-752');
      const ce14 = parseTimelineDate('14');
      expect(jan753).toBeLessThan(dec753);
      expect(dec753).toBeLessThan(jan752);
      expect(jan752).toBeLessThan(ce14);
    });

    it('parseTimelineDate folds seconds into the fraction', () => {
      expect(parseTimelineDate('2024-01-01 00:00:30')).toBeGreaterThan(
        parseTimelineDate('2024-01-01 00:00:00')
      );
    });

    it('formatDateLabel renders BCE and seconds', () => {
      expect(formatDateLabel('-753')).toBe('753 BCE');
      expect(formatDateLabel('-0044-03')).toBe('Mar 44 BCE');
      expect(formatDateLabel('2024-06-15 14:30:45')).toBe(
        'Jun 15, 2024 14:30:45'
      );
    });

    it('addDurationToDate handles seconds and BCE arithmetic', () => {
      expect(addDurationToDate('2024-01-15 10:00:00', 90, 's')).toBe(
        '2024-01-15 10:01:30'
      );
      expect(addDurationToDate('-753', 50, 'y')).toBe('-703');
    });
  });

  describe('eras and markers', () => {
    it('parses inline era', () => {
      const src = 'timeline\nera 1716 -> 1718 Nassau Republic';
      const result = parse(src);
      expect(result.timelineEras).toHaveLength(1);
      expect(result.timelineEras[0].startDate).toBe('1716');
      expect(result.timelineEras[0].endDate).toBe('1718');
      expect(result.timelineEras[0].label).toBe('Nassau Republic');
    });

    it('parses inline marker', () => {
      const src = 'timeline\nmarker 1718-07 Woodes Rogers arrives orange';
      const result = parse(src);
      expect(result.timelineMarkers).toHaveLength(1);
      expect(result.timelineMarkers[0].date).toBe('1718-07');
      expect(result.timelineMarkers[0].label).toBe('Woodes Rogers arrives');
    });

    it('parses era block', () => {
      const src = `timeline
era
  1716->1718 Nassau Republic
1718 Event`;
      const result = parse(src);
      expect(result.timelineEras).toHaveLength(1);
      expect(result.timelineEvents).toHaveLength(1);
    });

    it('parses marker block', () => {
      const src = `timeline
marker
  1718-07 Woodes Rogers arrives
1718 Event`;
      const result = parse(src);
      expect(result.timelineMarkers).toHaveLength(1);
      expect(result.timelineEvents).toHaveLength(1);
    });

    // ── Liberal date input (BL-121) ──
    it('inline era accepts month-name + slash range dates', () => {
      const result = parse(
        'timeline\nyear 2026\nera Jul 4 -> 8/21 Summer teal'
      );
      expect(result.timelineEras).toHaveLength(1);
      expect(result.timelineEras[0].startDate).toBe('2026-07-04');
      expect(result.timelineEras[0].endDate).toBe('2026-08-21');
      expect(result.timelineEras[0].label).toBe('Summer');
      expect(result.timelineEras[0].color).not.toBeNull();
    });

    it('inline marker accepts a slash date', () => {
      const result = parse('timeline\nyear 2026\nmarker 6/15 Release green');
      expect(result.timelineMarkers).toHaveLength(1);
      expect(result.timelineMarkers[0].date).toBe('2026-06-15');
      expect(result.timelineMarkers[0].label).toBe('Release');
      expect(result.timelineMarkers[0].color).not.toBeNull();
    });

    it('era/marker blocks accept liberal dates and derive the year', () => {
      const src = `timeline
year 2026
era
  Apr 6 -> Apr 10 Conference
marker
  7/4 Independence Day
2026-12-01 Event`;
      const result = parse(src);
      expect(result.timelineEras[0]).toMatchObject({
        startDate: '2026-04-06',
        endDate: '2026-04-10',
        label: 'Conference',
      });
      expect(result.timelineMarkers[0]).toMatchObject({
        date: '2026-07-04',
        label: 'Independence Day',
      });
    });

    it('bare-year eras still render byte-identically (regression)', () => {
      const result = parse('timeline\nera 1716 -> 1718 Nassau Republic');
      expect(result.timelineEras[0]).toMatchObject({
        startDate: '1716',
        endDate: '1718',
        label: 'Nassau Republic',
      });
    });
  });

  describe('tag groups', () => {
    it('parses tag block', () => {
      const src = `timeline
tag Crew as p
  Blackbeard red
  Hornigold blue
1716 Joins crew p: Blackbeard`;
      const result = parse(src);
      expect(result.timelineTagGroups).toHaveLength(1);
      expect(result.timelineTagGroups[0].name).toBe('Crew');
      expect(result.timelineEvents[0].metadata['crew']).toBe('Blackbeard');
    });
  });

  describe('diagnostics', () => {
    it('warns on invalid time', () => {
      const w = warnings('timeline\n2026-03-20 25:00 Invalid Time');
      expect(w.some((d) => d.message.includes('Hours must be 0-23'))).toBe(
        true
      );
    });

    it('errors on bare name without date (E_UNRECOGNIZED_LINE)', () => {
      const r = parseVisualization('timeline\nJust A Name');
      expect(
        r.diagnostics.some(
          (d) => d.code === 'E_UNRECOGNIZED_LINE' && d.severity === 'error'
        )
      ).toBe(true);
    });

    it('warns when line starts with invalid numeric prefix', () => {
      const w = warnings('timeline\n17 Some Event');
      expect(w.some((d) => d.message.includes('Expected date format'))).toBe(
        true
      );
    });

    it('no diagnostics for valid events', () => {
      const diags = diagnostics('timeline\n1718 Event A\n1716 -> 1717 Event B');
      expect(diags).toHaveLength(0);
    });

    it('warns on bare date with no name (AC 17)', () => {
      const w = warnings('timeline\n1718');
      expect(w.some((d) => d.message.includes('Event needs a name'))).toBe(
        true
      );
    });

    it('warns on bare range with no name', () => {
      const w = warnings('timeline\n1716 -> 1717');
      expect(w.some((d) => d.message.includes('Event needs a name'))).toBe(
        true
      );
    });

    it('warns when both end date and duration: metadata present', () => {
      const result = parse('timeline\n1716 -> 1717 Event duration: 30d');
      const w = result.diagnostics.filter(
        (d) =>
          d.severity === 'warning' &&
          d.message.includes('both an end date and duration')
      );
      expect(w).toHaveLength(1);
      expect(result.timelineEvents[0].endDate).toBe('1717');
    });

    it('range with trailing duration-like token keeps it in name', () => {
      const evts = events('timeline\n1716 -> 1717 Event 30d');
      expect(evts).toHaveLength(1);
      expect(evts[0].label).toBe('Event 30d');
      expect(evts[0].endDate).toBe('1717');
    });

    it('no events found warning', () => {
      const w = warnings('timeline');
      expect(w.some((d) => d.message.includes('No events found'))).toBe(true);
    });
  });

  describe('realistic multi-event timeline', () => {
    it('parses the pirate timeline from the spec', () => {
      const src = `timeline Golden Age of Piracy

tag Crew as p
  Blackbeard red
  Hornigold blue
  Rackham green

era 1716 -> 1718 Nassau Republic
era 1718 -> 1720 Woodes Rogers Era orange

[Blackbeard]
  1716 Joins Hornigold's crew p: Blackbeard
  1716 -> 1717 Learns navigation p: Blackbeard
  1717 -> 1718 Commands Queen Anne's Revenge p: Blackbeard
  1718-05 Blockades Charleston p: Blackbeard
  1718-11 Final battle at Ocracoke p: Blackbeard

[Hornigold]
  1713 Begins privateering p: Hornigold
  1716 -> 1717 Mentors Blackbeard p: Hornigold
  1718 Accepts royal pardon p: Hornigold
  1718 -> 1719 Hunts former allies p: Hornigold

[Royal Navy] t: British
  1718-07 Woodes Rogers arrives
  1718 -> 1720 Nassau occupation
  1720-01 Pardons expire

marker 1718-07 Woodes Rogers arrives orange
marker 1720-01 End of Golden Age red`;

      const result = parse(src);
      expect(result.title).toBe('Golden Age of Piracy');
      expect(result.timelineEvents.length).toBeGreaterThanOrEqual(12);
      expect(result.timelineEras).toHaveLength(2);
      expect(result.timelineMarkers).toHaveLength(2);
      expect(result.timelineGroups).toHaveLength(3);
      expect(result.timelineTagGroups).toHaveLength(1);

      // Verify group assignment
      const blackbeardEvents = result.timelineEvents.filter(
        (e) => e.group === 'Blackbeard'
      );
      expect(blackbeardEvents.length).toBe(5);

      // Verify duration event
      const nassauOccupation = result.timelineEvents.find((e) =>
        e.label.includes('Nassau occupation')
      );
      expect(nassauOccupation).toBeDefined();
      expect(nassauOccupation!.endDate).not.toBeNull();

      // Verify tag metadata
      const joinsCrew = result.timelineEvents.find((e) =>
        e.label.includes('Joins Hornigold')
      );
      expect(joinsCrew).toBeDefined();
      expect(joinsCrew!.metadata['crew']).toBe('Blackbeard');
    });
  });
});

describe('timeline parser — display directives (§15.6)', () => {
  it('defaults: scale on, swimlanes off, no active-tag', () => {
    const p = parse('timeline\n1716 Joins crew');
    expect(p.timelineScale).toBe(true);
    expect(p.timelineSwimlanes).toBe(false);
    expect(p.timelineActiveTag).toBeUndefined();
  });

  it('`no-scale` drops the date scale', () => {
    const p = parse('timeline\nno-scale\n1716 Joins crew');
    expect(p.timelineScale).toBe(false);
    // directive is consumed, not treated as an event
    expect(p.timelineEvents).toHaveLength(1);
    expect(warnings('timeline\nno-scale\n1716 Joins crew')).toHaveLength(0);
  });

  it('`swimlanes` forces swimlane rendering', () => {
    const p = parse('timeline\nswimlanes\n1716 Joins crew');
    expect(p.timelineSwimlanes).toBe(true);
    expect(p.timelineEvents).toHaveLength(1);
  });

  it('`active-tag <group>` is captured for render-time resolution', () => {
    const p = parse(
      'timeline\ntag Crew as c\n  Blackbeard red\n  Bonnet green\nactive-tag Crew\n1716 Joins crew c: Blackbeard'
    );
    expect(p.timelineActiveTag).toBe('Crew');
  });

  it('`active-tag none` is captured (suppresses colouring at render)', () => {
    const p = parse('timeline\nactive-tag none\n1716 Joins crew');
    expect(p.timelineActiveTag).toBe('none');
  });

  it('none of the directives emit "expected a date" warnings', () => {
    const w = warnings(
      'timeline\nno-scale\nswimlanes\nactive-tag none\n1716 Joins crew'
    );
    expect(w).toHaveLength(0);
  });
});
