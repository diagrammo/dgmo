import { describe, it, expect } from 'vitest';
import {
  parseSequenceDgmo,
  buildRenderSequence,
  computeActivations,
  isSequenceNote,
  type SequenceBlock,
  type SequenceNote,
} from '../src/advanced';

// ============================================================
// Old syntax produces errors
// ============================================================
describe('old syntax produces errors', () => {
  it('A -> B: msg gives migration hint', () => {
    const result = parseSequenceDgmo('A -setup-> B\nC -> D: msg');
    expect(result.error).toMatch(/Colon syntax is no longer supported/);
    expect(result.error).toMatch(/C -msg-> D/);
  });

  it('A ~> B: msg gives migration hint', () => {
    const result = parseSequenceDgmo('A -setup-> B\nC ~> D: fire');
    expect(result.error).toMatch(/Colon syntax is no longer supported/);
    expect(result.error).toMatch(/C ~fire~> D/);
  });

  // Regression: the guard used to require a single token either side, so any
  // participant name with a space slipped past it and the line was accepted as
  // a bare arrow to a participant named `Python Bridge: POST /mcp`. It rendered
  // silently and wrongly. One row per cell rather than one combined case — the
  // single/single cell is the only one that was ever covered.
  describe.each([
    ['single -> single', 'C -> D: msg', 'C -msg-> D'],
    ['multi -> single', 'C D -> E: msg', 'C D -msg-> E'],
    ['single -> multi', 'C -> D E: msg', 'C -msg-> D E'],
    [
      'multi -> multi',
      'Dify Agent -> Python Bridge: go',
      'Dify Agent -go-> Python Bridge',
    ],
    [
      'async multi -> multi',
      'Dify Agent ~> Python Bridge: go',
      'Dify Agent ~go~> Python Bridge',
    ],
  ])('colon syntax is caught for %s', (_name, line, hint) => {
    it('errors with the rewritten line', () => {
      const result = parseSequenceDgmo(`A -setup-> B\n${line}`);
      expect(result.error).toMatch(/Colon syntax is no longer supported/);
      expect(result.error).toContain(hint);
    });
  });

  it('a colon swallowed into a participant name is rejected', () => {
    // The labeled-arrow parser succeeds here and never reaches the guard above,
    // so this is caught where the participant is created instead.
    const result = parseSequenceDgmo('A -setup-> B\nC -msg-> D E: extra');
    expect(result.error).toMatch(/is not a participant name/);
    expect(result.error).toMatch(/A -message-> B/);
  });

  it('leaves same-line metadata on a bare arrow alone', () => {
    const result = parseSequenceDgmo(
      'tag Role as c\n  Caching blue\n  Other green\n\nA -setup-> B\nA -> B c: Caching'
    );
    expect(result.error).toBeNull();
    expect(result.participants.map((p) => p.id)).toEqual(['A', 'B']);
  });

  it('leaves position metadata on a bare arrow alone', () => {
    const result = parseSequenceDgmo('A -setup-> B\nA -> B position: 3');
    expect(result.error).toBeNull();
    expect(result.participants.map((p) => p.id)).toEqual(['A', 'B']);
  });

  it('leaves a deliberately quoted name containing a colon alone', () => {
    const result = parseSequenceDgmo('A -setup-> B\nA -> "B: literal"');
    expect(result.error).toBeNull();
    expect(result.participants.map((p) => p.id)).toContain('B: literal');
  });

  it('<-> gives error', () => {
    const result = parseSequenceDgmo('A -setup-> B\nA <-> B');
    expect(result.error).toMatch(/is not an arrow in sequence/);
  });

  it('<~> gives error', () => {
    const result = parseSequenceDgmo('A -setup-> B\nA <~> B');
    expect(result.error).toMatch(/is not an arrow in sequence/);
  });

  it('<-label-> gives error', () => {
    const result = parseSequenceDgmo('A <-data sync-> B');
    expect(result.error).toMatch(/is not an arrow in sequence/);
  });

  it('<~label~> gives error', () => {
    const result = parseSequenceDgmo('A <~heartbeat~> B');
    expect(result.error).toMatch(/is not an arrow in sequence/);
  });

  it('async prefix is rejected with helpful error', () => {
    const result = parseSequenceDgmo('async A -msg-> B');
    expect(result.error).toMatch(/Use ~> for async messages/);
    expect(result.messages).toHaveLength(0);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].message).toMatch(/Use ~> for async messages/);
    expect(result.diagnostics[0].severity).toBe('error');
  });
});

// ============================================================
// New arrow syntax — labeled calls
// ============================================================
describe('labeled call arrows', () => {
  it('-label-> produces correct SequenceMessage', () => {
    const result = parseSequenceDgmo('User -login-> API');
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toMatchObject({
      from: 'User',
      to: 'API',
      label: 'login',
    });
    expect(result.messages[0].async).toBeFalsy();
  });

  it('~label~> produces async message', () => {
    const result = parseSequenceDgmo('API ~event~> Queue');
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toMatchObject({
      from: 'API',
      to: 'Queue',
      label: 'event',
      async: true,
    });
  });

  it('multi-word label in -label->', () => {
    const result = parseSequenceDgmo('User -send request-> API');
    expect(result.messages[0].label).toBe('send request');
  });

  it('error on arrow chars inside label', () => {
    const result = parseSequenceDgmo('A -bad->val-> B');
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(result.diagnostics[0].message).toContain('not allowed');
  });

  it('self-call with labeled arrow', () => {
    const result = parseSequenceDgmo('API -validate-> API');
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].from).toBe('API');
    expect(result.messages[0].to).toBe('API');
  });

  it('auto-registers participants', () => {
    const result = parseSequenceDgmo('Frontend -fetch-> Backend');
    expect(result.participants.map((p) => p.id)).toEqual([
      'Frontend',
      'Backend',
    ]);
  });

  describe('whitespace is optional around labeled arrows', () => {
    it('no spaces: User-login->API', () => {
      const result = parseSequenceDgmo('User-login->API');
      expect(result.error).toBeNull();
      expect(result.messages[0]).toMatchObject({
        from: 'User',
        to: 'API',
        label: 'login',
      });
    });

    it('no leading space: User-login-> API', () => {
      const result = parseSequenceDgmo('User-login-> API');
      expect(result.error).toBeNull();
      expect(result.messages[0]).toMatchObject({
        from: 'User',
        to: 'API',
        label: 'login',
      });
    });

    it('async no spaces: API~event~>Queue', () => {
      const result = parseSequenceDgmo('API~event~>Queue');
      expect(result.error).toBeNull();
      expect(result.messages[0]).toMatchObject({
        from: 'API',
        to: 'Queue',
        label: 'event',
        async: true,
      });
    });
  });

  describe('dashes in labels', () => {
    it('hyphenated label: A -pre-process-> B', () => {
      const result = parseSequenceDgmo('A -pre-process-> B');
      expect(result.error).toBeNull();
      expect(result.messages[0]).toMatchObject({
        from: 'A',
        to: 'B',
        label: 'pre-process',
      });
    });

    it('hyphenated to name: A -call-> my-api', () => {
      const result = parseSequenceDgmo('A -call-> my-api');
      expect(result.error).toBeNull();
      expect(result.messages[0]).toMatchObject({
        from: 'A',
        to: 'my-api',
        label: 'call',
      });
    });
  });
});

// ============================================================
// Deprecated return arrows — produce errors
// ============================================================
describe('return arrows produce errors', () => {
  it('labeled return <-msg- gives error with migration hint', () => {
    const result = parseSequenceDgmo('Client <-token- Server');
    expect(result.error).toContain('is not an arrow in sequence');
    expect(result.error).toContain("'Server -token-> Client'");
  });

  it('bare return <- gives error', () => {
    const result = parseSequenceDgmo('A -msg-> B\nA <- B');
    expect(result.error).toContain('is not an arrow in sequence');
  });

  it('async labeled return <~msg~ gives error', () => {
    const result = parseSequenceDgmo('A <~result~ B');
    expect(result.error).toContain('is not an arrow in sequence');
  });

  it('bare async return <~ gives error', () => {
    const result = parseSequenceDgmo('A ~fire~> B\nA <~ B');
    expect(result.error).toContain('is not an arrow in sequence');
  });
});

