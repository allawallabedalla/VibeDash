import { describe, expect, it } from 'vitest';
import { sanitizeBoard, sanitizeCalcResult } from '../../src/model/board';

describe('board from a house service: checked and trimmed', () => {
  it('keeps a section link only for http(s) addresses', () => {
    const lk = (link: unknown) =>
      sanitizeBoard({ sections: [{ type: 'text', title: 'T', text: 'x', link }] })!.sections[0]!
        .link;
    expect(lk({ label: 'Öffnen', url: 'http://host:8771/' })).toEqual({
      label: 'Öffnen',
      url: 'http://host:8771/',
    });
    expect(lk({ label: 'x', url: 'javascript:alert(1)' })).toBeUndefined();
    expect(lk({ label: '', url: 'https://a.b/' })).toBeUndefined();
    expect(lk('http://a.b/')).toBeUndefined();
  });

  it('keeps up to 40 sections (two modules on one tab), drops the rest', () => {
    const sections = Array.from({ length: 45 }, (_, i) => ({
      type: 'text',
      title: `T${i}`,
      text: 'x',
    }));
    const b = sanitizeBoard({ updated: null, sections });
    expect(b?.sections).toHaveLength(40);
    expect(b?.sections[39]?.title).toBe('T39');
  });
  it('keeps "more" only when it is true', () => {
    const b = sanitizeBoard({
      updated: null,
      sections: [
        { type: 'text', title: 'A', text: 'x', more: true },
        { type: 'text', title: 'B', text: 'x', more: 'yes' },
      ],
    });
    expect(b?.sections.map((s) => s.more)).toEqual([true, undefined]);
  });
  it('rejects what is not a board', () => {
    expect(sanitizeBoard(null)).toBeNull();
    expect(sanitizeBoard({ sections: 'x' })).toBeNull();
  });

  it('keeps known blocks, drops unknown ones, trims text and numbers', () => {
    const b = sanitizeBoard({
      updated: 5,
      sections: [
        { type: 'script', title: 'x' },
        {
          type: 'tiles',
          title: 'A'.repeat(500),
          tiles: [
            {
              label: 'Akku\u0007',
              value: 92,
              unit: '%',
              state: 'weird',
              color: 'red',
              spark: [1, 'x', Infinity, 2],
              info: { what: '<b>w</b>', source: 's' },
            },
          ],
        },
        { type: 'series', title: 'S', unit: 'kW', x: [1, 'bad'], lines: [] },
        {
          type: 'table',
          title: 'T',
          columns: [{ key: 'a', label: 'A' }, { label: 'no key' }],
          rows: [{ cells: { a: 1, b: 'hidden' }, state: 'act' }],
        },
        { type: 'accuracy', title: 'M', models: [{ label: 'm', pct: 140, n: -3, history: [1] }] },
      ],
    })!;
    expect(b.updated).toBe(5);
    expect(b.sections.map((s) => s.type)).toEqual(['tiles', 'table', 'accuracy']);
    const tiles = b.sections[0]!;
    if (tiles.type !== 'tiles') throw new Error();
    expect(tiles.title).toHaveLength(80);
    expect(tiles.tiles[0]).toMatchObject({ label: 'Akku ', value: '92', unit: '%' });
    expect(tiles.tiles[0]!.state).toBeUndefined();
    expect(tiles.tiles[0]!.color).toBe('muted');
    expect(tiles.tiles[0]!.spark).toEqual([1, null, null, 2]);
    // markup stays text: the page never renders it as HTML
    expect(tiles.tiles[0]!.info!.what).toBe('<b>w</b>');
    const table = b.sections[1]!;
    if (table.type !== 'table') throw new Error();
    expect(table.columns).toEqual([{ key: 'a', label: 'A' }]);
    expect(table.rows[0]).toEqual({ cells: { a: '1' }, state: 'act' });
    const acc = b.sections[2]!;
    if (acc.type !== 'accuracy') throw new Error();
    expect(acc.models[0]).toMatchObject({ pct: 100, n: 0 });
  });
});

