// @vitest-environment node
// #2510: jsdom's "Not implemented: HTMLCanvasElement's getContext()" leaked to
// process stderr on every wordcloud render.
import { describe, it, expect, vi } from 'vitest';
import { render } from '../src/render';

describe('render() stays quiet', () => {
  it('a wordcloud render writes nothing to stderr', async () => {
    const spy = vi.spyOn(process.stderr, 'write');
    // jsdom's default VirtualConsole forwards to console.error.
    const err = vi.spyOn(console, 'error');
    try {
      const { svg } = await render(
        'wordcloud\nhello 100\nworld 80\ntest 60\ndata 40'
      );
      expect(svg).toContain('<svg');
      const out = [...spy.mock.calls, ...err.mock.calls]
        .map((c) => String(c[0]))
        .join('');
      expect(out).not.toContain('Not implemented');
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });
});