// ============================================================
// Bare (unlabeled) arrows
// ============================================================
describe('bare arrows', () => {
  it('A -> B parses as unlabeled call', () => {
    const result = parseSequenceDgmo('A -> B');
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toMatchObject({
      from: 'A',
      to: 'B',
      label: '',
    });
  });

  it('A ~> B parses as unlabeled async call', () => {
    const result = parseSequenceDgmo('A ~> B');
    expect(result.error).toBeNull();
    expect(result.messages[0]).toMatchObject({
      from: 'A',
      to: 'B',
      label: '',
      async: true,
    });
  });

  it('A -> B with no spaces', () => {
    const result = parseSequenceDgmo('A->B');
    expect(result.messages[0]).toMatchObject({ from: 'A', to: 'B', label: '' });
  });

  it('A~>B with no spaces', () => {
    const result = parseSequenceDgmo('A~>B');
    expect(result.messages[0]).toMatchObject({
      from: 'A',
      to: 'B',
      label: '',
      async: true,
    });
  });

  it('hyphenated target with bare arrow: A -> my-svc', () => {
    const result = parseSequenceDgmo('A -> my-svc');
    expect(result.error).toBeNull();
    expect(result.messages[0]).toMatchObject({
      from: 'A',
      to: 'my-svc',
      label: '',
    });
  });
});

// ============================================================
// Render integration — calls and returns
// ============================================================
describe('render integration', () => {
  it('call + response produces correct steps', () => {
    const parsed = parseSequenceDgmo('A -request-> B\nB -response-> A');
    const steps = buildRenderSequence(parsed.messages);
    // B -response-> A detected as a return (matches pending A→B on stack)
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({
      type: 'call',
      from: 'A',
      to: 'B',
      label: 'request',
    });
    expect(steps[1]).toMatchObject({
      type: 'return',
      from: 'B',
      to: 'A',
      label: 'response',
    });
  });

  it('call without explicit return produces auto-return', () => {
    const parsed = parseSequenceDgmo('A -request-> B');
    const steps = buildRenderSequence(parsed.messages);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ type: 'call', from: 'A', to: 'B' });
    expect(steps[1]).toMatchObject({
      type: 'return',
      from: 'B',
      to: 'A',
      label: '',
    });
  });

  it('forward-only multi-step flow', () => {
    const parsed = parseSequenceDgmo(
      [
        'Client -login-> Server',
        '  Server -query-> DB',
        '  DB -rows-> Server',
        'Server -token-> Client',
      ].join('\n')
    );
    const steps = buildRenderSequence(parsed.messages);
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(steps[0]).toMatchObject({
      type: 'call',
      from: 'Client',
      to: 'Server',
    });
  });

  it('async messages produce no activations', () => {
    const parsed = parseSequenceDgmo('A ~fire~> B');
    const steps = buildRenderSequence(parsed.messages);
    const activations = computeActivations(steps);
    expect(activations).toHaveLength(0);
  });

  it('self-call produces immediate return', () => {
    const parsed = parseSequenceDgmo('A -validate-> A');
    const steps = buildRenderSequence(parsed.messages);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ type: 'call', from: 'A', to: 'A' });
    expect(steps[1]).toMatchObject({ type: 'return', from: 'A', to: 'A' });
  });
});

// ============================================================
// Story 47.1 — syntax cleanup (updated for v2)
// ============================================================
describe('Story 47.1 — syntax cleanup', () => {
  describe('async keyword prefix removed', () => {
    it('rejects "async A -msg-> B" with error pointing to ~>', () => {
      const result = parseSequenceDgmo('A -setup-> B\nasync B -fire-> C');
      expect(result.error).toMatch(/Line 2.*Use ~> for async messages/);
    });

    it('async prefix is case-insensitive', () => {
      const result = parseSequenceDgmo('ASYNC A -msg-> B');
      expect(result.error).toMatch(/Use ~> for async messages/);
    });

    it('~> async arrow still works', () => {
      const result = parseSequenceDgmo('A ~fire~> B');
      expect(result.error).toBeNull();
      expect(result.messages[0].async).toBe(true);
    });
  });

  describe('parallel blocks reject else', () => {
    it('rejects else inside parallel block', () => {
      const result = parseSequenceDgmo(
        'parallel Tasks\n  A -task1-> B\nelse\n  A -task2-> C'
      );
      expect(result.error).toMatch(
        /Line 3.*parallel blocks don't support else/
      );
    });

    it('else inside if block still works', () => {
      const result = parseSequenceDgmo(
        'if condition\n  A -yes-> B\nelse\n  A -no-> C'
      );
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(2);
    });
  });

  describe('# comment syntax removed', () => {
    it('rejects # as comment', () => {
      const result = parseSequenceDgmo('A -msg-> B\n# this is a comment');
      expect(result.error).toMatch(/Line 2.*Use \/\/ for comments/);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0].message).toMatch(/Use \/\/ for comments/);
      expect(result.diagnostics[0].severity).toBe('error');
      expect(result.diagnostics[0].line).toBe(2);
    });

    it('// comments still work', () => {
      const result = parseSequenceDgmo('// this is a comment\nA -msg-> B');
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(1);
    });

    it('[Group] headings work', () => {
      const result = parseSequenceDgmo(
        '[Backend]\n  API\n  DB\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].name).toBe('Backend');
    });
  });

  describe('color syntax produces deprecation warnings', () => {
    it('warns on hex color in group heading', () => {
      const result = parseSequenceDgmo(
        '[Backend(#ff6b6b)]\n  API\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(
        warnings.some((w) => w.message.includes('color syntax removed'))
      ).toBe(true);
      expect(result.groups[0].name).toBe('Backend');
    });

    // Sequence deprecation warnings are scoped to the recognized 11-name
    // palette only — `funcCall(arg)` and hex codes pass through.
    it('hex color in section divider does NOT warn (not a palette word)', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Phase 2(#abc123) ==');
      expect(result.error).toBeNull();
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(
        warnings.some((w) => w.message.includes('parens-color syntax removed'))
      ).toBe(false);
    });

    it('warns on named color in group (no longer stored)', () => {
      const result = parseSequenceDgmo(
        '[Backend(blue)]\n  API\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(warnings.some((w) => w.message.includes('(blue)'))).toBe(true);
      expect(result.groups[0].name).toBe('Backend');
    });

    it('warns on named color in section (no longer stored)', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Phase 2(teal) ==');
      expect(result.error).toBeNull();
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(warnings.some((w) => w.message.includes('(teal)'))).toBe(true);
      expect(result.sections[0].label).toBe('Phase 2');
    });
  });

  describe('empty group warning', () => {
    it('suggests section syntax for empty group', () => {
      const result = parseSequenceDgmo('[EmptyGroup]\nA -> B: hello');
      const warn = result.diagnostics.find(
        (d) => d.severity === 'warning' && d.message.includes('EmptyGroup')
      );
      expect(warn).toBeTruthy();
      expect(warn!.message).toContain('== EmptyGroup ==');
    });
  });
});

// ============================================================
// Story 47.2 — parser tolerance
// ============================================================
describe('Story 47.2 — Parser tolerance', () => {
  describe('multi-word group names', () => {
    it('two-word group name', () => {
      const result = parseSequenceDgmo('[Order Service]\n  API\n\nA -msg-> B');
      expect(result.error).toBeNull();
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].name).toBe('Order Service');
    });

    it('multi-word group with legacy parens-color emits warning', () => {
      const result = parseSequenceDgmo(
        '[Payment Gateway(blue)]\n  API\n\nA -msg-> B'
      );
      expect(result.error).toBeNull();
      expect(result.groups[0].name).toBe('Payment Gateway');
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(warnings.some((w) => w.message.includes('(blue)'))).toBe(true);
    });

    it('single-word group still works', () => {
      const result = parseSequenceDgmo('[Backend]\n  API\n\nA -msg-> B');
      expect(result.error).toBeNull();
      expect(result.groups[0].name).toBe('Backend');
    });

    it('trailing spaces in group name are trimmed', () => {
      const result = parseSequenceDgmo('[Backend]   \n  API\n\nA -msg-> B');
      expect(result.error).toBeNull();
      expect(result.groups[0].name).toBe('Backend');
    });
  });

  describe('optional trailing == on sections', () => {
    it('section without trailing ==', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Phase One');
      expect(result.error).toBeNull();
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].label).toBe('Phase One');
    });

    it('section with trailing == still works', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Phase One ==');
      expect(result.error).toBeNull();
      expect(result.sections[0].label).toBe('Phase One');
    });

    it('section without trailing == and with legacy parens-color emits warning', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Critical(red)');
      expect(result.error).toBeNull();
      expect(result.sections[0].label).toBe('Critical');
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(warnings.some((w) => w.message.includes('(red)'))).toBe(true);
    });

    it('section with trailing == and legacy parens-color emits warning', () => {
      const result = parseSequenceDgmo('A -msg-> B\n== Critical(red) ==');
      expect(result.error).toBeNull();
      expect(result.sections[0].label).toBe('Critical');
      const warnings = result.diagnostics.filter(
        (d) => d.severity === 'warning'
      );
      expect(warnings.some((w) => w.message.includes('(red)'))).toBe(true);
    });
  });

  describe('labeled arrow whitespace tolerance', () => {
    it('extra spaces around -label->', () => {
      const result = parseSequenceDgmo('A  -msg->  B');
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(1);
      expect(result.messages[0].from).toBe('A');
      expect(result.messages[0].to).toBe('B');
    });

    it('extra spaces around ~label~>', () => {
      const result = parseSequenceDgmo('A  ~fire~>  B');
      expect(result.error).toBeNull();
      expect(result.messages[0].async).toBe(true);
    });
  });
});