describe('board floor plan', () => {
  it('keeps floors, rooms and views, drops broken geometry and unknown rooms', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'plan',
          title: 'Plan',
          floors: [
            {
              id: 'f1',
              name: 'Ground',
              box: [0, 0, 10, 8],
              walls: [
                [
                  [0, 0],
                  [10, 0],
                ],
                [[1, 'x']],
              ],
              rooms: [
                {
                  id: 'a',
                  name: 'A',
                  kind: 'room',
                  polygon: [
                    [0, 0],
                    [5, 0],
                    [5, 4],
                    [0, 4],
                  ],
                  label: [2, 2],
                },
                {
                  id: 'bad',
                  name: 'two points',
                  polygon: [
                    [0, 0],
                    [1, 1],
                  ],
                },
                {
                  id: 'c',
                  name: 'C',
                  kind: 'weird',
                  polygon: [
                    [5, 0],
                    [9, 0],
                    [9, 4],
                  ],
                  label: [7, 1],
                },
              ],
            },
          ],
          views: [
            { id: 't', label: 'Temp', kind: 'temp', unit: '°', values: { a: 21.5, ghost: 3 } },
            { id: 'x', label: 'X', kind: 'nope', values: {} },
          ],
          details: { a: [{ label: 'Soll', value: '21 °C' }], ghost: [] },
          timeline: { start: 0, stepMs: 900000, steps: 3, light: { a: [1, 0, 'x', 1] } },
          link: { label: '3D', url: 'javascript:alert(1)' },
        },
      ],
    })!;
    const p = b.sections[0]!;
    if (p.type !== 'plan') throw new Error();
    expect(p.floors[0]!.rooms.map((r) => [r.id, r.kind])).toEqual([
      ['a', 'room'],
      ['c', 'room'],
    ]);
    expect(p.floors[0]!.walls).toEqual([
      [
        [0, 0],
        [10, 0],
      ],
    ]);
    expect(p.views.map((v) => v.id)).toEqual(['t']);
    expect(p.views[0]!.values).toEqual({ a: 21.5 });
    expect(Object.keys(p.details)).toEqual(['a']);
    expect(p.timeline!.light.a).toEqual([1, 0, 0]);
    expect(p.link).toBeUndefined();
  });
});

describe('board floor plan in 3D', () => {
  it('keeps walls, roof, stairs and blocks within limits, drops broken parts', () => {
    const square = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    const b = sanitizeBoard({
      sections: [
        {
          type: 'plan',
          floors: [
            {
              id: 'g',
              name: 'G',
              box: [0, 0, 4, 4],
              rooms: [{ id: 'a', polygon: square, label: [2, 2] }],
            },
          ],
          model3d: {
            floors: [
              {
                id: 'g',
                base: 0,
                height: 2.75,
                walls: [
                  {
                    outer: square,
                    holes: [
                      [
                        [1, 1],
                        [2, 1],
                        [2, 2],
                      ],
                      [[1, 1]],
                    ],
                  },
                ],
              },
              { id: 'empty', walls: [] },
            ],
            roof: [
              [
                [0, 0, 3],
                [4, 0, 3],
                [2, 2, 5],
              ],
              [[0, 0]],
            ],
            stairs: [
              { x0: 1, x1: 2, y0: 0, y1: 3, steps: 999, height: 3 },
              { x0: 2, x1: 1 },
            ],
            blocks: [{ base: 0, height: 500, walls: [{ outer: square }] }],
          },
        },
      ],
    })!;
    const p = b.sections[0]!;
    if (p.type !== 'plan') throw new Error();
    const m = p.model3d!;
    expect(m.floors.map((f) => f.id)).toEqual(['g']);
    expect(m.floors[0]!.walls[0]!.holes).toHaveLength(1);
    expect(m.roof).toHaveLength(1);
    expect(m.stairs).toEqual([{ x0: 1, x1: 2, y0: 0, y1: 3, base: 0, height: 3, steps: 40 }]);
    expect(m.blocks[0]!.height).toBe(3);
  });
});

