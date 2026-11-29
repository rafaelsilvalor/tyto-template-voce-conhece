import { noBrandKit } from '@tyto/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_SIGN_OFF_TITLE, FRAME, NUMBER_DEFAULTS, build, roleOf } from './template.js';

import type { AssetRef, RichText, SlotValue, TemplateContext } from '@tyto/core';

/**
 * The composition's rules on the `Scene`, without Tyto: a slide's context built by hand, with
 * nothing measured unless a test hands in a `measure`, so line counts and widths come from the
 * template's own estimate.
 */

interface Options {
  readonly adjustments?: Record<string, boolean>;
  readonly values?: Record<string, unknown>;
  /** The brief's own colours, its frontmatter's `colors:` (Tyto ADR 0233). */
  readonly colors?: Record<string, string>;
  readonly blocks?: readonly unknown[];
  readonly fundo?: AssetRef;
  readonly selo?: AssetRef;
  readonly index?: number;
  readonly count?: number;
  readonly measure?: (node: unknown) => { lines: number; width: number } | undefined;
  readonly report?: (item: unknown) => void;
  /** A picture in the `imagem` slot, from a host that hands no order of blocks. */
  readonly imagem?: AssetRef;
  readonly brand?: TemplateContext['brand'];
}

function contextOf(text: RichText, options: Options = {}): TemplateContext {
  const value: SlotValue = { kind: 'rich-text', text };
  return {
    format: 'grid',
    size: { w: 1080, h: 1350 },
    idPrefix: 'artwork-0-grid',
    artwork: { id: 'artwork-0', index: options.index ?? 0, count: options.count ?? 2 },
    slots: {
      lamina: {
        name: 'lamina',
        value,
        adjustments: [],
        ...(options.blocks === undefined ? {} : { blocks: options.blocks }),
      },
      ...(options.fundo === undefined
        ? {}
        : { fundo: { name: 'fundo', value: { kind: 'image', asset: options.fundo } } }),
      ...(options.selo === undefined
        ? {}
        : { selo: { name: 'selo', value: { kind: 'image', asset: options.selo } } }),
      ...(options.imagem === undefined
        ? {}
        : {
            imagem: {
              name: 'imagem',
              adjustments: [],
              value: { kind: 'image', asset: options.imagem },
            },
          }),
    },
    adjustments: options.adjustments ?? {},
    values: options.values ?? {},
    ...(options.colors === undefined ? {} : { colors: options.colors }),
    brand: options.brand ?? noBrandKit,
    measure: options.measure ?? (() => undefined),
    report: options.report ?? (() => undefined),
  } as unknown as TemplateContext;
}

const range = { start: 0, end: 1 };
const words = (value: string): RichText => [{ kind: 'text', value, range }];
const brk = { kind: 'break', range } as const;
const asset = (id: string, w: number, h: number): AssetRef => ({
  id,
  source: 'file',
  path: `${id}.png`,
  hash: id,
  size: { w, h },
});

interface Run {
  readonly text?: string;
  readonly weight?: number;
  readonly size?: number;
  readonly color?: { readonly color?: { r: number; g: number; b: number } };
}
interface Node {
  readonly kind: string;
  readonly name?: string;
  readonly runs?: readonly Run[];
  readonly size?: { readonly w: number; readonly h: number };
  readonly box?: { readonly w: number };
  readonly transform?: { readonly x: number; readonly y: number };
  readonly children?: readonly Node[];
}

/**
 * Every node a slide draws, each at its place on the slide: a group moves what it holds, so its
 * offset is summed into its children's. Since TYTO-881 the cover's button and the sign-off's
 * rows are the kit's groups, and a node's own transform is only its place in its cell.
 */
const drawn = (context: TemplateContext): Node[] => {
  const walk = (nodes: readonly Node[], x: number, y: number): Node[] =>
    nodes.flatMap((node) => {
      const at = { x: x + (node.transform?.x ?? 0), y: y + (node.transform?.y ?? 0) };
      return [{ ...node, transform: at }, ...walk(node.children ?? [], at.x, at.y)];
    });
  return walk((build(context) as unknown as { children: Node[] }).children, 0, 0);
};
const named = (context: TemplateContext, name: string): Node | undefined =>
  drawn(context).find((child) => child.name === name);