// ============================================================
// Story 47.3 — parser validation
// ============================================================
describe('Story 47.3 — parser validation', () => {
  describe('headers-before-content', () => {
    it('title on first line parses normally', () => {
      const result = parseSequenceDgmo('sequence Auth Flow\nA -login-> B');
      expect(result.error).toBeNull();
      expect(result.title).toBe('Auth Flow');
    });

    it('options before first message parse normally', () => {
      const result = parseSequenceDgmo(
        'sequence\nno-activations\nA -login-> B'
      );
      expect(result.error).toBeNull();
      expect(result.options.activations).toBe('off');
    });

    it('option after a section warns and still applies (#3425)', () => {
      const result = parseSequenceDgmo(
        'sequence\n== Auth\nno-activations\nA -login-> B'
      );
      expect(result.error).toBeNull();
      expect(result.options.activations).toBe('off');
      expect(result.diagnostics.map((d) => `${d.line}:${d.code}`)).toEqual([
        '3:W_DIRECTIVE_AFTER_CONTENT',
      ]);
    });

    it('option after a participant declaration warns and still applies (#3425)', () => {
      const result = parseSequenceDgmo(
        'sequence\nAPI is a database\nno-activations\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
      expect(result.options.activations).toBe('off');
      expect(result.diagnostics.map((d) => `${d.line}:${d.code}`)).toEqual([
        '3:W_DIRECTIVE_AFTER_CONTENT',
      ]);
    });

    it('option after a group warns and still applies (#3425)', () => {
      const result = parseSequenceDgmo(
        'sequence\n[Backend]\n  API\nno-activations\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
      expect(result.options.activations).toBe('off');
      expect(result.diagnostics.map((d) => `${d.line}:${d.code}`)).toEqual([
        '4:W_DIRECTIVE_AFTER_CONTENT',
      ]);
    });
  });

  describe('duplicate participant group membership', () => {
    it('participant in two groups produces error', () => {
      const result = parseSequenceDgmo(
        '[Backend]\n  API\n\n[Frontend]\n  API\nAPI -query-> DB'
      );
      expect(result.error).toMatch(
        /Line 5.*Participant 'API' is already in group 'Backend'/
      );
    });

    it('participant in two groups via "is a" syntax produces error', () => {
      const result = parseSequenceDgmo(
        '[Backend]\n  API is a database\n\n[Frontend]\n  API is an actor\nAPI -query-> DB'
      );
      expect(result.error).toMatch(
        /Line 5.*Participant 'API' is already in group 'Backend'/
      );
    });

    it('different participants in different groups is fine', () => {
      const result = parseSequenceDgmo(
        '[Backend]\n  API\n  DB\n\n[Frontend]\n  App\nAPI -query-> DB\nApp -request-> API'
      );
      expect(result.error).toBeNull();
      expect(result.groups).toHaveLength(2);
    });

    it('same participant listed twice in same group is fine', () => {
      const result = parseSequenceDgmo(
        '[Backend]\n  API\n  API\nAPI -query-> DB'
      );
      expect(result.error).toBeNull();
    });
  });

  describe('lone # line errors (from 47.1)', () => {
    it('# produces error with correct line number', () => {
      const result = parseSequenceDgmo('A -msg-> B\n#\nB -next-> C');
      expect(result.error).toMatch(/Line 2.*Use \/\/ for comments/);
    });

    it('# with text produces error', () => {
      const result = parseSequenceDgmo('# my comment\nA -msg-> B');
      expect(result.error).toMatch(/Line 1.*Use \/\/ for comments/);
    });

    it('[Group] heading does not error', () => {
      const result = parseSequenceDgmo('[Backend]\n  API\nAPI -query-> DB');
      expect(result.error).toBeNull();
    });
  });
});

// ============================================================
// Story 47.4 — else if support
// ============================================================
describe('Story 47.4 — else if support', () => {
  describe('single else if branch', () => {
    it('parses if / else if / else with correct children', () => {
      const content = [
        'if authenticated',
        '  A -proceed-> B',
        'else if guest',
        '  A -redirect-> C',
        'else',
        '  A -deny-> D',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.elements).toHaveLength(1);
      const block = result.elements[0] as SequenceBlock;
      expect(block.type).toBe('if');
      expect(block.label).toBe('authenticated');
      expect(block.children).toHaveLength(1);
      expect(block.elseIfBranches).toHaveLength(1);
      expect(block.elseIfBranches![0].label).toBe('guest');
      expect(block.elseIfBranches![0].children).toHaveLength(1);
      expect(block.elseChildren).toHaveLength(1);
    });

    it('parses if / else if without final else', () => {
      const content = [
        'if status 200',
        '  A -ok-> B',
        'else if status 404',
        '  A -not found-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.children).toHaveLength(1);
      expect(block.elseIfBranches).toHaveLength(1);
      expect(block.elseIfBranches![0].label).toBe('status 404');
      expect(block.elseChildren).toHaveLength(0);
    });
  });

  describe('multiple else if branches', () => {
    it('parses if / else if / else if / else', () => {
      const content = [
        'if premium',
        '  A -full access-> B',
        'else if trial',
        '  A -limited access-> C',
        'else if expired',
        '  A -renew prompt-> D',
        'else',
        '  A -register-> E',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.children).toHaveLength(1);
      expect(block.elseIfBranches).toHaveLength(2);
      expect(block.elseIfBranches![0].label).toBe('trial');
      expect(block.elseIfBranches![0].children).toHaveLength(1);
      expect(block.elseIfBranches![1].label).toBe('expired');
      expect(block.elseIfBranches![1].children).toHaveLength(1);
      expect(block.elseChildren).toHaveLength(1);
    });
  });

  describe('else if with multiple messages per branch', () => {
    it('each branch collects its own messages', () => {
      const content = [
        'if admin',
        '  A -check perms-> B',
        '  B -audit log-> C',
        'else if user',
        '  A -basic check-> D',
        '  D -log-> C',
        'else',
        '  A -block-> E',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.children).toHaveLength(2);
      expect(block.elseIfBranches![0].children).toHaveLength(2);
      expect(block.elseChildren).toHaveLength(1);
      expect(result.messages).toHaveLength(5);
    });
  });

  describe('else if is case-insensitive', () => {
    it('Else If works', () => {
      const content = [
        'if cond1',
        '  A -yes-> B',
        'Else If cond2',
        '  A -maybe-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.elseIfBranches).toHaveLength(1);
      expect(block.elseIfBranches![0].label).toBe('cond2');
    });
  });

  describe('nested blocks inside else if', () => {
    it('nested loop inside else if branch', () => {
      const content = [
        'if ready',
        '  A -go-> B',
        'else if retry',
        '  loop 3 times',
        '    A -attempt-> B',
        'else',
        '  A -fail-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.elseIfBranches).toHaveLength(1);
      const branchChildren = block.elseIfBranches![0].children;
      expect(branchChildren).toHaveLength(1);
      const nestedLoop = branchChildren[0] as SequenceBlock;
      expect(nestedLoop.type).toBe('loop');
      expect(nestedLoop.children).toHaveLength(1);
    });
  });

  describe('else if rejected in parallel blocks', () => {
    it('rejects else if inside parallel block', () => {
      const content = [
        'parallel Tasks',
        '  A -task1-> B',
        'else if fallback',
        '  A -task2-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toMatch(
        /Line 3.*parallel blocks don't support else if/
      );
    });
  });

  describe('else if without parent block', () => {
    it('else if at top level is an error, not a silent drop (#2956)', () => {
      const content = ['A -msg-> B', 'else if stray'].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.diagnostics.map((d) => d.code)).toEqual([
        'E_SEQ_ELSE_WITHOUT_IF',
      ]);
      expect(result.messages).toHaveLength(1);
    });
  });

  describe('render integration with else if', () => {
    it('produces correct render steps for all branches', () => {
      const content = [
        'if cond1',
        '  A -branch1-> B',
        'else if cond2',
        '  A -branch2-> C',
        'else',
        '  A -branch3-> D',
      ].join('\n');
      const parsed = parseSequenceDgmo(content);
      expect(parsed.error).toBeNull();
      const steps = buildRenderSequence(parsed.messages);
      // 3 calls + 3 returns
      expect(steps).toHaveLength(6);
      expect(steps.filter((s) => s.type === 'call')).toHaveLength(3);
    });
  });
});

// ============================================================
// elif / else <text> diagnostics
// ============================================================
describe('elif / else <text> diagnostics', () => {
  it('AC 1: `elif foo` emits diagnostic suggesting `else if foo`', () => {
    const content = ['if cond', '  A -yes-> B', 'elif foo', '  A -no-> C'].join(
      '\n'
    );
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics[0].message).toMatch(/'elif' is not a keyword/);
    expect(result.diagnostics[0].message).toMatch(/'else if foo'/);
  });

  it('AC 2: bare `elif` suggests `else if` with no trailing label', () => {
    const content = ['if cond', '  A -yes-> B', 'elif', '  A -no-> C'].join(
      '\n'
    );
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics[0].message).toMatch(/'else if'\?/);
  });

  it('AC 3: `ELIF Foo` (mixed case) emits the same diagnostic', () => {
    const content = ['if cond', '  A -yes-> B', 'ELIF Foo', '  A -no-> C'].join(
      '\n'
    );
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics[0].message).toMatch(/'elif' is not a keyword/);
  });

  it('AC 4: `elif   multi word label` trims whitespace in suggestion', () => {
    const content = [
      'if cond',
      '  A -yes-> B',
      'elif   multi word label',
      '  A -no-> C',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics[0].message).toContain(
      "'else if multi word label'"
    );
  });

  // #1131: 6 of 32 first-try sequence replies with an else line wrote
  // `else <label>` even with the reference in context, so it reads as `else if`.
  it('AC 5: `else bar baz` opens the same branch as `else if bar baz`', () => {
    const labelled = parseSequenceDgmo(
      ['if foo', '  A -yes-> B', 'else bar baz', '  A -no-> C'].join('\n')
    );
    const canonical = parseSequenceDgmo(
      ['if foo', '  A -yes-> B', 'else if bar baz', '  A -no-> C'].join('\n')
    );
    expect(labelled.diagnostics).toEqual([]);
    expect(labelled.error).toBeNull();
    expect(labelled.elements).toEqual(canonical.elements);
    const block = labelled.elements[0] as SequenceBlock;
    expect(block.elseIfBranches?.[0]?.label).toBe('bar baz');
    expect(block.elseIfBranches?.[0]?.children).toHaveLength(1);
  });

  it('AC 5b: `else <label>` then a bare `else` keeps both branches in order', () => {
    const result = parseSequenceDgmo(
      [
        'if a',
        '  A -one-> B',
        'ELSE  b',
        '  A -two-> C',
        'else',
        '  A -three-> D',
      ].join('\n')
    );
    expect(result.diagnostics).toEqual([]);
    const block = result.elements[0] as SequenceBlock;
    expect(block.elseIfBranches?.map((b) => b.label)).toEqual(['b']);
    expect(block.elseChildren).toHaveLength(1);
  });

  it('AC 5c: `else <label>` with no open `if` is still an error, not a lost line', () => {
    for (const lines of [
      ['A -one-> B', 'else orphan', '  A -two-> B'],
      ['if a', '  A -one-> B', '  else orphan', '  A -two-> B'],
    ]) {
      const { diagnostics } = parseSequenceDgmo(lines.join('\n'));
      expect(diagnostics.map((d) => d.message)).toEqual([
        "'else orphan' has no matching 'if' at this indent.",
      ]);
    }
    // Aligned with a loop, the error names the loop (#2956).
    const { diagnostics } = parseSequenceDgmo(
      ['loop forever', '  A -one-> B', 'else orphan', '  A -two-> B'].join('\n')
    );
    expect(diagnostics.map((d) => d.message)).toEqual([
      "loop blocks don't support else — put the choice in an 'if' block inside the loop",
    ]);
  });

  it('AC 5d: `else <label>` on a parallel block is refused like `else if`', () => {
    const { diagnostics } = parseSequenceDgmo(
      ['parallel fan', '  A -one-> B', 'else other', '  A -two-> C'].join('\n')
    );
    expect(diagnostics[0]?.message).toMatch(
      /parallel blocks don't support else/
    );
  });

  it('AC 5e: `else if` with no condition is an error', () => {
    const { diagnostics } = parseSequenceDgmo(
      ['if a', '  A -one-> B', 'else if', '  A -two-> C'].join('\n')
    );
    expect(diagnostics.map((d) => d.message)).toEqual([
      "'else if' needs a condition.",
    ]);
  });

  it('AC 5f: a message from a participant named else is still a message', () => {
    const result = parseSequenceDgmo(['else -hello-> B'].join('\n'));
    expect(result.diagnostics).toEqual([]);
    expect(result.elements[0]).toMatchObject({
      kind: 'message',
      label: 'hello',
    });
  });

  it('AC 6: valid `if / else if / else` still parses cleanly (regression)', () => {
    const content = [
      'if a',
      '  A -yes-> B',
      'else if b',
      '  A -maybe-> C',
      'else',
      '  A -no-> D',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
  });

  it('AC 7: valid `if / else` (bare else, no label) still populates elseChildren', () => {
    const content = ['if a', '  A -yes-> B', 'else', '  A -no-> C'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    const block = result.elements[0] as SequenceBlock;
    expect(block.elseChildren).toHaveLength(1);
  });
});

// ============================================================
// Story 47.5 — note syntax
// ============================================================
describe('Story 47.5 — note syntax', () => {
  describe('single-line note with default position', () => {
    it('parses note after a message', () => {
      const content = ['A -login-> B', 'note Rate limited'].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.elements).toHaveLength(2);
      const note = result.elements[1] as SequenceNote;
      expect(note.kind).toBe('note');
      expect(note.text).toBe('Rate limited');
      expect(note.position).toBe('right');
      expect(note.participantId).toBe('A');
    });

    it('default position uses last message sender', () => {
      const content = ['A -step1-> B', 'B -step2-> C', 'note about step2'].join(
        '\n'
      );
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[2] as SequenceNote;
      expect(note.participantId).toBe('B');
    });
  });

  describe('single-line note with explicit position', () => {
    it('parses note right of <participant>', () => {
      const content = ['A -login-> B', 'note right of B Validates JWT'].join(
        '\n'
      );
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.position).toBe('right');
      expect(note.participantId).toBe('B');
      expect(note.text).toBe('Validates JWT');
    });

    it('parses note left of <participant>', () => {
      const content = ['A -login-> B', 'note left of A Shows spinner'].join(
        '\n'
      );
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.position).toBe('left');
      expect(note.participantId).toBe('A');
    });

    it('position is case-insensitive', () => {
      const content = ['A -login-> B', 'Note Right Of B case test'].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.position).toBe('right');
      expect(note.participantId).toBe('B');
    });
  });

  describe('multi-line note', () => {
    it('collects indented body lines', () => {
      const content = [
        'A -login-> B',
        'note right of B',
        '  Validates the JWT token.',
        '  See auth docs for details.',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.text).toBe(
        'Validates the JWT token.\nSee auth docs for details.'
      );
    });

    it('stops collecting on blank line', () => {
      const content = [
        'A -login-> B',
        'note',
        '  Line 1',
        '',
        'B -next-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.text).toBe('Line 1');
      expect(result.messages).toHaveLength(2);
    });

    it('stops collecting on dedent', () => {
      const content = [
        'A -login-> B',
        'note right of A',
        '  Note body',
        'B -next-> C',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.text).toBe('Note body');
      expect(result.messages).toHaveLength(2);
    });

    it('parses multi-line note with bare note keyword', () => {
      const content = [
        'sequence',
        'A -login-> B',
        'note',
        '  - [this](http://example.com)',
        '  - _that_ is a bullet list',
        '  - and the **other**',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.kind).toBe('note');
      expect(note.text).toBe(
        '- [this](http://example.com)\n- _that_ is a bullet list\n- and the **other**'
      );
      expect(note.participantId).toBe('A');
    });

    it('parses multi-line note with "note right of X" form', () => {
      const content = [
        'A -login-> B',
        'note right of B',
        '  First line',
        '  Second line',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const note = result.elements[1] as SequenceNote;
      expect(note.text).toBe('First line\nSecond line');
      expect(note.position).toBe('right');
      expect(note.participantId).toBe('B');
    });

    it('skips empty multi-line note gracefully', () => {
      const content = ['A -login-> B', 'note right of B', 'B -next-> C'].join(
        '\n'
      );
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(2);
    });
  });

  describe('note inside blocks', () => {
    it('note inside if block is in block children', () => {
      const content = [
        'if authenticated',
        '  A -proceed-> B',
        '  note Success path',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      expect(block.children).toHaveLength(2);
      const note = block.children[1] as SequenceNote;
      expect(note.kind).toBe('note');
      expect(note.text).toBe('Success path');
    });

    it('note inside loop block', () => {
      const content = [
        'loop 3 times',
        '  A -attempt-> B',
        '  note left of B Retry logic',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      const block = result.elements[0] as SequenceBlock;
      const note = block.children[1] as SequenceNote;
      expect(note.position).toBe('left');
      expect(note.participantId).toBe('B');
    });
  });

  describe('tolerance — incomplete notes never blank the diagram', () => {
    // #2976: a note is never dropped without a word — these two were skipped.
    it('note with no preceding message goes on the first participant', () => {
      const orphanContent = [
        'sequence',
        'note orphan note',
        'A -hello-> B',
      ].join('\n');
      const result = parseSequenceDgmo(orphanContent);
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(1);
      expect(result.elements).toHaveLength(2);
      const note = result.elements[0] as SequenceNote;
      expect(note.kind).toBe('note');
      expect(note.participantId).toBe('A');
      expect(note.text).toBe('orphan note');
    });

    it('note referencing unknown participant gives it a column and warns', () => {
      const content = ['A -login-> B', 'note right of Z unknown'].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(1);
      expect(result.elements).toHaveLength(2);
      const note = result.elements[1] as SequenceNote;
      expect(note.participantId).toBe('Z');
      expect(note.text).toBe('unknown');
      expect(result.participants.map((p) => p.id)).toEqual(['A', 'B', 'Z']);
      expect(
        result.diagnostics.some(
          (d) => d.severity === 'warning' && d.message.includes("'Z'")
        )
      ).toBe(true);
    });

    // A bare `note` with an indented body before any message is a real
    // note on the first participant (#3506).
    it('default note with no preceding message in multi-line form attaches to the first participant', () => {
      const content = ['sequence', 'note', '  body text', 'A -hello-> B'].join(
        '\n'
      );
      const result = parseSequenceDgmo(content);
      expect(result.diagnostics).not.toContainEqual(
        expect.objectContaining({ code: 'E_UNRECOGNIZED_LINE' })
      );
      expect(result.participants.map((p) => p.id)).not.toContain('note');
      expect(result.elements.filter((e) => e.kind === 'note')).toHaveLength(1);
      expect(result.messages).toHaveLength(1);
    });

    it('bare "note" keyword mid-diagram is skipped', () => {
      const content = [
        'sequence',
        'Captain -Battle stations!-> Quartermaster',
        'Quartermaster -Load cannons-> GunCrew',
        'note',
        'Quartermaster -Close to broadside range-> Helmsman',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(3);
    });
  });

  describe('note does not interfere with message parsing', () => {
    it('messages after notes parse correctly', () => {
      const content = [
        'A -step1-> B',
        'note annotation',
        'B -step2-> C',
        'note right of C another',
        'C -step3-> A',
      ].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.error).toBeNull();
      expect(result.messages).toHaveLength(3);
      const notes = result.elements.filter(isSequenceNote);
      expect(notes).toHaveLength(2);
    });

    it('note does not appear in messages array', () => {
      const content = ['A -msg-> B', 'note text'].join('\n');
      const result = parseSequenceDgmo(content);
      expect(result.messages).toHaveLength(1);
      expect(result.elements).toHaveLength(2);
    });
  });

  describe('render integration with notes', () => {
    it('notes do not affect render step count', () => {
      const content = ['A -step1-> B', 'note annotation', 'B -step2-> C'].join(
        '\n'
      );
      const parsed = parseSequenceDgmo(content);
      const steps = buildRenderSequence(parsed.messages);
      // 2 calls + 2 returns = 4 steps
      expect(steps).toHaveLength(4);
    });
  });
});

// ============================================================
// Sequence inference with new arrow forms
// ============================================================
describe('looksLikeSequence with new arrows', () => {
  it('detects -label->', () => {
    expect(parseSequenceDgmo('User -login-> API').messages).toHaveLength(1);
  });

  it('<-label- produces error, not message', () => {
    const parsed = parseSequenceDgmo('A <-result- B');
    expect(parsed.messages).toHaveLength(0);
    expect(parsed.diagnostics.length).toBeGreaterThan(0);
  });

  it('detects bare ->', () => {
    expect(parseSequenceDgmo('A -> B').messages).toHaveLength(1);
  });

  it('bare <- produces error, not message', () => {
    const parsed = parseSequenceDgmo('A -call-> B\nA <- B');
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.diagnostics.length).toBeGreaterThan(0);
  });
});

// ============================================================
// Tag group declarations
// ============================================================
describe('tag group declarations', () => {
  it('parses a single tag group with entries', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      '  Auth green',
      '',
      'A -req-> B',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    expect(result.tagGroups).toHaveLength(1);
    expect(result.tagGroups[0].name).toBe('Concern');
    expect(result.tagGroups[0].alias).toBe('c');
    expect(result.tagGroups[0].entries).toHaveLength(2);
    expect(result.tagGroups[0].entries[0].value).toBe('Caching');
    expect(result.tagGroups[0].entries[1].value).toBe('Auth');
  });

  it('parses multiple tag groups', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      '  Auth green',
      'tag Team as t',
      '  Platform purple',
      '  Product orange',
      '',
      'A -req-> B',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    expect(result.tagGroups).toHaveLength(2);
    expect(result.tagGroups[0].name).toBe('Concern');
    expect(result.tagGroups[1].name).toBe('Team');
  });

  it('first tag entry is the default', () => {
    const content = [
      'tag Role',
      '  Gateway blue',
      '  Service green',
      '',
      'A -req-> B',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.tagGroups[0].defaultValue).toBe('Gateway');
  });

  it('registers aliases in aliasMap', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      '',
      'A -req-> B c: Caching',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    // The alias "c" should resolve to "concern" in the metadata
    expect(result.messages[0].metadata).toEqual({ concern: 'Caching' });
  });

  it('errors when tag group appears after content', () => {
    const content = ['A -req-> B', 'tag Concern', '  Caching blue'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(
      result.diagnostics.some((d) => d.code === 'E_TAG_DECLARED_AFTER_CONTENT')
    ).toBe(true);
  });

  it('auto-assigns a palette color to a bare tag value (no error, not dropped)', () => {
    const content = ['tag Concern', '  Caching', '', 'A -req-> B'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.tagGroups[0]!.entries).toHaveLength(1);
    const entry = result.tagGroups[0]!.entries[0]!;
    expect(entry.value).toBe('Caching');
    expect(entry.color).toMatch(/^#/);
    expect(entry.color).not.toBe('');
    expect(
      result.diagnostics.some((d) =>
        d.message.includes("Expected 'Value color'")
      )
    ).toBe(false);
  });

  it('does not treat ## as tag group in sequence diagrams', () => {
    const content = ['## Backend', '  API', '', 'A -req-> B'].join('\n');
    const result = parseSequenceDgmo(content);
    // ## in sequence is a legacy group syntax error, not a tag group
    expect(result.tagGroups).toHaveLength(0);
  });
});

// ============================================================
// Pipe metadata on participants
// ============================================================
describe('pipe metadata on participants', () => {
  it('parses metadata on "is a" declaration', () => {
    const content = [
      'API is an actor role: Gateway, team: Platform',
      'DB is a database',
      'API -query-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    const api = result.participants.find((p) => p.id === 'API');
    expect(api?.metadata).toEqual({ role: 'Gateway', team: 'Platform' });
    const db = result.participants.find((p) => p.id === 'DB');
    expect(db?.metadata).toBeUndefined();
  });

  it('parses metadata on legacy parens-colored participant (color stripped with error)', () => {
    const content = ['API(blue) role: Gateway', 'API -req-> DB'].join('\n');
    const result = parseSequenceDgmo(content);
    const api = result.participants.find((p) => p.id === 'API');
    expect(api?.metadata).toEqual({ role: 'Gateway' });
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    expect(errors.some((e) => e.message.includes('(blue)'))).toBe(true);
  });

  it('parses metadata on bare participant in group', () => {
    const content = [
      '[Backend]',
      '  API role: Gateway',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const api = result.participants.find((p) => p.id === 'API');
    expect(api?.metadata).toEqual({ role: 'Gateway' });
    expect(result.groups[0].participantIds).toContain('API');
  });

  it('parses metadata on bare top-level participant', () => {
    const content = [
      'tag Location as l',
      '  Park red',
      '  Cloud blue',
      '',
      'Tapin2 l:Park',
      '',
      'User -push-> Tapin2',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const tapin = result.participants.find((p) => p.id === 'Tapin2');
    expect(tapin?.metadata).toEqual({ location: 'Park' });
  });

  it('parses metadata on bare top-level participant after groups', () => {
    const content = [
      'tag Location as l',
      '  Park red',
      '  Cloud blue',
      '',
      '[Backend]',
      '  API',
      '',
      'Tapin2 l:Park',
      '',
      'User -push-> Tapin2',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const tapin = result.participants.find((p) => p.id === 'Tapin2');
    expect(tapin?.metadata).toEqual({ location: 'Park' });
    // Should not be added to the Backend group
    expect(result.groups[0].participantIds).not.toContain('Tapin2');
  });

  // #1823: a multi-word name was rejected as "Unexpected line", so its tag
  // never attached, though messages create multi-word participants freely.
  it('parses metadata on a multi-word bare participant', () => {
    const content = [
      'tag Who as w',
      '  Cloud blue',
      '  Invited green',
      '',
      'Diagrammo Cloud w: Cloud',
      '[People]',
      '  Your teammate w: Invited',
      '',
      'Diagrammo Cloud -Email-> Your teammate',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics).toEqual([]);
    const cloud = result.participants.find((p) => p.id === 'Diagrammo Cloud');
    expect(cloud?.metadata).toEqual({ who: 'Cloud' });
    const mate = result.participants.find((p) => p.id === 'Your teammate');
    expect(mate?.metadata).toEqual({ who: 'Invited' });
    expect(result.groups[0].participantIds).toContain('Your teammate');
    expect(result.participants).toHaveLength(2);
  });

  // #2665: a spaced name on its own line declares when it is quoted, or when
  // a message or note uses it; otherwise it stays a stray line.
  it('declares a quoted multi-word name on its own line', () => {
    const content = [
      '"Cloud Armor"',
      '[Edge]',
      '  "reCAPTCHA v3"',
      '',
      'MPV -call-> Cloud Armor',
      'Cloud Armor -assess-> reCAPTCHA v3',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics).toEqual([]);
    expect(result.participants.map((p) => p.id).sort()).toEqual([
      'Cloud Armor',
      'MPV',
      'reCAPTCHA v3',
    ]);
    expect(result.groups[0].participantIds).toEqual(['reCAPTCHA v3']);
  });

  it('declares a bare multi-word name a message uses, groups included', () => {
    const content = [
      'Cloud Armor',
      '[Google]',
      '  reCAPTCHA v3',
      '',
      'MPV -call-> Cloud Armor',
      'Cloud Armor ~assess~> reCAPTCHA v3',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics).toEqual([]);
    expect(result.groups[0].participantIds).toEqual(['reCAPTCHA v3']);
    expect(result.participants).toHaveLength(3);
  });

  it('declares a bare multi-word name a note uses', () => {
    const content = [
      'Cloud Armor',
      '',
      'A -call-> B',
      'note left of Cloud Armor checks the token',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.participants.map((p) => p.id)).toContain('Cloud Armor');
    expect(
      result.diagnostics.some((d) => d.message.startsWith('Unexpected line'))
    ).toBe(false);
  });

  it('parses the reported diagram with no unexpected lines (#2665)', () => {
    const content = [
      'sequence reCAPTCHA v3',
      'tag Owner as o',
      '  MLB',
      '  Google',
      '',
      'MPV',
      '"reCAPTCHA v3"',
      '"Cloud Armor"',
      'API',
      '',
      'User -Clicks Add to Cart-> MPV',
      'MPV -Execute challenge-> reCAPTCHA v3',
      'reCAPTCHA v3 -Return token-> MPV',
      'MPV -API call-> Cloud Armor',
      'Cloud Armor -Assess Token-> reCAPTCHA v3',
      'reCAPTCHA v3 ~Token Score~> Cloud Armor',
      'Cloud Armor ~Forward~> API',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.diagnostics).toEqual([]);
    expect(result.participants).toHaveLength(5);
  });

  it('suggests a form that works in the unexpected-line warning', () => {
    const result = parseSequenceDgmo(['A -x-> B', 'what is this'].join('\n'));
    const w = result.diagnostics.find((d) => d.code === 'E_UNRECOGNIZED_LINE');
    expect(w?.message).toContain('"Two Words"');
  });

  it('still rejects a multi-word line nothing uses', () => {
    const content = ['Diagrammo Cloud', '', 'User -call-> API'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.participants.map((p) => p.id)).not.toContain(
      'Diagrammo Cloud'
    );
  });

  it('parses bare top-level participant without metadata', () => {
    const content = ['MyService', '', 'User -call-> MyService'].join('\n');
    const result = parseSequenceDgmo(content);
    const svc = result.participants.find((p) => p.id === 'MyService');
    expect(svc).toBeDefined();
    expect(svc?.metadata).toBeUndefined();
  });

  it('parses colon-keyed position alongside other metadata', () => {
    const content = ['DB position: -1, role: Storage', 'API -req-> DB'].join(
      '\n'
    );
    const result = parseSequenceDgmo(content);
    const db = result.participants.find((p) => p.id === 'DB');
    expect(db?.position).toBe(-1);
    // `position` is a layout directive, not display metadata — it must not
    // leak into the metadata record.
    expect(db?.metadata).toEqual({ role: 'Storage' });
  });

  it('accepts colon-keyed position on an `is a` declaration', () => {
    const result = parseSequenceDgmo('DB is a database position: -1');
    const db = result.participants.find((p) => p.id === 'DB');
    expect(db?.position).toBe(-1);
    expect(db?.metadata).toBeUndefined();
  });

  it('resolves in participant metadata', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      '',
      'API is an actor c: Caching',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const api = result.participants.find((p) => p.id === 'API');
    expect(api?.metadata).toEqual({ concern: 'Caching' });
  });
});

// ============================================================
// Pipe metadata on messages
// ============================================================
describe('pipe metadata on messages', () => {
  const TAG_PREFIX = [
    'tag Concern as c',
    '  Caching blue',
    '  Async green',
    '',
  ];

  it('parses metadata on labeled arrow', () => {
    const content = [...TAG_PREFIX, 'A -request-> B c: Caching'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    expect(result.messages[0].metadata).toEqual({ concern: 'Caching' });
    expect(result.messages[0].label).toBe('request');
    expect(result.messages[0].from).toBe('A');
    expect(result.messages[0].to).toBe('B');
  });

  it('parses metadata on async arrow', () => {
    const content = [...TAG_PREFIX, 'A ~fire~> B c: Async'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].async).toBe(true);
    expect(result.messages[0].metadata).toEqual({ concern: 'Async' });
  });

  it('parses metadata on bare arrow', () => {
    const content = [...TAG_PREFIX, 'A -> B c: Caching'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].metadata).toEqual({ concern: 'Caching' });
    expect(result.messages[0].label).toBe('');
  });

  it('parses metadata on bare async arrow', () => {
    const content = [...TAG_PREFIX, 'A ~> B c: Async'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].async).toBe(true);
    expect(result.messages[0].metadata).toEqual({ concern: 'Async' });
  });

  it('parses multiple metadata keys', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      'tag Team as t',
      '  Platform purple',
      '',
      'A -req-> B c: Caching, t: Platform',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].metadata).toEqual({
      concern: 'Caching',
      team: 'Platform',
    });
  });

  it('resolves in message metadata', () => {
    const content = [
      'tag Concern as c',
      '  Caching blue',
      '',
      'A -req-> B c: Caching',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].metadata).toEqual({ concern: 'Caching' });
  });

  it('no metadata when no pipe present', () => {
    const content = 'A -req-> B';
    const result = parseSequenceDgmo(content);
    expect(result.messages[0].metadata).toBeUndefined();
  });
});