describe('board list items that take clicks', () => {
  it('keeps a valid id and known actions, drops the rest', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'list',
          title: 'L',
          items: [
            {
              text: 'Türen ölen',
              id: 'plan:tueren',
              actions: ['done', 'comment', 'explode', 'done'],
              done: '2026-10-16 08:20',
              acked: 'gestern',
              snoozed: '2026-11-01',
              comments: [{ text: 'mit Graphit', at: '2026-10-16 10:00' }, { text: '' }],
            },
            { text: 'kein Knopf', id: '<script>', actions: ['done'] },
            { text: 'ohne Aktionen', id: 'plan:x' },
            { text: 'mit Erklärung', info: 'Beide folgen der Sonne.' },
            { text: 'leere Erklärung', info: '' },
          ],
        },
      ],
    });
    const items = (b!.sections[0] as unknown as { items: Record<string, unknown>[] }).items;
    expect(items[0]).toEqual({
      text: 'Türen ölen',
      id: 'plan:tueren',
      actions: ['done', 'comment'],
      done: '2026-10-16 08:20',
      snoozed: '2026-11-01',
      comments: [{ text: 'mit Graphit', at: '2026-10-16 10:00' }],
    });
    expect(items[1]).toEqual({ text: 'kein Knopf' });
    expect(items[2]).toEqual({ text: 'ohne Aktionen' });
    expect(items[3]).toEqual({ text: 'mit Erklärung', info: 'Beide folgen der Sonne.' });
    expect(items[4]).toEqual({ text: 'leere Erklärung' });
  });
});

describe('board tables', () => {
  it('keeps a column phone flag and a row note, drops wrong types', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'table',
          title: 'T',
          columns: [
            { key: 'a', label: 'A' },
            { key: 'n', label: 'Daten', align: 'right', phone: true },
            { key: 'x', label: 'X', phone: 'ja' },
          ],
          rows: [
            { cells: { a: '1', n: '95 Std.' }, note: 'unklar' },
            { cells: { a: '2' }, note: 3 },
          ],
        },
      ],
    });
    const t = b!.sections[0] as unknown as { columns: unknown[]; rows: Record<string, unknown>[] };
    expect(t.columns).toEqual([
      { key: 'a', label: 'A' },
      { key: 'n', label: 'Daten', align: 'right', phone: true },
      { key: 'x', label: 'X' },
    ]);
    expect(t.rows[0]).toEqual({ cells: { a: '1', n: '95 Std.', x: '' }, note: 'unklar' });
    expect(t.rows[1]).toEqual({ cells: { a: '2', n: '', x: '' }, note: '3' });
  });
});

describe('board time spans per group', () => {
  it('keeps a group name and up to 4 ranges with own data, drops broken ones', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'series',
          title: 'T',
          unit: '°C',
          x: [1, 2],
          lines: [{ label: 'a', values: [1, 2], color: 'sun' }],
          group: 'server',
          ranges: [
            { id: '24h', label: '24 h', x: [1, 2], lines: [{ label: 'a', values: [1, 2] }] },
            { id: '24h', label: 'twice', x: [1], lines: [] },
            { id: '7d', label: '7 Tage', x: ['x'], lines: [] },
            { id: '30d', x: [5, 6, 7], lines: [{ label: 'a', values: [1, null, 3, 4] }] },
          ],
        },
        {
          type: 'bars',
          title: 'B',
          unit: 'mm',
          labels: ['a'],
          values: [1],
          group: 'Bad Group',
          ranges: [{ id: '7d', label: '7 Tage', labels: ['a', 'b'], values: [1, 2, 3] }],
        },
      ],
    })!;
    const s = b.sections[0] as unknown as {
      group: string;
      ranges: { id: string; label: string; x: number[]; lines: { values: unknown[] }[] }[];
    };
    expect(s.group).toBe('server');
    // at most 4 ranges are read; broken and repeated ones are dropped
    expect(s.ranges.map((r) => [r.id, r.label])).toEqual([
      ['24h', '24 h'],
      ['30d', '30d'],
    ]);
    expect(s.ranges[1]!.lines[0]!.values).toEqual([1, null, 3]);
    const bars = b.sections[1] as unknown as { group?: string; ranges: { values: unknown[] }[] };
    expect(bars.group).toBeUndefined();
    expect(bars.ranges[0]!.values).toEqual([1, 2]);
  });
});

