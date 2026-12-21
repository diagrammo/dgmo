import { describe, expect, it } from 'vitest';
import { relativeLuminance } from '../src/palettes/color-utils';
import { getPalette } from '../src/palettes';
import { encodeQr } from '../src/qr/matrix';
import { parseDgmo } from '../src/dgmo-router';
import { render } from '../src/render';
import { decodeDrawnQr } from './helpers/qr-decode';
import { QR_EXAMPLES } from './helpers/qr-examples';

const example = (name: string): string =>
  QR_EXAMPLES.find(([n]) => n === name)![1];
const draw = async (
  src: string,
  options: Parameters<typeof render>[1] = {}
): Promise<string> => (await render(src, options)).svg;

const canvas = (svg: string): [number, number] => {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
  return [Number(box[1]), Number(box[2])];
};
/** The text of every element of a class, in drawing order. */
const texts = (svg: string, cls: string): string[] =>
  [
    ...svg.matchAll(
      new RegExp(`<text[^>]*class="${cls}"[^>]*>(.*?)</text>`, 'g')
    ),
  ].map((m) =>
    m[1]!
      .replace(/<[^>]+>/g, '')
      .replace(/&#160;/g, '\u00a0')
      .replace(/&amp;/g, '&')
  );
const tag = (svg: string, cls: string): string | undefined =>
  new RegExp(`<[a-z]+[^>]*class="${cls}"[^>]*>`).exec(svg)?.[0];

/** A whole palette whose text is too pale for a scanner. */
const PALE = `palette Pale
  light
    bg #ffffff
    surface #ffffff
    overlay #f4f6f8
    border #e1e6ea
    text #d6dbe0
    text-muted #c9d3dd
    text-on-fill-light #ffffff
    text-on-fill-dark #2e3440
    primary #c9d3dd
    secondary #c9d3dd
    accent #c9d3dd
    destructive #c9d3dd
    red #bf616a
    orange #d08770
    yellow #ebcb8b
    green #a3be8c
    blue #5e81ac
    purple #b48ead
    teal #8fbcbb
    cyan #88c0d0
    gray #8a94a6
    black #2e3440
    white #eceff4`;

describe('qr card — the decisions page', () => {
  it.each(QR_EXAMPLES)(
    '%s draws a code that reads back as its payload',
    async (_name, src, payload) => {
      const { svg, diagnostics } = await render(src);
      expect(decodeDrawnQr(svg).text).toBe(payload);
      expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    }
  );

  it.each(['light', 'dark', 'transparent'] as const)(
    'reads back on the %s theme, dark squares on light',
    async (theme) => {
      const code = decodeDrawnQr(
        await draw(example('guest-wifi'), { theme, palette: 'nord' })
      );
      expect(code.text).toBe(
        'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;'
      );
      expect(relativeLuminance(code.light)).toBeGreaterThan(
        relativeLuminance(code.dark)
      );
    }
  );

  it('keeps text outside Latin-1 whole', async () => {
    const svg = await draw('qr Menu\npayload Café — 菜单 🐙');
    expect(decodeDrawnQr(svg).text).toBe('Café — 菜单 🐙');
  });
});

describe('qr card — colours (§45.6)', () => {
  const { light, dark } = getPalette('nord');

  it('draws the palette’s text on its background, with no plate', async () => {
    const svg = await draw('qr A\nlink https://a.co', { palette: 'nord' });
    expect(decodeDrawnQr(svg)).toMatchObject({
      dark: light.text,
      light: light.bg,
    });
    expect(tag(svg, 'qr-plate')).toBeUndefined();
  });

  it('puts a plate under the code on a dark palette', async () => {
    const svg = await draw('qr A\nlink https://a.co', {
      palette: 'nord',
      theme: 'dark',
    });
    expect(decodeDrawnQr(svg)).toMatchObject({
      dark: dark.bg,
      light: dark.text,
    });
    expect(tag(svg, 'qr-plate')).toContain(`fill="${dark.text}"`);
  });

  it('warns once of low contrast, on the text line, and still draws', async () => {
    const src = `qr Guest Wi-Fi\nlink https://a.co\n${PALE}`;
    const line = src.split('\n').findIndex((l) => l.includes('text #')) + 1;
    const { svg, diagnostics } = await render(src);
    const low = (list: readonly { code?: string }[]) =>
      list.filter((d) => d.code === 'W_QR_LOW_CONTRAST');
    expect(low(diagnostics)).toEqual([
      expect.objectContaining({
        line,
        severity: 'warning',
        message: expect.stringContaining('symbol contrast is 30%'),
      }),
    ]);
    expect(low(parseDgmo(src).diagnostics)).toHaveLength(1);
    expect(decodeDrawnQr(svg).dark).toBe('#d6dbe0');
  });

  it('never warns on a built-in palette', () => {
    expect(
      parseDgmo('qr A\nlink https://a.co\npalette nord').diagnostics
    ).toEqual([]);
  });
});

describe('qr card — what is printed (§45.5)', () => {
  const rows = async (src: string): Promise<[string, string][]> => {
    const svg = await draw(src);
    const values = texts(svg, 'qr-value');
    return texts(svg, 'qr-label').map((l, i) => [l, values[i]!]);
  };

  it.each([
    ['link https://example.com/a', [['Link', 'example.com/a']]],
    ['link tel:+44 20 7946 0018', [['Number', '+44 20 7946 0018']]],
    ['link mailto:a@b.co?subject=Hi', [['Email', 'a@b.co']]],
    ['link sms:+441', [['Text', '+441']]],
    [
      'wifi\n  network: Cafe\n  security: none',
      [
        ['Network', 'Cafe'],
        ['Password', 'No password'],
      ],
    ],
    ['wifi\n  network: Cafe', [['Network', 'Cafe']]],
    [
      'contact\n  email: a@b.co\n  mobile: 07700 900123\n  website: https://b.co',
      [
        ['Mobile', '07700 900123'],
        ['Email', 'a@b.co'],
        ['Website', 'b.co'],
      ],
    ],
    ['event\n  when: 2027-04-17\n  where: Hall', [['Where', 'Hall']]],
    ['place\n  at: 51.5, -0.12', []],
    ['payload anything', []],
    ['link https://a.co\nno-details', []],
  ])('%s', async (body, want) => {
    // A label prints as an uppercase caption over its value.
    expect(await rows(`qr T\n${body}`)).toEqual(
      want.map(([label, value]) => [label.toUpperCase(), value])
    );
  });

  it('prints a password exactly: math, markup and runs of spaces', async () => {
    const svg = await draw('qr T\nwifi\n  network: N\n  password: $x^2$  &b');
    expect(texts(svg, 'qr-value')[1]).toBe('$x^2$\u00a0\u00a0&b');
    expect(decodeDrawnQr(svg).text).toBe('WIFI:T:WPA;S:N;P:$x^2$  &b;;');
  });

  it('widens the card rather than break an email address', async () => {
    const svg = await draw(example('business-card'));
    expect(texts(svg, 'qr-value')).toContain('marin@lighthouse.example');
  });

  it.each([
    ['https://example.com', 'example.com'],
    ['https://example.com/docs/', 'example.com/docs'],
    [
      'https://example.com/a/b/section-11?utm=x#top',
      'example.com/…/section-11',
    ],
    ['http://example.com/a/b', 'http://example.com/…/b'],
    ['https://example.com/?q=1', 'example.com'],
  ])('prints the link %s as %s', async (url, want) => {
    const svg = await draw(`qr T\nlink ${url}`);
    expect(texts(svg, 'qr-value')).toEqual([want]);
    expect(decodeDrawnQr(svg).text).toBe(url);
  });

  it('keeps a long link to one line and the code to the full URL', async () => {
    const url =
      'https://example.com/' +
      'abcdefghij/'.repeat(60) +
      'section-11?' +
      'k=v&'.repeat(20);
    const svg = await draw(`qr T\nlink ${url}`);
    expect(texts(svg, 'qr-value')).toEqual(['example.com/…/section-11']);
    expect(decodeDrawnQr(svg).text).toBe(url);
  });

  it('cuts a link with a too-wide last segment at the end, on one line', async () => {
    const last = 'abcdefghij'.repeat(8);
    const values = texts(
      await draw(`qr T\nlink https://example.com/a/${last}`),
      'qr-value'
    );
    expect(values).toHaveLength(1);
    expect(values[0]).toMatch(/^example\.com\/…\/abc.*…$/);
  });

  it('wraps a long password whole', async () => {
    const pw = 'abcdefghij'.repeat(8);
    const values = texts(
      await draw(`qr T\nwifi\n  network: N\n  password: ${pw}`),
      'qr-value'
    ).slice(1);
    expect(values.length).toBeGreaterThan(1);
    expect(values.join('')).toBe(pw);
  });

  it('is named a QR code to a screen reader', async () => {
    expect(await draw(example('guest-wifi'))).toContain(
      'aria-label="Guest Wi-Fi — QR code"'
    );
  });

  it('keeps the password out of the description', async () => {
    const svg = await draw(example('guest-wifi'));
    const desc = /<desc[^>]*>(.*?)<\/desc>/.exec(svg)![1]!;
    expect(desc).toContain('QR code for a Wi-Fi network.');
    expect(desc).not.toContain('kraken');
  });
});

describe('qr card — layout', () => {
  const base = 'qr Guest Wi-Fi\nsubtitle Hello\nwifi\n  network: N\n';

  it('stacks by default and goes side by side with direction-lr', async () => {
    const [w, h] = canvas(await draw(base));
    expect(w).toBe(370);
    expect(h).toBeGreaterThan(w);
    const [lw, lh] = canvas(await draw(`${base}direction-lr`));
    expect(lw).toBe(628);
    expect(lh).toBeLessThan(lw);
  });

  it('sets title, code, details and footnote on one left edge (#3230)', async () => {
    const svg = await draw(
      'qr Guest Wi-Fi\nfootnote Ask at the bar\nwifi\n  network: Harbour Guest\n  password: tide-2027\n'
    );
    const xOf = (cls: string) =>
      [
        ...svg.matchAll(
          new RegExp(`<(?:text|rect)[^>]*class="${cls}"[^>]*>`, 'g')
        ),
      ].map((m) => Number(/\bx="([\d.]+)"/.exec(m[0])![1]));
    // Details and the code share one edge; the title is inset in its band.
    const code = Number(
      /translate\(([\d.]+),[^)]*\)" shape-rendering/.exec(svg)![1]
    );
    expect(new Set([...xOf('qr-label'), ...xOf('qr-value'), code])).toEqual(
      new Set([code])
    );
    expect(svg).not.toMatch(/text-anchor="(?:middle|end)"/);
    // The password is set monospaced; the network is not.
    expect(svg).toMatch(
      /class="qr-value"[^>]*font-family="[^"]*monospace[^"]*"[^>]*>tide-2027</
    );
    expect(svg).not.toMatch(
      /font-family="[^"]*monospace[^"]*"[^>]*>Harbour Guest</
    );
  });

  it('draws the band for each fill', async () => {
    const { primary } = getPalette('nord').light;
    const at = (fill: string) => draw(`${base}${fill}`, { palette: 'nord' });
    expect(tag(await at('fill-tint'), 'qr-band')).toBe(
      tag(await at(''), 'qr-band')
    );
    expect(tag(await at('fill-solid'), 'qr-band')).toContain(
      `fill="${primary}"`
    );
    const outline = await at('fill-outline');
    expect(tag(outline, 'qr-band')).toBeUndefined();
    expect(tag(outline, 'qr-frame')).toContain(`stroke="${primary}"`);
  });

  it('direction-lr with no details lays out like the stacked card', async () => {
    const stacked = await draw(`${base}no-details`);
    const lr = await draw(`${base}no-details\ndirection-lr`);
    expect(canvas(lr)).toEqual(canvas(stacked));
    expect(tag(lr, 'qr-plate')).toBe(tag(stacked, 'qr-plate'));
  });

  it('draws the band as wide as the code, with round corners', async () => {
    // A dark theme puts the code on a light plate.
    const svg = await draw(`${base}no-details`, { theme: 'dark' });
    const num = (t: string, k: string) =>
      Number(new RegExp(` ${k}="([\\d.]+)"`).exec(t)![1]);
    const band = tag(svg, 'qr-band')!;
    const plate = tag(svg, 'qr-plate')!;
    expect(num(band, 'x')).toBe(num(plate, 'x'));
    expect(num(band, 'width')).toBe(num(plate, 'width'));
    expect(band).toContain('rx="6"');
    const outline = await draw(`${base}fill-outline`);
    expect(tag(outline, 'qr-frame')).toContain('rx="6"');
  });

  it('no-title drops the band and the title, and keeps the subtitle', async () => {
    const svg = await draw(`${base}no-title`);
    expect(tag(svg, 'qr-band')).toBeUndefined();
    expect(texts(svg, 'chart-title')).toEqual([]);
    expect(texts(svg, 'chart-subtitle')).toEqual(['Hello']);
  });

  it('fills an aspect ratio exactly, and reads back', async () => {
    for (const dir of ['direction-tb', 'direction-lr'])
      for (const aspect of ['85:55', '55:85', '1:1']) {
        const svg = await draw(`${base}${dir}\naspect ${aspect}`);
        const [a, b] = aspect.split(':').map(Number) as [number, number];
        const [w, h] = canvas(svg);
        expect(Math.abs(w / h - a / b)).toBeLessThan(0.005);
        expect(decodeDrawnQr(svg).text).toBe('WIFI:T:WPA;S:N;;');
      }
  });

  it('holds everything inside the canvas it is asked for', async () => {
    const svg = await draw(example('guest-wifi'), { width: 300 });
    expect(canvas(svg)[0]).toBe(300);
    const { svg: fixed, diagnostics } = await render(example('guest-wifi'), {
      width: 400,
      height: 400,
    });
    expect(canvas(fixed)).toEqual([400, 400]);
    expect(diagnostics).toEqual([]);
  });

  it('never draws a square under two units, however long the text', async () => {
    const text = 'x'.repeat(2000);
    const svg = await draw(`qr Long\npayload ${text}`);
    const code = decodeDrawnQr(svg);
    expect(code.module).toBeGreaterThanOrEqual(2);
    expect(code.text).toBe(text);
  });
});

describe('qr card — when there is no code', () => {
  it('draws nothing for a file with no kind', async () => {
    expect(await draw('qr Empty')).toBe('');
  });

  it('refuses text past the largest code, where the encoder does', async () => {
    for (const [unit, most] of [
      ['1', 5596],
      ['A', 3391],
      ['a', 2331],
    ] as const) {
      expect((await encodeQr(unit.repeat(most))).length).toBe(177);
      await expect(encodeQr(unit.repeat(most + 1))).rejects.toThrow();
      const { svg, diagnostics } = await render(
        `qr Long\npayload ${unit.repeat(most + 1)}`
      );
      expect(svg).toBe('');
      expect(diagnostics.map((d) => d.code)).toContain('E_QR_TOO_LONG');
    }
  });
});