// ============================================================
// Pipe metadata on group headers
// ============================================================
describe('pipe metadata on group headers', () => {
  it('parses metadata outside brackets on group heading', () => {
    const content = [
      'tag Team as t',
      '  Engineering blue',
      '',
      '[Backend] t: Engineering',
      '  API',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.groups[0].name).toBe('Backend');
    expect(result.groups[0].metadata).toEqual({ team: 'Engineering' });
  });

  it('parses multiple metadata keys outside brackets', () => {
    const content = [
      'tag Team as t',
      '  Product blue',
      '',
      '[Backend] t: Product, color: blue',
      '  API',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.groups[0].name).toBe('Backend');
    expect(result.groups[0].metadata).toEqual({
      team: 'Product',
      color: 'blue',
    });
  });

  it('pipe inside brackets emits error with migration hint', () => {
    const content = [
      '[Backend | t: Engineering]',
      '  API',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toMatch(
      /Metadata goes after the bracket with no pipe/
    );
    expect(result.error).toMatch(/\[Backend\] t: Engineering/);
  });

  it('pipe inside brackets with legacy parens-color emits error', () => {
    const content = [
      '[Backend(blue) | t: Product]',
      '  API',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toMatch(
      /Metadata goes after the bracket with no pipe/
    );
    expect(result.error).toMatch(/\[Backend\] t: Product/);
  });

  it('group without pipe has no metadata', () => {
    const content = ['[Backend]', '  API', '', 'API -req-> DB'].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.groups[0].metadata).toBeUndefined();
  });

  it('[Backend(blue)] still emits legacy color deprecation warning', () => {
    const content = ['[Backend(blue)]', '  API', '', 'API -req-> DB'].join(
      '\n'
    );
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    expect(result.groups[0].name).toBe('Backend');
    const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
    expect(warnings.some((w) => w.message.includes('(blue)'))).toBe(true);
  });

  it('[Backend] t: Product, color: blue parses both metadata keys', () => {
    const content = [
      'tag Team as t',
      '  Product blue',
      '',
      '[Backend] t: Product, color: blue',
      '  API',
      '',
      'API -req-> DB',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    expect(result.error).toBeNull();
    expect(result.groups[0].name).toBe('Backend');
    expect(result.groups[0].metadata).toEqual({
      team: 'Product',
      color: 'blue',
    });
  });
});

// ============================================================
// Collapse keyword on group headers
// ============================================================
describe('collapse keyword on group headers', () => {
  it('[Backend] collapsed sets collapsed', () => {
    const result = parseSequenceDgmo(
      '[Backend] collapsed\n  API\n  DB\nAPI -query-> DB'
    );
    expect(result.error).toBeNull();
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].name).toBe('Backend');
    expect(result.groups[0].collapsed).toBe(true);
  });

  it('[Backend] collapsed with same-line metadata', () => {
    const result = parseSequenceDgmo(
      'tag Team as t\n  Eng blue\n\n[Backend] t: Eng, collapsed\n  API\n  DB\nAPI -query-> DB'
    );
    expect(result.error).toBeNull();
    expect(result.groups[0].collapsed).toBe(true);
    expect(result.groups[0].metadata).toEqual({ team: 'Eng' });
  });

  it('[Backend] without collapse has no collapsed field', () => {
    const result = parseSequenceDgmo('[Backend]\n  API\n  DB\nAPI -query-> DB');
    expect(result.error).toBeNull();
    expect(result.groups[0].collapsed).toBeUndefined();
  });

  it('[Backend] t: Eng without collapse has no collapsed field', () => {
    const result = parseSequenceDgmo(
      'tag Team as t\n  Eng blue\n\n[Backend] t: Eng\n  API\n  DB\nAPI -query-> DB'
    );
    expect(result.error).toBeNull();
    expect(result.groups[0].collapsed).toBeUndefined();
    expect(result.groups[0].metadata).toEqual({ team: 'Eng' });
  });

  it('[Backend] collapsed with indented participants', () => {
    const result = parseSequenceDgmo(
      '[Backend] collapsed\n  API\n  DB\nUser -request-> API'
    );
    expect(result.error).toBeNull();
    expect(result.groups[0].collapsed).toBe(true);
    expect(result.groups[0].participantIds).toContain('API');
    expect(result.groups[0].participantIds).toContain('DB');
  });
});