describe('board calculator (slider + button)', () => {
  it('keeps a sensible range, clamps the value, drops broken ones', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'calc',
          title: 'Anstecken um',
          label: 'Anstecken um',
          min: 960,
          max: 2040,
          step: 15,
          value: 5000,
          format: 'clock',
          button: 'Rechnen',
        },
        { type: 'calc', title: 'leer', min: 5, max: 5 },
        { type: 'calc', title: 'zu fein', min: 0, max: 100_000, step: 1 },
      ],
    })!;
    expect(b.sections).toHaveLength(1);
    expect(b.sections[0]).toMatchObject({ type: 'calc', value: 2040, format: 'clock', step: 15 });
    expect(sanitizeCalcResult({ sections: [{ type: 'calc', min: 0, max: 1 }] })).toEqual([]);
    const d = sanitizeBoard({
      sections: [
        { type: 'calc', min: 900, max: 1425, step: 15, format: 'clock', days: 9 },
        { type: 'calc', min: 900, max: 2040, step: 15, format: 'clock', days: 7 },
        { type: 'calc', min: 0, max: 10, format: 'number', days: 7 },
      ],
    })!;
    expect(d.sections.map((x) => (x.type === 'calc' ? (x.days ?? null) : 'x'))).toEqual([
      7,
      null,
      null,
    ]);
    expect(sanitizeCalcResult('x')).toBeNull();
  });
});

describe('board section slots (placement on an embedding page)', () => {
  it('keeps top, plan and home, drops anything else', () => {
    const b = sanitizeBoard({
      sections: [
        { type: 'text', title: 'a', text: 'x', slot: 'top' },
        { type: 'text', title: 'b', text: 'x', slot: 'plan' },
        { type: 'text', title: 'c', text: 'x', slot: 'side' },
        { type: 'tiles', title: 'd', tiles: [{ label: 'Wasser', value: '12' }], slot: 'home' },
      ],
    })!;
    expect(b.sections.map((x) => x.slot ?? null)).toEqual(['top', 'plan', null, 'home']);
  });

  it('keeps the start-page word of a tile ("home"), an empty one is none', () => {
    const b = sanitizeBoard({
      sections: [
        {
          type: 'tiles',
          title: 'Jetzt',
          slot: 'home',
          tiles: [
            { label: 'Dicht?', value: 'dicht' },
            { label: 'Heute', value: '88', home: 'Wasser' },
            { label: 'x', value: '1', home: '' },
          ],
        },
      ],
    })!;
    const tiles = (b.sections[0] as { tiles: { home?: string }[] }).tiles;
    expect(tiles.map((x) => x.home ?? null)).toEqual([null, 'Wasser', null]);
  });

  it('keeps up to 100 bars: the quarter hours of a day', () => {
    const labels = Array.from({ length: 120 }, (_, i) => String(i));
    const s = sanitizeBoard({
      sections: [{ type: 'bars', title: 'T', unit: 'l', labels, values: labels.map(() => 1) }],
    })!.sections[0] as { labels: string[]; values: number[] };
    expect([s.labels.length, s.values.length]).toEqual([100, 100]);
  });

  it('keeps the mean of bars only as a number from 0 on', () => {
    const bars = (mean: unknown) =>
      sanitizeBoard({
        sections: [{ type: 'bars', title: 'T', unit: 'l', labels: ['a'], values: [1], mean }],
      })!.sections[0] as { mean?: number };
    expect(bars(120.5).mean).toBe(120.5);
    expect(bars(-1).mean).toBeUndefined();
    expect(bars('12').mean).toBeUndefined();
    expect(bars(undefined).mean).toBeUndefined();
  });

  it('keeps the running bar (partial) only as an index into the bars, per range too', () => {
    const bars = (partial: unknown, ranges?: unknown) =>
      sanitizeBoard({
        sections: [
          {
            type: 'bars',
            title: 'T',
            unit: 'l',
            labels: ['a', 'b'],
            values: [1, 2],
            partial,
            ranges,
          },
        ],
      })!.sections[0] as {
        partial?: number;
        ranges?: { partial?: number }[];
      };
    expect(bars(1).partial).toBe(1);
    expect(bars(2).partial).toBeUndefined();
    expect(bars(-1).partial).toBeUndefined();
    expect(bars(0.5).partial).toBeUndefined();
    expect(bars('1').partial).toBeUndefined();
    const r = bars(1, [
      { id: 'h', label: 'Heute', labels: ['a', 'b'], values: [1, null], partial: 1 },
      { id: 'g', label: 'Gestern', labels: ['a', 'b'], values: [3, 4] },
    ]).ranges!;
    expect(r[0]!.partial).toBe(1);
    // yesterday has none: the key is there, so it replaces the section's when picked
    expect('partial' in r[1]!).toBe(true);
    expect(r[1]!.partial).toBeUndefined();
  });
});