const hex = (run: Run | undefined): string => {
  const c = run?.color?.color;
  if (c === undefined) return '';
  const two = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${two(c.r)}${two(c.g)}${two(c.b)}`;
};

describe('the slides', () => {
  it('reads the role from the slide flags', () => {
    expect(roleOf(contextOf(words('x'), { adjustments: { capa: true } }))).toBe('capa');
    expect(roleOf(contextOf(words('x'), { adjustments: { fecho: true } }))).toBe('fecho');
    expect(roleOf(contextOf(words('x'), { adjustments: { titulo: true } }))).toBe('explicacao');
    expect(roleOf(contextOf(words('x')))).toBe('explicacao');
  });

  it('starts every text inside its slide, and ends a boxed one there', () => {
    const slides = [
      contextOf([...words('Você sabe'), brk, ...words('Tal e qual?')], {
        adjustments: { capa: true },
      }),
      contextOf([...words('Um título'), brk, ...words('Um parágrafo.')], {
        adjustments: { titulo: true },
      }),
      contextOf([], { adjustments: { fecho: true } }),
    ];
    for (const slide of slides) {
      for (const node of drawn(slide).filter((each) => each.kind === 'text')) {
        expect(node.transform?.x).toBeGreaterThanOrEqual(0);
        expect(node.transform?.x).toBeLessThan(1080);
        // A text set in a box ends where its box does: no wider than what is left of the slide.
        expect((node.transform?.x ?? 0) + (node.box?.w ?? 0)).toBeLessThanOrEqual(1080);
        expect(node.transform?.y).toBeGreaterThan(0);
        expect(node.transform?.y).toBeLessThan(1350);
      }
    }
  });

  it('draws the arrow and the button on every slide but the last', () => {
    const cover = (index: number) =>
      contextOf(words('x'), { adjustments: { capa: true }, index, count: 2 });
    const body = (index: number) => contextOf(words('x'), { index, count: 2 });

    expect(named(cover(0), 'botao')).toBeDefined();
    expect(named(cover(1), 'botao')).toBeUndefined();
    expect(named(body(0), 'seta')).toBeDefined();
    expect(named(body(1), 'seta')).toBeUndefined();
  });
});

describe('the cover', () => {
  it('sets the lead and the title in capitals, as Portuguese writes them', () => {
    const context = contextOf([...words('Você sabe'), brk, ...words('Ação e reação?')], {
      adjustments: { capa: true },
    });

    expect(named(context, 'chamada')?.runs?.[0]?.text).toBe('VOCÊ SABE');
    expect(named(context, 'titulo')?.runs?.[0]?.text).toBe('AÇÃO E REAÇÃO?');
  });

  it('sets a short title at the ceiling and shrinks a long one, down to the floor', () => {
    const size = (title: string) =>
      named(
        contextOf([...words('Lead'), brk, ...words(title)], { adjustments: { capa: true } }),
        'titulo',
      )?.runs?.[0]?.size;

    expect(size('Curto')).toBe(NUMBER_DEFAULTS['title-ceiling']);
    expect(size('Termorregulação')).toBeLessThan(NUMBER_DEFAULTS['title-ceiling']);
    expect(size('Termorregulação')).toBeGreaterThanOrEqual(NUMBER_DEFAULTS['title-floor']);
  });

  it('reports an overflow when not even the floor holds the title', () => {
    const reported: unknown[] = [];
    const long = Array.from({ length: 40 }, () => 'palavra').join(' ');
    drawn(
      contextOf([...words('Lead'), brk, ...words(long)], {
        adjustments: { capa: true },
        report: (item) => reported.push(item),
      }),
    );

    expect(reported).toContainEqual(expect.objectContaining({ code: 'W_TEMPLATE_OVERFLOW' }));
  });

  it('shrinks the lead to stay on one line', () => {
    const measure = (node: unknown) => {
      const runs = (node as { runs: Run[] }).runs;
      const run = runs[0];
      // A stand-in face: the lead fits one line at 40 px or less. Its runs come back as they
      // went in, as a measurement's do when it decides no break.
      return { runs, lines: (run?.size ?? 0) > 40 ? 2 : 1, width: 100 };
    };
    const lead = named(
      contextOf([...words('Lead longo'), brk, ...words('T')], {
        adjustments: { capa: true },
        measure,
      }),
      'chamada',
    );

    // 47.11, 46.11 … 40.11 are over 40 px: 39.11 is the largest on one line.
    expect(lead?.runs?.[0]?.size).toBe(39.11);
  });

  it('draws the brief picture under the words, full bleed', () => {
    const picture = named(
      contextOf(words('x'), { adjustments: { capa: true }, fundo: asset('arte', 1080, 1350) }),
      'fundo',
    );

    expect(picture?.size).toEqual({ w: 1080, h: 1350 });
  });
});

describe('an explanation', () => {
  it('draws one paragraph per line', () => {
    const context = contextOf([...words('Um.'), brk, ...words('Dois.'), brk, ...words('Três.')]);
    const names = drawn(context)
      .map((node) => node.name)
      .filter((name) => name?.startsWith('paragrafo'));

    expect(names).toEqual(['paragrafo-1', 'paragrafo-2', 'paragrafo-3']);
  });

  it('sets a coloured highlight at the highlight weight, in its declared colour', () => {
    const marked: RichText = [
      ...words('a '),
      { kind: 'mark', key: 'cor', value: 'verde', children: words('b'), range },
      ...words(' '),
      { kind: 'bold', children: words('c'), range },
    ];
    const runs = named(contextOf(marked), 'paragrafo-1')?.runs ?? [];

    expect(runs.map((each) => [each.text, each.weight, hex(each)])).toEqual([
      ['a ', 300, '#4d4d4d'],
      ['b', 500, '#39902e'],
      [' ', 300, '#4d4d4d'],
      ['c', 500, '#4d4d4d'],
    ]);
  });

  it('paints `**x**` the configured highlight colour', () => {
    const runs =
      named(
        contextOf([{ kind: 'bold', children: words('c'), range }], {
          values: { 'highlight-color': '#123456' },
        }),
        'paragrafo-1',
      )?.runs ?? [];

    expect(hex(runs[0])).toBe('#123456');
  });

  it('paints a `{cor:…}` its configured `mark-cor-<name>` colour, at the highlight weight', () => {
    const runs =
      named(
        contextOf([{ kind: 'mark', key: 'cor', value: 'azul', children: words('b'), range }], {
          values: { 'mark-cor-azul': '#abcdef', 'highlight-weight': 650 },
        }),
        'paragrafo-1',
      )?.runs ?? [];

    expect([hex(runs[0]), runs[0]?.weight]).toEqual(['#abcdef', 700]);
  });

  it('draws a configured highlight weight at the nearest declared face, a tie to the heavier', () => {
    // The kit snaps it (TYTO-619) from the faces the template passes: 550 sits nearest 500, and
    // 600, halfway between 500 and 700, goes to 700 as CSS does.
    const boldWeight = (values?: Record<string, number>) =>
      named(
        contextOf(
          [{ kind: 'bold', children: words('c'), range }],
          values === undefined ? undefined : { values },
        ),
        'paragrafo-1',
      )?.runs?.[0]?.weight;

    expect(boldWeight({ 'highlight-weight': 550 })).toBe(500);
    expect(boldWeight({ 'highlight-weight': 600 })).toBe(700);
    expect(boldWeight({ 'highlight-weight': 650 })).toBe(700);
    expect(boldWeight()).toBe(500);
  });

  it('leaves a colour name it does not know as plain text', () => {
    const runs =
      named(
        contextOf([{ kind: 'mark', key: 'cor', value: 'roxo', children: words('b'), range }]),
        'paragrafo-1',
      )?.runs ?? [];

    expect(runs.map((each) => [each.weight, hex(each)])).toEqual([[300, '#4d4d4d']]);
  });

  it('with {titulo}, draws the first line as a title over the paragraphs', () => {
    const context = contextOf([...words('Na prática'), brk, ...words('Um parágrafo.')], {
      adjustments: { titulo: true },
    });
    const title = named(context, 'titulo-lamina');
    const first = named(context, 'paragrafo-1');

    expect(title?.runs?.[0]?.text).toBe('NA PRÁTICA');
    expect(title?.runs?.[0]?.weight).toBe(900);
    expect(first?.runs?.[0]?.text).toBe('Um parágrafo.');
    expect(first?.transform?.y).toBeGreaterThan(title?.transform?.y ?? Infinity);
  });

  it('draws the {titulo} in the deep colour, not the accent', () => {
    const context = contextOf([...words('Na prática'), brk, ...words('Um parágrafo.')], {
      adjustments: { titulo: true },
    });
    const runs = named(context, 'titulo-lamina')?.runs ?? [];

    expect(runs.map((each) => [each.text, each.weight, hex(each)])).toEqual([
      ['NA PRÁTICA', 900, '#204e72'],
    ]);
  });

  it("keeps a {cor:…} in the {titulo} in its colour and bold in the title's, all Black", () => {
    const title: RichText = [
      ...words('O '),
      { kind: 'mark', key: 'cor', value: 'verde', children: words('ciclo'), range },
      ...words(' e o '),
      { kind: 'bold', children: words('tempo'), range },
    ];
    const context = contextOf([...title, brk, ...words('Um parágrafo.')], {
      adjustments: { titulo: true },
    });
    const runs = named(context, 'titulo-lamina')?.runs ?? [];

    // The bold run merges into the words before it: the same face, the same colour.
    expect(runs.map((each) => [each.text, each.weight, hex(each)])).toEqual([
      ['O ', 900, '#204e72'],
      ['CICLO', 900, '#39902e'],
      [' E O TEMPO', 900, '#204e72'],
    ]);
  });

  describe('the destaque highlights (TYTO-897)', () => {
    const mark = (value: string, text = 'b'): RichText => [
      { kind: 'mark', key: 'cor', value, children: words(text), range },
    ];
    const bold = (text = 'c'): RichText => [{ kind: 'bold', children: words(text), range }];
    const paragraph = (text: RichText, options: Options = {}) =>
      (named(contextOf(text, options), 'paragrafo-1')?.runs ?? []).map((run) => [
        hex(run),
        run.weight,
      ]);

    it('paints `**x**` and {cor:destaque} in `destaque`, at the highlight weight', () => {
      const values = { destaque: '#123456' };

      expect(paragraph(bold(), { values })).toEqual([['#123456', 500]]);
      expect(paragraph(mark('destaque'), { values })).toEqual([['#123456', 500]]);
    });

    it('paints {cor:destaque-2} and {cor:destaque-3} in their own colours', () => {
      const values = { 'destaque-2': '#aa0000', 'destaque-3': '#00aa00' };

      expect(paragraph(mark('destaque-2'), { values })).toEqual([['#aa0000', 500]]);
      expect(paragraph(mark('destaque-3'), { values })).toEqual([['#00aa00', 500]]);
    });

    it("draws all three in the words' colour, heavier, when nothing sets them", () => {
      for (const name of ['destaque', 'destaque-2', 'destaque-3']) {
        expect(paragraph(mark(name))).toEqual([['#4d4d4d', 500]]);
      }
      expect(paragraph(bold())).toEqual([['#4d4d4d', 500]]);
    });

    it('reads `highlight-color` as the old name of `destaque`, which wins when both are set', () => {
      const old = { 'highlight-color': '#654321' };

      expect(paragraph(bold(), { values: old })).toEqual([['#654321', 500]]);
      expect(paragraph(mark('destaque'), { values: old })).toEqual([['#654321', 500]]);
      expect(paragraph(bold(), { values: { ...old, destaque: '#123456' } })).toEqual([
        ['#123456', 500],
      ]);
    });

    it("paints a {cor:destaque-2} in the {titulo} its colour, Black; `**x**` keeps the title's", () => {
      const title: RichText = [...mark('destaque-2', 'ciclo'), ...words(' e o '), ...bold('tempo')];
      const runs =
        named(
          contextOf([...title, brk, ...words('Um parágrafo.')], {
            adjustments: { titulo: true },
            values: { 'destaque-2': '#aa0000', destaque: '#123456' },
          }),
          'titulo-lamina',
        )?.runs ?? [];

      expect(runs.map((each) => [each.text, each.weight, hex(each)])).toEqual([
        ['CICLO', 900, '#aa0000'],
        [' E O TEMPO', 900, '#204e72'],
      ]);
    });

    it("draws a {cor:…} name the brief defines under `colors:` in the brief's colour", () => {
      const colors = { marca: '#e30613' };

      expect(paragraph(mark('marca'), { colors })).toEqual([['#e30613', 500]]);
    });

    it("keeps the template's colour for a name the template has, whatever `colors:` says", () => {
      // ADR 0233: the template's names win, so a brief cannot recolour `vermelho` or `destaque`.
      const colors = { vermelho: '#e30613', destaque: '#e30613' };

      expect(paragraph(mark('vermelho'), { colors })).toEqual([['#873131', 500]]);
      expect(paragraph(mark('destaque'), { colors })).toEqual([['#4d4d4d', 500]]);
    });

    it('reports a {cor:…} name nobody defines, and draws it plain', () => {
      const reported: unknown[] = [];
      const runs = paragraph(mark('roxo'), {
        colors: { marca: '#e30613' },
        report: (item) => reported.push(item),
      });

      expect(runs).toEqual([['#4d4d4d', 300]]);
      expect(reported).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'W_TEMPLATE_MARK_UNKNOWN' })]),
      );
    });

    it('takes no highlight on the cover or the sign-off', () => {
      const values = { destaque: '#123456', 'destaque-2': '#aa0000' };
      const colors = (context: TemplateContext, name: string) =>
        (named(context, name)?.runs ?? []).map((run) => [hex(run), run.weight]);
      const marked: RichText = [...words('A '), ...mark('destaque-2', 'ponte'), ...bold(' e')];
      const cover = contextOf([...marked, brk, ...marked], { adjustments: { capa: true }, values });
      const signOff = contextOf(marked, { adjustments: { fecho: true }, values, index: 1 });
      // Each text is one run in one colour and one weight: the marks were dropped, not drawn.
      const one = (context: TemplateContext, name: string) => {
        const runs = colors(context, name);
        expect(runs.length).toBeGreaterThan(0);
        expect(new Set(runs.map((run) => run.join())).size).toBe(1);
        return runs[0];
      };

      expect(one(cover, 'chamada')).toEqual(['#ffffff', 900]);
      expect(one(cover, 'titulo')?.[0]).not.toMatch(/#aa0000|#123456/);
      expect(one(signOff, 'fecho-titulo')?.[0]).not.toMatch(/#aa0000|#123456/);
    });
  });

  it('without {titulo}, draws no title', () => {
    const context = contextOf([...words('Na prática'), brk, ...words('Um parágrafo.')]);

    expect(named(context, 'titulo-lamina')).toBeUndefined();
    expect(named(context, 'paragrafo-1')?.runs?.[0]?.text).toBe('Na prática');
  });

  it("sets the slide title between its floor and ceiling, and the body's the same way", () => {
    const short = contextOf([...words('Curto'), brk, ...words('Pouco.')], {
      adjustments: { titulo: true },
    });

    expect(named(short, 'titulo-lamina')?.runs?.[0]?.size).toBe(
      NUMBER_DEFAULTS['slide-title-ceiling'],
    );
    expect(named(short, 'paragrafo-1')?.runs?.[0]?.size).toBe(NUMBER_DEFAULTS['body-ceiling']);

    const long = Array.from({ length: 160 }, () => 'palavra').join(' ');
    const crowded = named(contextOf(words(long)), 'paragrafo-1')?.runs?.[0]?.size ?? 0;

    expect(crowded).toBeLessThan(NUMBER_DEFAULTS['body-ceiling']);
    expect(crowded).toBeGreaterThanOrEqual(NUMBER_DEFAULTS['body-floor']);
  });

  it('places pictures among the lines in the order written, as tall as their shape', () => {
    const blocks = [
      { kind: 'text', text: words('Antes.'), range },
      {
        kind: 'slot',
        slot: {
          name: 'imagem',
          adjustments: [],
          value: { kind: 'image', asset: asset('a', 1540, 770) },
        },
      },
      { kind: 'text', text: words('Depois.'), range },
    ];
    const nodes = drawn(contextOf(words('Antes.'), { blocks }));
    const order = nodes
      .filter((node) => node.name === 'imagem' || node.name?.startsWith('paragrafo'))
      .map((node) => node.name);
    const picture = nodes.find((node) => node.name === 'imagem');

    expect(order).toEqual(['paragrafo-1', 'imagem', 'paragrafo-2']);
    // 2:1 inside the frame: 770 + 25 wide, less its 29 px bar and 4 px border.
    expect(picture?.size).toEqual({ w: 762, h: 381 });
  });

  it("frames a picture as questao-estrategica's, its border in the deep colour", () => {
    const framed = (values?: Record<string, unknown>) =>
      drawn(
        contextOf(words('x'), {
          blocks: [
            {
              kind: 'slot',
              slot: {
                name: 'imagem',
                adjustments: [],
                value: { kind: 'image', asset: asset('p', 200, 100) },
              },
            },
          ],
          ...(values === undefined ? {} : { values }),
        }),
      );
    const border = (nodes: Node[]) => {
      const frame = nodes.find((node) => node.name === 'moldura') as { fill?: Run['color'] };
      return frame.fill === undefined ? '' : hex({ color: frame.fill });
    };
    const names = framed().map((node) => node.name);

    expect(names).toEqual(
      expect.arrayContaining(['moldura', 'fundo-imagem', 'imagem', 'contorno']),
    );
    expect(border(framed())).toBe('#204e72');
    expect(border(framed({ deep: '#123456' }))).toBe('#123456');
  });

  it('stands a frame on a whole pixel, so no seam shows under its corners', () => {
    const nodes = drawn(
      contextOf(words('Um parágrafo que deixa o topo fracionário.'), {
        blocks: [
          { kind: 'text', text: words('Um parágrafo que deixa o topo fracionário.'), range },
          {
            kind: 'slot',
            slot: {
              name: 'imagem',
              adjustments: [],
              value: { kind: 'image', asset: asset('p', 200, 100) },
            },
          },
        ],
      }),
    );
    const tops = nodes
      .filter((node) => ['moldura', 'contorno'].includes(node.name ?? ''))
      .map((node) => node.transform?.y ?? Number.NaN);

    expect(tops).toHaveLength(2);
    for (const top of tops) expect(Number.isInteger(top)).toBe(true);
  });

  it("draws the frame's ink as one outline whose inside is the paper, so no seam shows", () => {
    const nodes = drawn(
      contextOf(words('x'), {
        blocks: [
          {
            kind: 'slot',
            slot: {
              name: 'imagem',
              adjustments: [],
              value: { kind: 'image', asset: asset('p', 200, 100) },
            },
          },
        ],
      }),
    );
    const named = (name: string) =>
      nodes.find((node) => node.name === name) as Node & {
        geometry?: { kind: string; d: string; fillRule: string };
        fill?: unknown;
        size: { w: number; h: number };
      };
    const outline = named('contorno');
    const frame = named('moldura');
    const paper = named('fundo-imagem');
    // One piece of the frame's ink, over the paper and the picture: no corner pieces of their own.
    expect(nodes.map((node) => node.name).filter((name) => name?.startsWith('canto'))).toEqual([]);
    expect(nodes.indexOf(outline)).toBeGreaterThan(nodes.indexOf(named('imagem')));
    expect(outline.transform).toEqual(frame.transform);
    expect(outline.size).toEqual(frame.size);
    expect(outline.geometry?.fillRule).toBe('evenodd');
    expect(outline.fill).toEqual(frame.fill);
    // The outline's hole is exactly the paper: its edges, in the slide's coordinates.
    const d = outline.geometry?.d ?? '';
    const hole = d.slice(d.indexOf('M', 1));
    const numbers = [...hole.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
    const [startX, top, right, foot] = [numbers[0]!, numbers[1]!, numbers[2]!, numbers[3]!];
    const origin = { x: frame.transform!.x, y: frame.transform!.y };
    const r = FRAME.radius;
    expect(origin.x + startX - r).toBe(paper.transform!.x);
    expect(origin.y + top).toBe(paper.transform!.y);
    expect(origin.x + right).toBe(paper.transform!.x + paper.size.w);
    expect(origin.y + foot).toBe(paper.transform!.y + paper.size.h);
    expect(hole).toContain(`A${r} ${r} 0 0 1`);
  });

  it('draws a picture marked {sem-quadro} without the frame, at the paragraphs width', () => {
    const picture = (adjustments: readonly unknown[]) =>
      drawn(
        contextOf(words('x'), {
          blocks: [
            {
              kind: 'slot',
              slot: {
                name: 'imagem',
                adjustments,
                value: { kind: 'image', asset: asset('p', 1540, 770) },
              },
            },
          ],
        }),
      );
    const bare = picture([{ name: 'sem-quadro', range }]);
    const framed = picture([]);

    expect(bare.map((node) => node.name)).not.toContain('moldura');
    expect(bare.find((node) => node.name === 'imagem')?.size).toEqual({ w: 770, h: 385 });
    expect(bare.find((node) => node.name === 'imagem')?.transform?.x).toBe(158);
    expect(framed.map((node) => node.name)).toContain('moldura');
  });

  it('holds a picture between a 3:1 band and a square', () => {
    const height = (w: number, h: number) =>
      drawn(
        contextOf(words('x'), {
          blocks: [
            {
              kind: 'slot',
              slot: {
                name: 'imagem',
                adjustments: [],
                value: { kind: 'image', asset: asset('p', w, h) },
              },
            },
          ],
        }),
      ).find((node) => node.name === 'imagem')?.size?.h;

    expect(height(1000, 100)).toBe(254);
    expect(height(100, 1000)).toBe(762);
  });

  it("covers a framed picture that took its file's shape, so no seam of paper shows", () => {
    // TYTO-897: 801 × 377 at the inside's 762 px is 358.6 px tall, drawn 359. Fitted whole, the
    // picture would stop 0.4 px short of the frame; covered, it meets it.
    const fit = (w: number, h: number, adjustments: readonly unknown[] = []) =>
      (
        drawn(
          contextOf(words('x'), {
            blocks: [
              {
                kind: 'slot',
                slot: {
                  name: 'imagem',
                  adjustments,
                  value: { kind: 'image', asset: asset('p', w, h) },
                },
              },
            ],
          }),
        ).find((node) => node.name === 'imagem') as (Node & { fit?: string }) | undefined
      )?.fit;

    expect(fit(801, 377)).toBe('cover');
    // A file the shapes held (wider than 3:1) is still fitted whole, not cut.
    expect(fit(1000, 100)).toBe('contain');
    // A bare picture keeps the art's old fit.
    expect(fit(801, 377, [{ name: 'sem-quadro', range }])).toBe('contain');
  });
});

describe('the sign-off', () => {
  it('draws the default title, or the one line the slide writes', () => {
    expect(
      named(contextOf([], { adjustments: { fecho: true } }), 'fecho-titulo')?.runs?.[0]?.text,
    ).toBe(DEFAULT_SIGN_OFF_TITLE);
    expect(
      named(contextOf(words('Curtiu?'), { adjustments: { fecho: true } }), 'fecho-titulo')
        ?.runs?.[0]?.text,
    ).toBe('Curtiu?');
  });

  it('draws the four icon rows and the signature', () => {
    const names = drawn(contextOf([], { adjustments: { fecho: true } })).map((node) => node.name);

    expect(names).toEqual(
      expect.arrayContaining([
        'curtir',
        'marcar',
        'salvar',
        'compartilhar',
        'curtir-texto',
        'assinatura',
      ]),
    );
  });
});

describe('the seal (TYTO-480)', () => {
  const selo = asset('selo', 1080, 140);
  const SEAL_TOP = 1350 - 140;
  const sign = (context: TemplateContext): number => named(context, 'assinatura')!.transform!.y;
  const lastOf = (adjustments: Record<string, boolean>, withSeal: boolean) =>
    contextOf(words('Um parágrafo.'), {
      adjustments,
      index: 1,
      count: 2,
      ...(withSeal ? { selo } : {}),
    });

  it.each([
    ['the sign-off', { fecho: true }],
    ['an explanation', {}],
  ])('glues it to the foot of %s, the last slide, the signature risen by its band', (_, flags) => {
    const sealedSlide = drawn(lastOf(flags, true));
    const seal = sealedSlide[sealedSlide.length - 1];

    expect(seal?.transform).toMatchObject({ x: 0, y: SEAL_TOP });
    expect(JSON.stringify(seal)).toContain('"name":"seal"');
    expect(sign(lastOf(flags, true))).toBeCloseTo(sign(lastOf(flags, false)) - 140);
    expect(sign(lastOf(flags, true))).toBeLessThan(SEAL_TOP);
  });

  /** `count` paragraphs of the same long sentence, on the last of two slides. */
  const paragraphsSlide = (count: number, withSeal: boolean, reports: unknown[] = []) =>
    contextOf(
      Array.from({ length: count }, (_, index) => [
        ...(index === 0 ? [] : [brk]),
        ...words(`Parágrafo ${String(index + 1)} com bastante texto para ocupar a página toda.`),
      ]).flat(),
      { index: 1, count: 2, report: (item) => reports.push(item), ...(withSeal ? { selo } : {}) },
    );
  const overflowOf = (reports: unknown[]): number =>
    (
      reports.find((item) => (item as { code: string }).code === 'W_TEMPLATE_OVERFLOW') as {
        overflow: number;
      }
    ).overflow;

  it('lays the explanation out on the page above it', () => {
    const paragraphs = (context: TemplateContext) =>
      drawn(context).filter((node) => node.name?.startsWith('paragrafo-') === true);
    const sealedSlide = paragraphsSlide(8, true);

    expect(paragraphs(sealedSlide).every((node) => node.transform!.y < SEAL_TOP)).toBe(true);
    expect(paragraphs(sealedSlide)).not.toEqual(paragraphs(paragraphsSlide(8, false)));
  });

  it("measures an explanation's overflow to the seal's top, 140 more than without it", () => {
    const sealedReports: unknown[] = [];
    const plainReports: unknown[] = [];
    build(paragraphsSlide(20, true, sealedReports));
    build(paragraphsSlide(20, false, plainReports));

    expect(overflowOf(sealedReports)).toBeCloseTo(overflowOf(plainReports) + 140);
  });

  it('draws nothing on a slide that is not the last, nor on any slide of a brief without it', () => {
    for (const flags of [{ capa: true }, {}, { fecho: true }]) {
      const first = contextOf(words('x'), { adjustments: flags, index: 0, count: 2 });
      const firstSealed = contextOf(words('x'), { adjustments: flags, index: 0, count: 2, selo });

      expect(build(firstSealed)).toEqual(build(first));
      expect(JSON.stringify(build(lastOf(flags, false)))).not.toContain('"name":"seal"');
    }
  });
});

describe('what the perturbation phase found uncaught (TYTO-897)', () => {
  const cover = (text: RichText, options: Options = {}) =>
    contextOf(text, { ...options, adjustments: { capa: true } });
  type Drawn = Node & {
    letterSpacing?: number;
    fit?: string;
    effects?: readonly { kind: string; color?: { a?: number } }[];
  };
  const find = (context: TemplateContext, name: string) =>
    named(context, name) as Drawn | undefined;

  it("draws the cover's title in the brand kit's accent when the kit has one", () => {
    const brand = { ...noBrandKit, colors: { accent: '#ff0066' } };
    const runs = find(
      cover([...words('Lead'), brk, ...words('Título')], { brand }),
      'titulo',
    )?.runs;

    expect(hex(runs?.[0])).toBe('#ff0066');
  });

  it("covers the slide with the configuration's cover-background, the whole slide", () => {
    const picture = asset('capa', 1080, 1350);
    const drawnPicture = find(
      cover([...words('Lead'), brk, ...words('T')], {
        values: { 'cover-background': picture },
      }),
      'fundo',
    );

    expect(drawnPicture?.size).toEqual({ w: 1080, h: 1350 });
    expect(find(cover([...words('Lead'), brk, ...words('T')]), 'fundo')).toBeUndefined();
  });

  it("covers the cover's picture, whatever the file's shape", () => {
    const fundo = asset('capa', 2000, 1000);

    expect(find(cover([...words('Lead'), brk, ...words('T')], { fundo }), 'fundo')?.fit).toBe(
      'cover',
    );
  });

  it("sets the cover's title with no letter spacing when no orphan moves it", () => {
    const title = find(cover([...words('Lead'), brk, ...words('Ponte rolante')]), 'titulo');

    expect(title?.letterSpacing ?? 0).toBe(0);
  });

  it("sets an overflowing cover's title at the floor with no letter spacing", () => {
    const reported: unknown[] = [];
    const long = Array.from({ length: 40 }, () => 'Palavras').join(' ');
    const title = find(
      cover([...words('Lead'), brk, ...words(long)], { report: (item) => reported.push(item) }),
      'titulo',
    );

    expect(reported).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'W_TEMPLATE_OVERFLOW' })]),
    );
    expect(title?.letterSpacing ?? 0).toBe(0);
  });

  it('moves the title down by the lines a wrapped lead takes', () => {
    const titleTop = (lead: string) =>
      find(cover([...words(lead), brk, ...words('Ponte')]), 'titulo')?.transform?.y ?? Number.NaN;
    const short = titleTop('Você sabe');
    const long = titleTop('Você sabe a diferença entre estas duas coisas tão parecidas assim');

    expect(long).toBeGreaterThan(short + 30);
  });

  it('drops an empty line instead of drawing an empty paragraph', () => {
    const context = contextOf([...words('a'), brk, ...words('   '), brk, ...words('b')]);

    expect(drawn(context).filter((node) => node.name?.startsWith('paragrafo'))).toHaveLength(2);
  });

  it('draws the picture of a host that hands no order of blocks, after the text', () => {
    const nodes = drawn(contextOf(words('Um parágrafo.'), { imagem: asset('p', 200, 100) }));
    const names = nodes.map((node) => node.name);

    expect(names).toContain('imagem');
    expect(names.indexOf('imagem')).toBeGreaterThan(names.indexOf('paragrafo-1'));
  });

  it('holds an overflowing block inside the room under the logo, not centred above it', () => {
    const dense = Array.from({ length: 14 }, (_, index) => [
      ...words(`Parágrafo ${index} com palavras bastantes para ocupar a linha toda.`),
      brk,
    ]).flat();
    const first = find(contextOf(dense), 'paragrafo-1');

    // The room starts 70 px under the logo's foot (76 + 59): the first text stands under it.
    expect(first?.transform?.y ?? Number.NaN).toBeGreaterThanOrEqual(76 + 59 + 70 - 40);
  });

  it('shrinks a {titulo} whose longest word is wider than the paragraphs, never under 40', () => {
    const title = find(
      contextOf([...words('Anticonstitucionalissimamente'), brk, ...words('x')], {
        adjustments: { titulo: true },
      }),
      'titulo-lamina',
    );
    const size = title?.runs?.[0]?.size ?? Number.NaN;

    expect(size).toBeLessThan(56 * 0.92);
    expect(size).toBeGreaterThanOrEqual(40);
  });

  it("cuts the spaces around a {titulo}'s words", () => {
    const title = find(
      contextOf([...words('  Na prática  '), brk, ...words('x')], {
        adjustments: { titulo: true },
      }),
      'titulo-lamina',
    );

    expect(title?.runs?.map((run) => run.text).join('')).toBe('NA PRÁTICA');
  });

  it("casts the frame's shadow, 16 % dark", () => {
    const nodes = drawn(
      contextOf(words('x'), {
        blocks: [
          {
            kind: 'slot',
            slot: {
              name: 'imagem',
              adjustments: [],
              value: { kind: 'image', asset: asset('p', 200, 100) },
            },
          },
        ],
      }),
    ) as Drawn[];
    const shadows = nodes.flatMap((node) => node.effects ?? []).filter((e) => e.kind === 'shadow');

    expect(shadows.map((shadow) => shadow.color?.a)).toEqual([0.16]);
  });
});