// ============================================================
// Tag validation
// ============================================================
describe('tag validation on sequence diagrams', () => {
  it('warns on unknown tag value in message', () => {
    const content = [
      'tag Concern',
      '  Caching blue',
      '  Auth green',
      '',
      'A -req-> B concern: Typo',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
    expect(
      warnings.some((w) => w.message.includes("Unknown value 'Typo'"))
    ).toBe(true);
  });

  it('no warning for valid tag value', () => {
    const content = [
      'tag Concern',
      '  Caching blue',
      '',
      'A -req-> B concern: Caching',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
    expect(warnings).toHaveLength(0);
  });

  it('warns on unknown value with did-you-mean', () => {
    const content = [
      'tag Concern',
      '  Caching blue',
      '',
      'A -req-> B concern: Cachng',
    ].join('\n');
    const result = parseSequenceDgmo(content);
    const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
    expect(warnings.length).toBeGreaterThan(0);
    // Should contain either a did-you-mean or list of defined values
    expect(warnings[0].message).toMatch(/Caching/);
  });
});

// ============================================================
describe('multi-word participant names', () => {
  it('declares a participant with spaces using is-a syntax', () => {
    const result = parseSequenceDgmo(
      'Auth Server is a database\nAuth Server -ping-> App'
    );
    expect(result.error).toBeNull();
    expect(result.participants.some((p) => p.id === 'Auth Server')).toBe(true);
  });

  it('accepts "is a" and "is an" identically (grammar forgiveness)', () => {
    const r1 = parseSequenceDgmo('User is a actor\nUser -msg-> App');
    const r2 = parseSequenceDgmo('User is an actor\nUser -msg-> App');
    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
    expect(r1.participants[0].type).toBe('actor');
    expect(r2.participants[0].type).toBe('actor');
  });

  it('parses labeled arrow with multi-word source', () => {
    const result = parseSequenceDgmo('Auth Server -Token valid-> App');
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].from).toBe('Auth Server');
    expect(result.messages[0].to).toBe('App');
    expect(result.messages[0].label).toBe('Token valid');
  });

  it('parses labeled arrow with multi-word target', () => {
    const result = parseSequenceDgmo(
      'App -Redirect to /authorize-> Auth Server'
    );
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].from).toBe('App');
    expect(result.messages[0].to).toBe('Auth Server');
    expect(result.messages[0].label).toBe('Redirect to /authorize');
  });

  it('parses labeled arrow with multi-word source and target', () => {
    const result = parseSequenceDgmo(
      'Auth Server -Token valid + claims-> Resource Server'
    );
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].from).toBe('Auth Server');
    expect(result.messages[0].to).toBe('Resource Server');
    expect(result.messages[0].label).toBe('Token valid + claims');
  });

  it('parses bare arrow with multi-word source and target', () => {
    const result = parseSequenceDgmo('Auth Server -> Resource Server');
    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].from).toBe('Auth Server');
    expect(result.messages[0].to).toBe('Resource Server');
  });

  it('parses message with special chars: slashes, parens, quotes', () => {
    const result = parseSequenceDgmo(
      'App -POST /token (code, client_secret)-> Auth Server'
    );
    expect(result.error).toBeNull();
    expect(result.messages[0].label).toBe('POST /token (code, client_secret)');
  });

  it('parses note right of with multi-word participant', () => {
    const result = parseSequenceDgmo(
      'Auth Server -ping-> App\nnote right of Auth Server some note text'
    );
    expect(result.error).toBeNull();
    const notes = result.elements.filter(
      (e) => 'kind' in e && e.kind === 'note'
    );
    expect(notes).toHaveLength(1);
    expect((notes[0] as SequenceNote).participantId).toBe('Auth Server');
    expect((notes[0] as SequenceNote).text).toBe('some note text');
  });

  it('renders full OAuth-style diagram without errors', () => {
    const diagram = [
      'sequence OAuth 2.0 — Authorization Code Flow',
      '',
      'User is an actor',
      'App',
      'Auth Server',
      'Resource Server',
      '',
      '== 1. Initiate Login ==',
      '',
      'User -Click "Login with Google"-> App',
      'App -Redirect to /authorize-> Auth Server',
      '',
      '== 2. User Authenticates ==',
      '',
      'Auth Server -Show login + consent screen-> User',
      'User -Enter credentials + grant consent-> Auth Server',
      '',
      '== 4. Exchange Code for Tokens ==',
      '',
      'App -POST /token (code, client_secret)-> Auth Server',
      'Auth Server -access_token + refresh_token-> App',
      '',
      '== 5. Access Protected Resource ==',
      '',
      'App -GET /api/user (Bearer access_token)-> Resource Server',
      'Resource Server -Validate token-> Auth Server',
      'Auth Server -Token valid + claims-> Resource Server',
      'Resource Server -User data-> App',
    ].join('\n');
    const result = parseSequenceDgmo(diagram);
    expect(result.error).toBeNull();
    expect(result.participants).toHaveLength(4);
    expect(result.messages.length).toBeGreaterThan(5);
  });

  it('interleaves typed and bare participant declarations in the preamble', () => {
    // A typed declaration (`is an actor`) no longer closes the window for bare
    // declarations — only the first message/section/block does (§2.2b).
    const diagram = [
      'sequence OAuth 2.0',
      '',
      'User is an actor',
      'Browser',
      'Client',
      'AuthServer',
      'ResourceServer',
      '',
      'User -clicks login-> Browser',
      'Browser -redirect-> AuthServer',
      'Client -exchange-> AuthServer',
      'Client -request-> ResourceServer',
    ].join('\n');
    const result = parseSequenceDgmo(diagram);
    expect(result.error).toBeNull();
    const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
    expect(warnings).toHaveLength(0);
    expect(result.participants.map((p) => p.id)).toEqual([
      'User',
      'Browser',
      'Client',
      'AuthServer',
      'ResourceServer',
    ]);
  });

  it('still flags a bare stray word once the message body has started', () => {
    const result = parseSequenceDgmo(
      ['sequence', 'A -hi-> B', 'Stray'].join('\n')
    );
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'E_UNRECOGNIZED_LINE', line: 3 })
    );
  });
});