describe('choice sections', () => {
  const choice = (extra: Record<string, unknown>) =>
    sanitizeBoard({
      sections: [
        {
          type: 'choice',
          title: 'Wie mutig laden?',
          id: 'laden:risiko',
          selected: 'b',
          options: [
            { value: 'a', label: 'A', sub: 'eins' },
            { value: 'b', label: 'B' },
          ],
          ...extra,
        },
      ],
    })!.sections;

  it('keeps a valid choice with its options and the chosen one', () => {
    const [s] = choice({});
    expect(s).toMatchObject({
      type: 'choice',
      id: 'laden:risiko',
      selected: 'b',
      options: [
        { value: 'a', label: 'A', sub: 'eins' },
        { value: 'b', label: 'B' },
      ],
    });
  });

  it('drops bad ids, bad or doubled values and choices with fewer than two options', () => {
    expect(choice({ id: '../x' })).toEqual([]);
    expect(choice({ options: [{ value: 'a', label: 'A' }] })).toEqual([]);
    expect(
      choice({
        options: [
          { value: 'a', label: 'A' },
          { value: 'a', label: 'A2' },
          { value: 'B C', label: 'x' },
        ],
      }),
    ).toEqual([]);
    const [s] = choice({ selected: 'zz' });
    expect(s).toMatchObject({ selected: null });
  });
});

describe('charge timeline sections', () => {
  const row = (v = 1) => new Array(96).fill(v);
  const tl = (extra: Record<string, unknown>) =>
    sanitizeBoard({
      sections: [
        {
          type: 'chargetimeline',
          title: 'Ladefenster',
          days: [
            {
              label: 'Heute',
              startStep: 35,
              startKwh: 4.8,
              pv: [row(), row(2)],
              load: [row(), row()],
            },
          ],
          battery: { kwh: 19.2, reserveKwh: 3, eta: 0.98, kw: 12.5 },
          carNeedKwh: 30,
          powers: [4.3, 7.1, 11.4],
          ...extra,
        },
      ],
    })!.sections;

  it('keeps a valid timeline', () => {
    const [s] = tl({});
    expect(s).toMatchObject({ type: 'chargetimeline', carNeedKwh: 30, powers: [4.3, 7.1, 11.4] });
  });

  it('drops broken rows, too many cases and impossible batteries', () => {
    expect(tl({ days: [{ label: 'x', pv: [row(), [1, 2]], load: [row(), row()] }] })).toEqual([]);
    expect(
      tl({
        days: [{ label: 'x', pv: new Array(41).fill(row()), load: new Array(41).fill(row()) }],
      }),
    ).toEqual([]);
    expect(tl({ battery: { kwh: 10, reserveKwh: 12, eta: 0.9, kw: 5 } })).toEqual([]);
    expect(tl({ days: [{ label: 'x', pv: [row(-1), row()], load: [row(), row()] }] })).toEqual([]);
  });
});

describe('pair sections (compare two values)', () => {
  const pair = (extra: Record<string, unknown>) =>
    sanitizeBoard({
      sections: [
        {
          type: 'pair',
          title: 'Zwei Werte',
          options: [
            { value: 'pv.ac_w', label: 'Solar', group: 'Energie', levels: ['h', 'd', 'x'] },
            { value: 'raum.ist/Büro', label: 'Büro', levels: ['h'] },
            { value: 'raum.ist/Büro', label: 'doppelt' },
            { value: 'a\nb', label: 'Steuerzeichen' },
            { value: '', label: 'leer' },
            { value: 'x'.repeat(201), label: 'zu lang' },
          ],
          levels: [
            { value: 'h', label: 'Stunden' },
            { value: 'd', label: 'Tage' },
            { value: 'Bad Level', label: 'x' },
          ],
          a: 'pv.ac_w',
          b: 'unbekannt',
          level: 'd',
          button: 'Vergleichen',
          ...extra,
        },
      ],
    })!.sections;

  it('keeps sane options, levels and the preselection', () => {
    const [s] = pair({});
    expect(s).toMatchObject({
      type: 'pair',
      a: 'pv.ac_w',
      b: null,
      level: 'd',
      button: 'Vergleichen',
      levels: [
        { value: 'h', label: 'Stunden' },
        { value: 'd', label: 'Tage' },
      ],
      options: [
        { value: 'pv.ac_w', label: 'Solar', group: 'Energie', levels: ['h', 'd'] },
        { value: 'raum.ist/Büro', label: 'Büro', levels: ['h'] },
      ],
    });
  });

  it('drops a picker without two options or levels, and never inside a calculation answer', () => {
    expect(pair({ options: [{ value: 'a', label: 'A' }] })).toEqual([]);
    expect(pair({ levels: [] })).toEqual([]);
    expect(pair({ level: 'zz' })[0]).toMatchObject({ level: 'h' });
    expect(
      sanitizeCalcResult({
        sections: [
          {
            type: 'pair',
            title: 'x',
            options: [{ value: 'a' }, { value: 'b' }],
            levels: [{ value: 'h' }],
          },
          { type: 'text', title: 'T', text: 'ok' },
        ],
      })!.map((x) => x.type),
    ).toEqual(['text']);
  });
});

