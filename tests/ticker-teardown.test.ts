// @vitest-environment jsdom
// #3039: the clock and countdown tickers' 1s interval must not read the bare
// `document` global on each tick — once a test's DOM is torn down that global
// is gone and the tick threw `ReferenceError: document is not defined`.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Tick = () => void;

const cases = [
  ['clock', '../src/clock/ticker', 'startClocks'],
  ['countdown', '../src/countdown/ticker', 'startCountdowns'],
] as const;

describe('#3039 ticker interval after the DOM is gone', () => {
  let captured: Tick | undefined;

  beforeEach(() => {
    vi.resetModules();
    captured = undefined;
    vi.spyOn(window, 'setInterval').mockImplementation(((cb: Tick) => {
      captured = cb;
      return 1;
    }) as unknown as typeof window.setInterval);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  for (const [name, path, start] of cases) {
    it(`${name}: a tick scans the document while it exists`, async () => {
      const mod = (await import(path)) as Record<
        string,
        (r?: ParentNode) => void
      >;
      mod[start]!(document);
      expect(captured).toBeTypeOf('function');
      const scan = vi.spyOn(document, 'querySelectorAll');
      captured!();
      expect(scan).toHaveBeenCalled();
    });

    it(`${name}: a tick does not throw once the document global is gone`, async () => {
      const mod = (await import(path)) as Record<
        string,
        (r?: ParentNode) => void
      >;
      mod[start]!(document);
      expect(captured).toBeTypeOf('function');
      const g = globalThis as Record<string, unknown>;
      const desc = Object.getOwnPropertyDescriptor(g, 'document');
      expect(desc?.configurable).toBe(true);
      delete g.document;
      try {
        expect(() => document as unknown).toThrow(ReferenceError);
        expect(() => captured!()).not.toThrow();
      } finally {
        Object.defineProperty(g, 'document', desc!);
      }
    });
  }
});