describe('participant type fallthrough', () => {
  it.each([
    ['service'],
    ['frontend'],
    ['networking'],
    ['gateway'],
    ['external'],
  ])(
    '"is a %s" (formerly a removed keyword) now falls through to default',
    (typeWord) => {
      const result = parseSequenceDgmo(
        `sequence\nAuth is a ${typeWord}\nAuth -hi-> User`
      );
      expect(
        result.diagnostics.filter((d) => d.severity === 'error')
      ).toHaveLength(0);
      const auth = result.participants.find((p) => p.id === 'Auth');
      expect(auth).toBeDefined();
      expect(auth?.type).toBe('default');
    }
  );

  it('unknown type still silently falls through to default (AC5)', () => {
    const result = parseSequenceDgmo(`sequence
Foo is a banana
Foo -hi-> Bar`);
    expect(
      result.diagnostics.filter((d) => d.code === 'E_PARTICIPANT_TYPE_REMOVED')
    ).toHaveLength(0);
    const foo = result.participants.find((p) => p.id === 'Foo');
    expect(foo?.type).toBe('default');
  });

  it('participant *named* with a removed-type keyword is valid (Decision #9 / AC6)', () => {
    const result = parseSequenceDgmo(`sequence
service -hi-> User`);
    expect(
      result.diagnostics.filter((d) => d.code === 'E_PARTICIPANT_TYPE_REMOVED')
    ).toHaveLength(0);
    expect(result.participants.some((p) => p.id === 'service')).toBe(true);
  });
});