describe('area picker sections (zones)', () => {
  const floor = {
    id: 'EG',
    name: 'EG',
    box: [0, 0, 10, 8],
    walls: [],
    rooms: [
      {
        id: 'a',
        name: 'A',
        polygon: [
          [0, 0],
          [5, 0],
          [5, 5],
        ],
        label: [2, 2],
      },
    ],
  };
  const zones = (extra: Record<string, unknown>) =>
    sanitizeBoard({
      sections: [
        {
          type: 'zones',
          title: 'Neuer Bereich',
          id: 'zone:v50',
          floor,
          modes: [{ value: 'saugen', label: 'Saugen' }],
          ...extra,
        },
      ],
    })!.sections[0];

  it('keeps floor, areas with sorted corners, blocked parts and modes', () => {
    const s = zones({
      zones: [
        { id: 'tisch', name: 'Tisch', rect: [3, 4, 1, 2], own: true, mode: 'saugen' },
        { id: 'tisch', name: 'doppelt', rect: [1, 1, 2, 2] },
        { id: 'Bad Id', name: 'x', rect: [1, 1, 2, 2] },
        { id: 'flach', name: 'x', rect: [1, 1, 1, 2] },
        { id: 'zahl', name: 'x', rect: [1, 1, '2', 2] },
        {
          id: 'zwei',
          name: 'Zwei',
          rects: [
            [1, 1, 2, 2],
            [4, 4, 3, 3],
          ],
        },
        {
          id: 'halb',
          name: 'x',
          rects: [
            [1, 1, 2, 2],
            [1, 1, 1, 2],
          ],
        },
      ],
      blocked: [
        [6, 5, 10, 8],
        [1, 2],
      ],
    });
    expect(s).toMatchObject({
      type: 'zones',
      id: 'zone:v50',
      zones: [
        { id: 'tisch', name: 'Tisch', rects: [[1, 2, 3, 4]], own: true, mode: 'saugen' },
        {
          id: 'zwei',
          name: 'Zwei',
          rects: [
            [1, 1, 2, 2],
            [3, 3, 4, 4],
          ],
        },
      ],
      blocked: [[6, 5, 10, 8]],
      modes: [{ value: 'saugen', label: 'Saugen' }],
    });
    expect((s as { floor: { rooms: unknown[] } }).floor.rooms).toHaveLength(1);
  });

  it('drops a picker without id, rooms or modes, and never passes one on in a calculation', () => {
    expect(zones({ id: 'nope' })).toBeUndefined();
    expect(zones({ modes: [] })).toBeUndefined();
    expect(zones({ floor: { ...floor, rooms: [] } })).toBeUndefined();
    expect(
      sanitizeCalcResult({
        sections: [{ type: 'zones', title: 'x', id: 'zone:a', floor, modes: [{ value: 'a' }] }],
      }),
    ).toEqual([]);
  });
});