describe('aka keyword removed', () => {
  it('no longer emits E_AKA_REMOVED — `aka` is now part of the name', () => {
    const result = parseSequenceDgmo(`sequence
Alice is an actor aka Authenticator
Alice -hi-> Bob`);
    expect(
      result.diagnostics.filter((d) => d.code === 'E_AKA_REMOVED')
    ).toHaveLength(0);
  });

  it('treats aka inside a quoted name as literal (not a keyword)', () => {
    const result = parseSequenceDgmo(`sequence
"aka something" -hi-> Bob`);
    expect(
      result.diagnostics.filter((d) => d.code === 'E_AKA_REMOVED')
    ).toHaveLength(0);
  });
});

describe('sequence parser — universal alias syntax (TD-18)', () => {
  it('extracts alias from `Name is a TYPE as <alias>` declaration', () => {
    const result = parseSequenceDgmo(`sequence
Alice is an actor as a
Bob is a database as b
a -hello-> b
b -ack-> a`);
    expect(
      result.diagnostics.filter((d) => d.severity === 'error')
    ).toHaveLength(0);
    expect(result.participants).toHaveLength(2);
    expect(result.participants[0].id).toBe('Alice');
    expect(result.participants[1].id).toBe('Bob');
    expect(result.messages).toHaveLength(2);
    expect(result.messages[0].from).toBe('Alice');
    expect(result.messages[0].to).toBe('Bob');
    expect(result.messages[1].from).toBe('Bob');
    expect(result.messages[1].to).toBe('Alice');
  });

  it('alias resolves via case-sensitive exact match', () => {
    const result = parseSequenceDgmo(`sequence
Alice is an actor as a
a -hello-> Bob`);
    expect(result.messages[0].from).toBe('Alice');
    expect(result.messages[0].to).toBe('Bob');
  });

  it('keeps `as <alias> position: N` working together', () => {
    // `as <alias>` precedes the colon-keyed metadata (which runs to EOL).
    const result = parseSequenceDgmo(`sequence
Alice is an actor as a position: 1
a -hi-> Bob`);
    expect(result.participants[0].position).toBe(1);
    expect(result.messages[0].from).toBe('Alice');
  });

  it('aliases do not leak across separate parse calls (C8)', () => {
    const a = parseSequenceDgmo(`sequence
Alice is an actor as x
x -hi-> Bob`);
    expect(a.messages[0].from).toBe('Alice');
    const b = parseSequenceDgmo(`sequence
x -hi-> y`);
    // 'x' was never declared in `b` — should be treated as a literal name.
    expect(b.messages[0].from).toBe('x');
    expect(b.messages[0].to).toBe('y');
  });

  it('mixed-case aliases resolve (spec §2A.2: aliases are never UNH-normalized)', () => {
    const result = parseSequenceDgmo(`sequence
Lookout is an actor as lK
Captain is an actor as cP
lK -spotted-> cP`);
    expect(
      result.diagnostics.filter((d) => d.severity === 'error')
    ).toHaveLength(0);
    expect(result.participants).toHaveLength(2);
    expect(result.participants.map((p) => p.id)).toEqual([
      'Lookout',
      'Captain',
    ]);
    expect(result.messages[0].from).toBe('Lookout');
    expect(result.messages[0].to).toBe('Captain');
  });

  it('a capitalised word after `as` stays in the participant name (#3434)', () => {
    const r = parseSequenceDgmo(`sequence
Infrastructure as Code is a service
User -plan-> Infrastructure as Code`);
    expect(r.participants.map((p) => p.id)).toContain('Infrastructure as Code');
  });

  it('case-sensitive: lowercase lookup misses a mixed-case alias', () => {
    const result = parseSequenceDgmo(`sequence
Alice is an actor as aL
al -hi-> Bob`);
    // `al` was never declared — should be a literal participant, not Alice
    expect(result.messages[0].from).toBe('al');
    expect(result.messages[0].to).toBe('Bob');
  });
});

describe('quoted participant names (§2.2)', () => {
  it('renders a quoted name without the quotes', () => {
    const result = parseSequenceDgmo(`sequence T
"Auth Service" is a database
Alice -ping-> Auth Service`);
    expect(
      result.diagnostics.filter((d) => d.severity === 'error')
    ).toHaveLength(0);
    expect(result.participants[0].id).toBe('Auth Service');
    expect(result.participants[0].label).toBe('Auth Service');
  });

  it('keeps a reserved character inside the quoted name', () => {
    const result = parseSequenceDgmo(`sequence T
"Order | Items" is a database as oi
Alice -ping-> oi`);
    expect(
      result.diagnostics.filter((d) => d.severity === 'error')
    ).toHaveLength(0);
    expect(result.participants.map((p) => p.id)).toEqual([
      'Order | Items',
      'Alice',
    ]);
    expect(result.messages[0].to).toBe('Order | Items');
  });

  it('folds a quoted declaration and a bare reference into one participant', () => {
    const result = parseSequenceDgmo(`sequence T
"Auth Service" is a database
Alice -ping-> Auth Service
Auth Service -pong-> Alice`);
    expect(result.participants).toHaveLength(2);
    expect(result.participants.map((p) => p.id)).toEqual([
      'Auth Service',
      'Alice',
    ]);
    expect(result.messages[0].to).toBe('Auth Service');
    expect(result.messages[1].from).toBe('Auth Service');
  });

  it('folds a quoted reference back onto a bare declaration', () => {
    const result = parseSequenceDgmo(`sequence T
Auth Service is a database
Alice -ping-> "Auth Service"`);
    expect(result.participants).toHaveLength(2);
    expect(result.messages[0].to).toBe('Auth Service');
  });

  it('resolves a quoted participant in note lines', () => {
    const result = parseSequenceDgmo(`sequence T
"Order | Items" is a database
Alice -ping-> Order | Items
note right of "Order | Items" queued
note right of "Order | Items"
  spilled over`);
    const notes = result.elements.filter(isSequenceNote) as SequenceNote[];
    expect(notes).toHaveLength(2);
    expect(notes[0].participantId).toBe('Order | Items');
    expect(notes[1].participantId).toBe('Order | Items');
  });

  it('leaves an interior quote alone', () => {
    const result = parseSequenceDgmo(`sequence T
say "hi" loudly is a person
say "hi" loudly -ping-> Bob`);
    expect(result.participants[0].id).toBe('say "hi" loudly');
    expect(result.messages[0].from).toBe('say "hi" loudly');
  });

  it('declares a standalone quoted participant (§2.2b, #2665)', () => {
    const result = parseSequenceDgmo(`sequence T
"Auth Service"
Alice -ping-> Bob`);
    expect(result.participants.map((p) => p.id)).toEqual([
      'Auth Service',
      'Alice',
      'Bob',
    ]);
    expect(
      result.diagnostics.some((d) => /Unexpected line/.test(d.message))
    ).toBe(false);
  });
});