describe('sketch section', () => {
  const panel = {
    name: 'Schuppen',
    box: [-1, -1, 9, 7],
    lines: [
      {
        kind: 'wall',
        points: [
          [0, 0],
          [0, 3],
          [8, 3],
        ],
      },
      {
        kind: 'bogus',
        points: [
          [0, 0],
          [1, 1],
        ],
      },
      { kind: 'floor', points: [[0, 0]] },
    ],
    labels: [
      { x: 4, y: 3.5, text: 'Boden' },
      { x: 'a', y: 1, text: 'weg' },
    ],
    pins: [
      { x: 6, y: 1, label: 'Keller', value: '3,1 °C · 70 %', color: 'climate', side: 'l' },
      { x: 4, y: 5, label: 'Dach', value: '–', color: 'nope', state: 'look' },
      { x: null, y: 1, label: 'ohne Ort' },
    ],
  };
  const sk = (s: object) =>
    sanitizeBoard({ sections: [{ type: 'sketch', title: 'S', ...s }] })!.sections;

  it('keeps geometry, labels and pins, drops the broken ones', () => {
    const [s] = sk({ panels: [panel], left: 'Ost', right: 'West' });
    expect(s).toMatchObject({ type: 'sketch', left: 'Ost', right: 'West' });
    const p = (
      s as {
        panels: {
          lines: unknown[];
          labels: unknown[];
          pins: { color: string; side: string; state?: string }[];
        }[];
      }
    ).panels[0]!;
    expect(p.lines).toEqual([
      {
        kind: 'wall',
        points: [
          [0, 0],
          [0, 3],
          [8, 3],
        ],
      },
      {
        kind: 'wall',
        points: [
          [0, 0],
          [1, 1],
        ],
      },
    ]);
    expect(p.labels).toEqual([{ x: 4, y: 3.5, text: 'Boden' }]);
    expect(p.pins.map((q) => [q.color, q.side, q.state])).toEqual([
      ['climate', 'l', undefined],
      ['climate', 'r', 'look'],
    ]);
  });

  it('drops a panel with a broken box and a sketch without panels', () => {
    expect(sk({ panels: [{ ...panel, box: [5, 0, 1, 3] }] })).toEqual([]);
    expect(sk({ panels: [] })).toEqual([]);
  });
});

describe('program sections (programs)', () => {
  const base = {
    type: 'programs',
    title: 'Programme',
    id: 'prog:v50',
    modes: [
      { value: 'saugen', label: 'Saugen' },
      { value: 'wischen', label: 'Wischen' },
      { value: 'saugen', label: 'doppelt' },
    ],
    powers: [
      { value: 'roboter', label: 'Wie am Roboter' },
      { value: 'stark', label: 'Stark' },
    ],
    passes: 3,
    rooms: [
      { value: '1', label: 'Flur' },
      { value: '8', label: 'Küche' },
    ],
  };
  const pr = (extra: Record<string, unknown>) =>
    sanitizeBoard({ updated: 1, sections: [{ ...base, ...extra }] })!.sections[0];

  it('keeps programs with known words and only offered rooms', () => {
    const s = pr({
      programs: [
        {
          id: 'kochen',
          name: 'Kochen',
          summary: 'Saugen · stark · 2×',
          mode: 'saugen',
          power: 'stark',
          passes: 2,
          rooms: ['8', '99'],
          changed: true,
        },
        {
          id: 'eg',
          name: 'EG',
          mode: 'turbo',
          power: 'x',
          passes: 7,
          rooms: ['1', '8'],
          all: true,
        },
        { id: 'kochen', name: 'doppelt' },
        { id: 'A B', name: 'kaputt' },
      ],
    });
    expect(s).toMatchObject({ type: 'programs', id: 'prog:v50', passes: 3 });
    if (s?.type !== 'programs') throw new Error('type');
    expect(s.modes.map((m) => m.value)).toEqual(['saugen', 'wischen']);
    expect(s.programs).toEqual([
      {
        id: 'kochen',
        name: 'Kochen',
        summary: 'Saugen · stark · 2×',
        mode: 'saugen',
        power: 'stark',
        passes: 2,
        rooms: ['8'],
        changed: true,
      },
      {
        id: 'eg',
        name: 'EG',
        summary: '',
        mode: null,
        power: 'roboter',
        passes: 1,
        rooms: ['1', '8'],
        all: true,
      },
    ]);
  });

  it('drops a section without id, modes or programs', () => {
    const p = [{ id: 'a', name: 'A', mode: 'saugen', power: 'stark', passes: 1 }];
    expect(pr({ programs: p, id: 'nope' })).toBeUndefined();
    expect(pr({ programs: p, modes: [] })).toBeUndefined();
    expect(pr({ programs: [] })).toBeUndefined();
  });
});
