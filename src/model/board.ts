/**
 * Board: a page whose content a house service supplies (mapping.boards), shown
 * with VibeDash's own blocks. The service answers one JSON object in this
 * shape; the server checks and trims it (sanitizeBoard) before the page sees
 * it, so a broken or hostile answer can neither break the page nor inject
 * markup (everything is shown as text).
 *
 * {
 *   "updated": 1792072800000,               // ms, optional
 *   "sections": [
 *     { "type": "tiles", "title": "…", "tiles": [
 *         { "label": "Akku", "value": "92", "unit": "%", "sub": "…", "state": "ok",
 *           "icon": "battery", "approx": false, "spark": [1,2,3], "color": "battery",
 *           "sparkFrom": ms, "sparkTo": ms,   // optional: time of the first / last spark value
 *           "info": { "what": "…", "source": "…" } } ] },
 *     { "type": "series", "title": "…", "unit": "kW", "x": [ms…],
 *       "lines": [ { "label": "…", "values": [1,null,2], "color": "sun", "dashed": false } ] },
 *     { "type": "bars", "title": "…", "unit": "kWh", "labels": ["Mo", …], "values": [1, null, …], "color": "home" },
 *     { "type": "table", "title": "…", "columns": [ { "key": "a", "label": "A", "align": "right", "phone": true } ],
 *       "rows": [ { "cells": { "a": "1" }, "state": "look", "note": "…" } ] },
 *       (on the phone columns from the fourth on are hidden unless "phone": true; "note": a short muted line
 *        under the first cell; optional graphic column: "chart": { "kind": "bar" | "dot", "label": "…", "unit": "…",
 *        "min": 0, "max": 100, "color": "home", "col": "<key of the column it shows, hidden on the phone>" } with per row "chart": { "value": 1.2, "err": 0.3, "part": 0.4,
 *        "faint": true } – one shared scale with a zero line, null = empty, faint = not measurable)
 *     { "type": "list", "title": "…", "items": [ { "text": "…", "meta": "…", "state": "act", "info": "…" } ] },
 *     { "type": "accuracy", "title": "…", "models": [ { "label": "…", "pct": 82, "n": 31,
 *         "history": [80, 82], "note": "…", "collecting": { "have": 12, "need": 30 },
 *         "details": [ { "label": "Daten seit", "value": "1.9." } ] } ] },
 *     { "type": "text", "title": "…", "text": "…" },
 *     { "type": "calc", "title": "…", "label": "…", "min": 960, "max": 1425, "step": 15,
 *       "value": 960, "format": "clock", "days": 7, "button": "…" }
 *   ]
 * }
 * "calc" (only if the board has a calcUrl in the mapping): a slider and a button. The
 * button sends the slider value to POST /api/board/<id>/calc; the house service answers
 * { "sections": [ … ] } with ordinary sections (no "calc"), shown right below. Only a
 * calculation – it must not change anything. format "clock": minutes from today 0:00
 * (local), from 1440 on tomorrow; "number": the value itself with "unit". With "days"
 * (clock only, 2–7): weekday buttons side by side, today first and chosen; the slider is
 * the time of day (today from "min", other days from 0:00 up to "max" < 1440) and the
 * value sent is day × 1440 + minutes.
 * "choice" (only if the board takes actions): a few options side by side, one chosen –
 *   { "type": "choice", "title": "…", "id": "<kind>:<key>", "selected": "a",
 *     "options": [ { "value": "a", "label": "…", "sub": "…" }, … ] } (2–5 options, value a-z0-9_-).
 *   A tap sends POST /api/board/<id>/action { item: id, action: "choose", value }; the service
 *   stores the choice and shows it on the next load. A setting for the house's own logic (e.g. how
 *   cautious a charge plan is) – never a direct switch.
 * "pair" (only if the board takes calculations): pick two of many values and compare them –
 *   { "type": "pair", "title": "…", "options": [ { "value": "<id>", "label": "…", "group": "…", "levels": ["h", "d"] } ],
 *     "levels": [ { "value": "h", "label": "Stunden" }, … ], "a": "<id>", "b": "<id>", "level": "h", "button": "…" }
 *   (2–800 options, value up to 200 printable characters, 1–3 levels). The button sends POST /api/board/<id>/calc
 *   { pair: { a, b, level } }; the answer is ordinary sections, as for "calc". Only a calculation.
 * "zones" (only if the board takes actions): draw a rectangle on one floor of the plan and name it –
 *   { "type": "zones", "title": "…", "id": "zone:<key>", "floor": { id, name, box, walls, rooms } (as in "plan"),
 *     "zones": [ { "id": "a", "name": "…", "rects": [[x0, y0, x1, y1], …], "own": true, "mode": "a" } ],
 *     "blocked": [[x0, y0, x1, y1]], "modes": [ { "value": "a", "label": "…" } ] }
 *   (at most 40 zones, 10 blocked parts, 1–4 modes). Saving sends POST /api/board/<id>/action { item: id,
 *   action: "zone", zone: { name, rects (1–5), mode } }; "own" zones can be changed ({ zone: { …, replace: id } }) or removed ({ zone: { remove: id } }).
 *   Blocked parts are shown hatched and cannot be drawn on. Only stores the area for the house.
 * "chargetimeline": charge windows to try on the house's weather cases (shown only, switches nothing) –
 *   { "type": "chargetimeline", "title": "…", "days": [ { "label": "Heute", "startStep": 35, "startKwh": 4.8,
 *     "pv": [[96 kW values] × cases], "load": [[96] × cases] } ], "battery": { "kwh", "reserveKwh", "eta", "kw" },
 *     "carNeedKwh": 30, "powers": [4.3, 7.1, 11.4] } – 15-minute steps from 0:00, at most 2 days and 40 cases.
 * Every section may carry "note" (one line under it), "info" ({ what, source } behind ⓘ), "link"
 * ({ label, url } – a button that opens the house's own tool in a new window; http(s) only), and
 * "slot": "top" | "plan" – where a page that embeds the board (the charging page, mapping
 * boards[].onPage) puts it: above its own content, after its plan; without slot at the end.
 * "slot": "home" on a "tiles" section (mapping boards[].home = true): the start page shows its
 * first tile next to its own (or the tile with "home": the word it carries there); a tap there opens
 * the board. The board page shows it first as usual.
 * "bars" may carry "mean" (a number ≥ 0): a dashed line across the bars, e.g. the 30-day mean, and
 * "partial" (an index, also per range): the running day / hour / quarter, drawn lighter, "bis jetzt"
 * in the lens; empty bars after it read "noch nicht".
 */
export type BoardColor =
  'sun' | 'battery' | 'home' | 'grid' | 'import' | 'feed' | 'climate' | 'muted';
export type BoardState = 'ok' | 'look' | 'act' | 'open';

/** An item the user can act on: "<kind>:<key>", chosen by the house service. */
export const ITEM_ID = /^[a-z]{1,16}:[A-Za-z0-9_.-]{1,64}$/;
export type ItemAction = 'done' | 'ack' | 'comment' | 'delete' | 'undo' | 'snooze';
export const ITEM_ACTIONS: ItemAction[] = ['done', 'ack', 'comment', 'delete', 'undo', 'snooze'];
export interface BoardListItem {
  text: string;
  meta?: string;
  state?: BoardState;
  /** one or two sentences behind an ⓘ on the line (e.g. why two values move together) */
  info?: string;
  /** with id and actions the item gets buttons (only if the board takes actions) */
  id?: string;
  actions?: ItemAction[];
  /** when it was marked done ("YYYY-MM-DD" or "YYYY-MM-DD HH:MM") / acknowledged (date) */
  done?: string;
  acked?: string;
  /** put off until this date (YYYY-MM-DD) with "later" */
  snoozed?: string;
  comments?: { text: string; at: string }[];
}

export interface BoardInfo {
  what: string;
  source: string;
}
interface Base {
  title: string;
  note?: string;
  info?: BoardInfo;
  link?: { label: string; url: string };
  /** home: the start page shows the section's first tile (mapping boards[].home); a tap opens the board */
  slot?: 'top' | 'plan' | 'home';
  /** second level: shown only after "more details" at the end of the board (Audit05: short first level) */
  more?: boolean;
}
export interface SeriesLine {
  label: string;
  values: (number | null)[];
  color: BoardColor;
  dashed: boolean;
}
/**
 * Sections with the same "group" share one time-span switch (shown above the
 * first of them); each brings its own "ranges" with matching ids.
 */
interface Grouped {
  group?: string;
}

export interface BoardTile {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  state?: BoardState;
  icon?: string;
  approx?: boolean;
  spark?: (number | null)[];
  /** time (ms) of the first and the last spark value: the enlarged tile shows a time axis */
  sparkFrom?: number;
  sparkTo?: number;
  color?: BoardColor;
  info?: BoardInfo;
  /** this tile stands on the start page (slot "home"), under this word instead of its label */
  home?: string;
}
export type BoardSection =
  | (Base & { type: 'tiles'; tiles: BoardTile[] })
  | (Base &
      Grouped & {
        type: 'series';
        unit: string;
        x: number[];
        lines: SeriesLine[];
        /** the same chart for other time spans; a switch above the group picks one */
        ranges?: { id: string; label: string; x: number[]; lines: SeriesLine[] }[];
      })
  | (Base &
      Grouped & {
        type: 'bars';
        unit: string;
        labels: string[];
        values: (number | null)[];
        color: BoardColor;
        /** optional mean, drawn as a dashed line across the bars (same unit) */
        mean?: number;
        /** index of the running day (hour, quarter): drawn lighter, the lens says "bis jetzt" */
        partial?: number | undefined;
        ranges?: {
          id: string;
          label: string;
          labels: string[];
          values: (number | null)[];
          partial?: number | undefined;
        }[];
      })
  | (Base & {
      type: 'table';
      columns: { key: string; label: string; align?: 'right'; phone?: boolean }[];
      rows: {
        cells: Record<string, string>;
        state?: BoardState;
        note?: string;
        chart?: TableChartCell;
      }[];
      /** a graphic column: per row a bar or a dot with error bar on one shared scale (G-04) */
      chart?: TableChart;
    })
  | (Base & { type: 'list'; items: BoardListItem[] })
  | (Base & {
      type: 'accuracy';
      models: {
        label: string;
        pct: number | null;
        n: number;
        history: (number | null)[];
        note?: string;
        collecting?: { have: number; need: number };
        details?: { label: string; value: string }[];
      }[];
    })
  | (Base & { type: 'text'; text: string })
  | (Base & BoardCalc)
  | (Base & BoardChoice)
  | (Base & BoardZones)
  | (Base & BoardPrograms)
  | (Base & BoardPair)
  | (Base & BoardChargeTimeline)
  | (Base & BoardPlan)
  | (Base & BoardSketch);

/**
 * A hand-drawn looking sketch (section "sketch"): one or more panels, each a side
 * view in metres (y up) with lines (walls, roof, floors, rooms) and short labels;
 * pins with a value at a position. Geometry comes from the house's config.
 */
export interface BoardSketch {
  type: 'sketch';
  panels: {
    name: string;
    box: [number, number, number, number];
    lines: { points: [number, number][]; kind: 'wall' | 'floor' | 'ground' | 'room' }[];
    labels: { x: number; y: number; text: string }[];
    pins: {
      x: number;
      y: number;
      label: string;
      value: string;
      sub?: string;
      color: BoardColor;
      side: 'l' | 'r';
      state?: BoardState;
    }[];
  }[];
  left?: string;
  right?: string;
}

export interface BoardChargeTimeline {
  type: 'chargetimeline';
  days: { label: string; startStep: number; startKwh: number; pv: number[][]; load: number[][] }[];
  battery: { kwh: number; reserveKwh: number; eta: number; kw: number };
  carNeedKwh: number;
  powers: number[];
}

export interface BoardChoice {
  type: 'choice';
  /** item id the choice is sent with ("<kind>:<key>") */
  id: string;
  /** disabled: shown but not selectable (e.g. the automatic while it is still locked) */
  options: { value: string; label: string; sub?: string; disabled?: boolean }[];
  selected: string | null;
}

export type PlanFloor = BoardPlan['floors'][number];
export type ZoneRect = [number, number, number, number];
export interface BoardZones {
  type: 'zones';
  id: string;
  floor: PlanFloor;
  /** 1–5 rectangles per area (an older single "rect" counts as one) */
  zones: { id: string; name: string; rects: ZoneRect[]; own?: boolean; mode?: string }[];
  blocked: ZoneRect[];
  modes: { value: string; label: string }[];
}

/**
 * Programs of a robot or device (section "programs"): each one can be changed – how it
 * works (mode), how strong (power), how often (passes) and, where offered, which rooms.
 * "changed": differs from the house's setup (can be reset); "own": made in VibeDash.
 */
export interface BoardPrograms {
  type: 'programs';
  id: string;
  programs: {
    id: string;
    name: string;
    summary: string;
    mode: string | null;
    power: string;
    passes: number;
    rooms?: string[];
    all?: boolean;
    changed?: boolean;
    own?: boolean;
  }[];
  modes: { value: string; label: string }[];
  powers: { value: string; label: string }[];
  /** most passes (1 = no choice) */
  passes: number;
  rooms: { value: string; label: string }[];
}

export interface BoardPair {
  type: 'pair';
  /** grouped in the picker by "group"; "levels": the resolutions this value exists in (empty = all) */
  options: { value: string; label: string; group?: string; levels?: string[] }[];
  levels: { value: string; label: string }[];
  a: string | null;
  b: string | null;
  level: string;
  button: string;
}

export interface BoardCalc {
  type: 'calc';
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: 'clock' | 'number';
  unit?: string;
  /** weekday buttons (today first), see above */
  days?: number;
  button: string;
}

/**
 * A floor plan with live values per room (section type "plan"). Coordinates in
 * plan units (e.g. metres); `box` is the visible area [x0, y0, x1, y1].
 *   floors:   [{ id, name, box, walls: [[[x,y],…],…], rooms: [{ id, name, kind, polygon, label }] }]
 *   views:    [{ id, label, kind, unit, values: { roomId: number|null }, texts?: { roomId: "23,1°" } }]
 *             kind: temp (°C) · humidity (%) · valve (%) · light (1 on / 0 off) · presence (minutes
 *             since the last motion; null = none recently)
 *   details:  { roomId: [{ label, value }] } – shown when a room is tapped
 *   timeline: { start, stepMs, steps, light?: { roomId: [0|1 …] }, presence?: { roomId: [0|1 …] } }
 *             today in steps, for the replay slider
 *   link:     { label, url } – e.g. a 3D view of the house
 */
export type PlanViewKind = 'temp' | 'humidity' | 'valve' | 'light' | 'presence';
export type PlanRoomKind = 'room' | 'outside' | 'void' | 'stairs';
export interface BoardPlan {
  type: 'plan';
  floors: {
    id: string;
    name: string;
    box: [number, number, number, number];
    walls: [number, number][][];
    rooms: {
      id: string;
      name: string;
      kind: PlanRoomKind;
      polygon: [number, number][];
      label: [number, number];
    }[];
  }[];
  views: {
    id: string;
    label: string;
    kind: PlanViewKind;
    unit: string;
    values: Record<string, number | null>;
    texts: Record<string, string>;
  }[];
  details: Record<string, { label: string; value: string }[]>;
  timeline?: {
    start: number;
    stepMs: number;
    steps: number;
    light: Record<string, number[]>;
    presence: Record<string, number[]>;
  };
  link?: { label: string; url: string };
  /**
   * Optional solid model for a 3D view, same coordinates as the plan, z in
   * metres up: per floor the wall mass (outline minus the rooms), its base
   * and height; roof faces (polygons of [x, y, z]); stairs; extra blocks
   * (e.g. a barn). Floors are matched to the plan's floors by id.
   */
  model3d?: {
    floors: { id: string; base: number; height: number; walls: Solid[] }[];
    roof: [number, number, number][][];
    stairs: {
      x0: number;
      x1: number;
      y0: number;
      y1: number;
      base: number;
      height: number;
      steps: number;
    }[];
    blocks: { base: number; height: number; walls: Solid[] }[];
  };
}
export interface Solid {
  outer: [number, number][];
  holes: [number, number][][];
}

export interface Board {
  updated: number | null;
  sections: BoardSection[];
}

const COLORS: BoardColor[] = [
  'sun',
  'battery',
  'home',
  'grid',
  'import',
  'feed',
  'climate',
  'muted',
];
const STATES: BoardState[] = ['ok', 'look', 'act', 'open'];

type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
/** Text only, control characters become spaces, at most `max` characters. */
const text = (v: unknown, max = 200): string =>
  Array.from(typeof v === 'string' || typeof v === 'number' ? String(v) : '', (ch) => {
    const c = ch.charCodeAt(0);
    return c < 32 || c === 127 ? ' ' : ch;
  })
    .join('')
    .slice(0, max);
const opt = (v: unknown, max = 200): string | undefined => {
  const s = text(v, max);
  return s ? s : undefined;
};
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
/** "group": a short name shared by sections that switch their time span together. */
const grouped = (s: O): { group?: string } =>
  typeof s.group === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(s.group) ? { group: s.group } : {};
/** up to 4 time spans, each with an id, a short label and its own data */
function ranged<T>(s: O, one: (r: O) => T | null): ({ id: string; label: string } & T)[] {
  const out: ({ id: string; label: string } & T)[] = [];
  for (const r of list(s.ranges, 4)) {
    if (!isObj(r) || typeof r.id !== 'string' || !/^[a-z0-9_-]{1,16}$/.test(r.id)) continue;
    if (out.some((o) => o.id === r.id)) continue;
    const d = one(r);
    if (d) out.push({ id: r.id, label: text(r.label, 16) || r.id, ...d });
  }
  return out;
}
const color = (v: unknown, fallback: BoardColor = 'muted'): BoardColor =>
  COLORS.includes(v as BoardColor) ? (v as BoardColor) : fallback;
const state = (v: unknown): BoardState | undefined =>
  STATES.includes(v as BoardState) ? (v as BoardState) : undefined;
const info = (v: unknown): BoardInfo | undefined =>
  isObj(v) && (v.what || v.source)
    ? { what: text(v.what, 600), source: text(v.source, 600) }
    : undefined;

/** A link to open ({ label, url }), only http(s) addresses; else null. */
function link(v: unknown): { label: string; url: string } | null {
  if (!isObj(v)) return null;
  const url = text(v.url, 300);
  const label = text(v.label, 30);
  return label && /^https?:\/\/\S+$/.test(url) ? { label, url } : null;
}

/**
 * Graphic column of a table (Audit05 I-8, G-04: every table gets a graphic):
 * "bar" = a bar from 0 to the value, "dot" = the value as a dot with ± err.
 * All rows share one scale (min/max, else from the values, always with 0).
 */
export interface TableChart {
  kind: 'bar' | 'dot';
  label: string;
  unit?: string;
  min?: number;
  max?: number;
  color?: BoardColor;
  /** key of the column whose number the graphic shows: that column is left out on the phone */
  col?: string;
}
/** One row's value: null = no value (empty); faint = not measurable (drawn pale); part = share drawn in a second colour. */
export interface TableChartCell {
  value: number | null;
  err?: number;
  part?: number;
  faint?: boolean;
}
/** Largest magnitude a chart value may have – keeps the scale sane. */
const CHART_LIMIT = 1e9;
const chartNum = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && Math.abs(n) <= CHART_LIMIT ? n : null;
};
/** The chart of a table, or undefined when it is not a valid one. */
function tableChart(v: unknown, keys: string[]): TableChart | undefined {
  if (!isObj(v) || (v.kind !== 'bar' && v.kind !== 'dot')) return undefined;
  const min = chartNum(v.min);
  const max = chartNum(v.max);
  return {
    ...(typeof v.col === 'string' && keys.includes(v.col) ? { col: v.col } : {}),
    kind: v.kind,
    label: text(v.label, 40),
    ...(opt(v.unit, 12) ? { unit: opt(v.unit, 12) } : {}),
    ...(min !== null && max !== null && max > min ? { min, max } : {}),
    ...(v.color ? { color: color(v.color) } : {}),
  };
}
/** One row's chart value; err > 0, part between 0 and the value (same sign). */
function chartCell(v: unknown): TableChartCell | undefined {
  if (!isObj(v)) return undefined;
  const value = chartNum(v.value);
  const err = chartNum(v.err);
  const part = chartNum(v.part);
  return {
    value,
    ...(value !== null && err !== null && err > 0 ? { err } : {}),
    ...(value !== null && part !== null && part * value >= 0
      ? { part: Math.abs(part) > Math.abs(value) ? value : part }
      : {}),
    ...(v.faint === true ? { faint: true } : {}),
  };
}

/** Check and trim a service's answer; null when it is not a board at all. */
export function sanitizeBoard(raw: unknown): Board | null {
  if (!isObj(raw) || !Array.isArray(raw.sections)) return null;
  const sections: BoardSection[] = [];
  for (const s of list(raw.sections, 40)) {
    if (!isObj(s)) continue;
    const base = {
      title: text(s.title, 80),
      ...(opt(s.note, 400) ? { note: opt(s.note, 400) } : {}),
      ...(info(s.info) ? { info: info(s.info) } : {}),
      ...(link(s.link) ? { link: link(s.link)! } : {}),
      ...(s.slot === 'top' || s.slot === 'plan' || s.slot === 'home'
        ? { slot: s.slot as 'top' | 'plan' | 'home' }
        : {}),
      ...(s.more === true ? { more: true } : {}),
    };
    switch (s.type) {
      case 'tiles':
        sections.push({
          ...base,
          type: 'tiles',
          tiles: list(s.tiles, 12)
            .filter(isObj)
            .map((t) => ({
              label: text(t.label, 40),
              value: text(t.value, 20),
              ...(opt(t.unit, 12) ? { unit: opt(t.unit, 12) } : {}),
              ...(opt(t.sub, 120) ? { sub: opt(t.sub, 120) } : {}),
              ...(state(t.state) ? { state: state(t.state) } : {}),
              ...(opt(t.icon, 20) ? { icon: opt(t.icon, 20) } : {}),
              ...(t.approx === true ? { approx: true } : {}),
              ...(Array.isArray(t.spark) ? { spark: list(t.spark, 300).map(num) } : {}),
              ...(num(t.sparkFrom) !== null &&
              num(t.sparkTo) !== null &&
              num(t.sparkTo)! > num(t.sparkFrom)!
                ? { sparkFrom: num(t.sparkFrom)!, sparkTo: num(t.sparkTo)! }
                : {}),
              ...(t.color ? { color: color(t.color) } : {}),
              ...(info(t.info) ? { info: info(t.info) } : {}),
              ...(opt(t.home, 40) ? { home: opt(t.home, 40) } : {}),
            })),
        });
        break;
      case 'series': {
        const one = (raw: O) => {
          const x = list(raw.x, 2000).map(num);
          if (x.some((v) => v === null)) return null;
          return {
            x: x as number[],
            lines: list(raw.lines, 6)
              .filter(isObj)
              .map((l, i) => ({
                label: text(l.label, 40),
                values: list(l.values, x.length).map(num),
                color: color(l.color, i === 0 ? 'sun' : 'muted'),
                dashed: l.dashed === true,
              })),
          };
        };
        const main = one(s);
        if (!main) break;
        const ranges = ranged(s, (r) => one(r));
        sections.push({
          ...base,
          ...grouped(s),
          type: 'series',
          unit: text(s.unit, 12),
          ...main,
          ...(ranges.length ? { ranges } : {}),
        });
        break;
      }
      case 'bars': {
        const one = (raw: O) => {
          // up to 100: the quarter hours of a day (92–100 on a clock change day)
          const labels = list(raw.labels, 100).map((l) => text(l, 12));
          const values = list(raw.values, labels.length).map(num);
          const p = raw.partial as number;
          // the running day / hour / quarter: a whole index into the bars, else none
          // (always as a key, so a range without one replaces the section's)
          const partial = Number.isInteger(p) && p >= 0 && p < values.length ? p : undefined;
          return { labels, values, partial };
        };
        const ranges = ranged(s, (r) => one(r));
        sections.push({
          ...base,
          ...grouped(s),
          type: 'bars',
          unit: text(s.unit, 12),
          ...one(s),
          color: color(s.color, 'home'),
          ...(num(s.mean) !== null && num(s.mean)! >= 0 ? { mean: num(s.mean)! } : {}),
          ...(ranges.length ? { ranges } : {}),
        });
        break;
      }
      case 'table': {
        const columns = list(s.columns, 12)
          .filter(isObj)
          .map((c) => ({
            key: text(c.key, 30),
            label: text(c.label, 40),
            ...(c.align === 'right' ? { align: 'right' as const } : {}),
            ...(typeof c.phone === 'boolean' ? { phone: c.phone } : {}),
          }))
          .filter((c) => c.key);
        const chart = tableChart(
          s.chart,
          columns.map((c) => c.key),
        );
        const rows = list(s.rows, 500)
          .filter(isObj)
          .map((r) => {
            const cells = isObj(r.cells) ? r.cells : {};
            const cell = chart ? chartCell(r.chart) : undefined;
            return {
              cells: Object.fromEntries(columns.map((c) => [c.key, text(cells[c.key], 200)])),
              ...(state(r.state) ? { state: state(r.state) } : {}),
              ...(opt(r.note, 80) ? { note: opt(r.note, 80) } : {}),
              ...(cell ? { chart: cell } : {}),
            };
          });
        // a chart without a single value would only be an empty column
        const drawn = chart && rows.some((r) => r.chart && r.chart.value !== null);
        sections.push({
          ...base,
          type: 'table',
          columns,
          rows: drawn
            ? rows
            : rows.map((r) => {
                delete r.chart;
                return r;
              }),
          ...(drawn ? { chart } : {}),
        });
        break;
      }
      case 'list':
        sections.push({
          ...base,
          type: 'list',
          items: list(s.items, 100)
            .filter(isObj)
            .map((it) => {
              const id = typeof it.id === 'string' && ITEM_ID.test(it.id) ? it.id : null;
              const actions = id
                ? list(it.actions, 5).filter((a): a is ItemAction =>
                    ITEM_ACTIONS.includes(a as ItemAction),
                  )
                : [];
              const day = (v: unknown) =>
                typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
              const stamp = (v: unknown) =>
                typeof v === 'string' && /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(v) ? v : null;
              const comments = list(it.comments, 5)
                .filter(isObj)
                .map((c) => ({ text: text(c.text, 500), at: text(c.at, 20) }))
                .filter((c) => c.text);
              return {
                text: text(it.text, 400),
                ...(opt(it.meta, 80) ? { meta: opt(it.meta, 80) } : {}),
                ...(opt(it.info, 300) ? { info: opt(it.info, 300) } : {}),
                ...(state(it.state) ? { state: state(it.state) } : {}),
                ...(id && actions.length ? { id, actions: [...new Set(actions)] } : {}),
                ...(stamp(it.done) ? { done: stamp(it.done)! } : {}),
                ...(day(it.acked) ? { acked: day(it.acked)! } : {}),
                ...(day(it.snoozed) ? { snoozed: day(it.snoozed)! } : {}),
                ...(comments.length ? { comments } : {}),
              };
            }),
        });
        break;
      case 'accuracy':
        sections.push({
          ...base,
          type: 'accuracy',
          models: list(s.models, 20)
            .filter(isObj)
            .map((m) => {
              const c = isObj(m.collecting) ? m.collecting : null;
              const have = c ? num(c.have) : null;
              const need = c ? num(c.need) : null;
              return {
                label: text(m.label, 60),
                pct: num(m.pct) === null ? null : Math.max(0, Math.min(100, num(m.pct)!)),
                n: Math.max(0, Math.round(num(m.n) ?? 0)),
                history: list(m.history, 120).map(num),
                ...(opt(m.note, 160) ? { note: opt(m.note, 160) } : {}),
                ...(have !== null && need !== null && need > 0
                  ? { collecting: { have, need } }
                  : {}),
                ...(Array.isArray(m.details)
                  ? {
                      details: list(m.details, 12)
                        .filter(isObj)
                        .map((d) => ({ label: text(d.label, 40), value: text(d.value, 80) })),
                    }
                  : {}),
              };
            }),
        });
        break;
      case 'plan': {
        const plan = sanitizePlan(s);
        if (plan) sections.push({ ...base, ...plan });
        break;
      }
      case 'sketch': {
        const k = sanitizeSketch(s);
        if (k) sections.push({ ...base, ...k });
        break;
      }
      case 'text':
        sections.push({ ...base, type: 'text', text: text(s.text, 3000) });
        break;
      case 'calc': {
        const c = sanitizeCalc(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      case 'chargetimeline': {
        const c = sanitizeTimeline(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      case 'choice': {
        const c = sanitizeChoice(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      case 'zones': {
        const c = sanitizeZones(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      case 'programs': {
        const c = sanitizePrograms(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      case 'pair': {
        const c = sanitizePair(s);
        if (c) sections.push({ ...base, ...c });
        break;
      }
      default:
        break;
    }
  }
  return { updated: num(raw.updated), sections };
}

const CALC_LIMIT = 1_000_000;
/** Check a calculator (slider + button); null without a sensible range. */
function sanitizeCalc(s: O): BoardCalc | null {
  const min = num(s.min);
  const max = num(s.max);
  const step = num(s.step) ?? 1;
  if (min === null || max === null || max <= min || step <= 0) return null;
  if (Math.abs(min) > CALC_LIMIT || Math.abs(max) > CALC_LIMIT || (max - min) / step > 2000)
    return null;
  const v = num(s.value) ?? min;
  const d = num(s.days);
  const days =
    s.format === 'clock' && d !== null && d >= 2 && max < 1440 && min >= 0
      ? Math.min(7, Math.round(d))
      : null;
  return {
    type: 'calc',
    label: text(s.label, 40),
    min,
    max,
    step,
    value: Math.min(max, Math.max(min, v)),
    format: s.format === 'clock' ? 'clock' : 'number',
    ...(opt(s.unit, 12) ? { unit: opt(s.unit, 12) } : {}),
    ...(days ? { days } : {}),
    button: text(s.button, 20) || 'OK',
  };
}

const kwRow = (r: unknown): number[] | null =>
  Array.isArray(r) && r.length === 96 && r.every((v) => typeof v === 'number' && v >= 0 && v <= 200)
    ? (r as number[])
    : null;
/** Check a charge timeline: up to 2 days, 2–40 cases of 96 steps each, sane battery numbers. */
function sanitizeTimeline(s: O): BoardChargeTimeline | null {
  const b = s.battery as O | undefined;
  const kwh = num(b?.kwh);
  const reserve = num(b?.reserveKwh);
  const eta = num(b?.eta);
  const kw = num(b?.kw);
  if (!b || !kwh || kwh <= 0 || kwh > 500 || reserve === null || reserve < 0 || reserve >= kwh)
    return null;
  if (!eta || eta <= 0.5 || eta > 1 || !kw || kw <= 0 || kw > 200) return null;
  if (!Array.isArray(s.days)) return null;
  const days: BoardChargeTimeline['days'] = [];
  for (const d of s.days.slice(0, 2)) {
    if (!d || typeof d !== 'object') continue;
    const x = d as O;
    if (!Array.isArray(x.pv) || !Array.isArray(x.load) || x.pv.length !== x.load.length) continue;
    if (x.pv.length < 2 || x.pv.length > 40) continue;
    const pv = x.pv.map(kwRow);
    const load = x.load.map(kwRow);
    if (pv.some((r) => !r) || load.some((r) => !r)) continue;
    const st = Math.round(num(x.startStep) ?? 0);
    const sk = num(x.startKwh);
    days.push({
      label: text(x.label, 16),
      startStep: Math.max(0, Math.min(95, st)),
      startKwh: sk === null ? reserve : Math.max(0, Math.min(kwh, sk)),
      pv: pv as number[][],
      load: load as number[][],
    });
  }
  if (!days.length) return null;
  const need = num(s.carNeedKwh);
  const powers = Array.isArray(s.powers)
    ? s.powers.filter((p): p is number => typeof p === 'number' && p > 0 && p <= 50).slice(0, 4)
    : [];
  return {
    type: 'chargetimeline',
    days,
    battery: { kwh, reserveKwh: reserve, eta, kw },
    carNeedKwh: need && need > 0 && need <= 200 ? need : 40,
    powers: powers.length ? powers : [3.7, 7.4, 11],
  };
}

const CHOICE_VALUE = /^[a-z0-9_-]{1,32}$/;
/** Check a choice (2–5 options with unique values); null otherwise. */
function sanitizeChoice(s: O): BoardChoice | null {
  const id = typeof s.id === 'string' && ITEM_ID.test(s.id) ? s.id : null;
  if (!id || !Array.isArray(s.options)) return null;
  const options: BoardChoice['options'] = [];
  for (const o of s.options.slice(0, 5)) {
    if (!o || typeof o !== 'object') continue;
    const x = o as O;
    const value = typeof x.value === 'string' && CHOICE_VALUE.test(x.value) ? x.value : null;
    if (!value || options.some((y) => y.value === value)) continue;
    const sub = opt(x.sub, 80);
    options.push({
      value,
      label: text(x.label, 24) || value,
      ...(sub ? { sub } : {}),
      ...(x.disabled === true ? { disabled: true } : {}),
    });
  }
  if (options.length < 2) return null;
  const sel = typeof s.selected === 'string' ? s.selected : null;
  return {
    type: 'choice',
    id,
    options,
    selected: options.some((o) => o.value === sel) ? sel : null,
  };
}

/** A value of a pair picker: printable, no control characters (it goes back to the house as data only). */
// eslint-disable-next-line no-control-regex
const PAIR_VALUE = /^[^\u0000-\u001f\u007f]{1,200}$/;
const LEVEL = /^[a-z0-9_-]{1,16}$/;
/** Check a pair picker (2–800 options, unique values, 1–3 levels); null otherwise. */
function sanitizePair(s: O): BoardPair | null {
  if (!Array.isArray(s.options) || !Array.isArray(s.levels)) return null;
  const levels: BoardPair['levels'] = [];
  for (const l of s.levels.slice(0, 3)) {
    if (!isObj(l) || typeof l.value !== 'string' || !LEVEL.test(l.value)) continue;
    if (levels.some((y) => y.value === l.value)) continue;
    levels.push({ value: l.value, label: text(l.label, 20) || l.value });
  }
  if (!levels.length) return null;
  const known = new Set(levels.map((l) => l.value));
  const seen = new Set<string>();
  const options: BoardPair['options'] = [];
  for (const o of s.options.slice(0, 800)) {
    if (!isObj(o) || typeof o.value !== 'string' || !PAIR_VALUE.test(o.value) || seen.has(o.value))
      continue;
    seen.add(o.value);
    const group = opt(o.group, 40);
    const lv = Array.isArray(o.levels)
      ? o.levels.filter((x): x is string => typeof x === 'string' && known.has(x))
      : [];
    options.push({
      value: o.value,
      label: text(o.label, 80) || o.value.slice(0, 80),
      ...(group ? { group } : {}),
      ...(lv.length ? { levels: lv } : {}),
    });
  }
  if (options.length < 2) return null;
  const pickOpt = (v: unknown) => (typeof v === 'string' && seen.has(v) ? v : null);
  const level = typeof s.level === 'string' && known.has(s.level) ? s.level : levels[0]!.value;
  return {
    type: 'pair',
    options,
    levels,
    a: pickOpt(s.a),
    b: pickOpt(s.b),
    level,
    button: text(s.button, 20) || 'OK',
  };
}

/** A calculator's answer: ordinary sections, at most 8, no calculator inside. */
export function sanitizeCalcResult(raw: unknown): BoardSection[] | null {
  const b = sanitizeBoard(raw);
  return b
    ? b.sections
        .filter(
          (x) =>
            x.type !== 'calc' &&
            x.type !== 'plan' &&
            x.type !== 'choice' &&
            x.type !== 'zones' &&
            x.type !== 'programs' &&
            x.type !== 'pair' &&
            x.type !== 'chargetimeline',
        )
        .slice(0, 8)
    : null;
}

const VIEW_KINDS: PlanViewKind[] = ['temp', 'humidity', 'valve', 'light', 'presence'];
const ROOM_KINDS: PlanRoomKind[] = ['room', 'outside', 'void', 'stairs'];
const LIMIT = 10_000;
const coord = (v: unknown): number | null => {
  const n = num(v);
  return n === null || Math.abs(n) > LIMIT ? null : n;
};
const point = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length < 2) return null;
  const x = coord(v[0]);
  const y = coord(v[1]);
  return x === null || y === null ? null : [x, y];
};
const points = (v: unknown, max: number): [number, number][] =>
  list(v, max)
    .map(point)
    .filter((p): p is [number, number] => p !== null);
const KINDS = ['wall', 'floor', 'ground', 'room'] as const;
function sanitizeSketch(s: O): BoardSketch | null {
  const panels = list(s.panels, 4)
    .filter(isObj)
    .map((p) => {
      const b = list(p.box, 4).map(coord);
      const [x0, y0, x1, y1] = b;
      if (b.length < 4 || x0 == null || y0 == null || x1 == null || y1 == null) return null;
      if (x1 <= x0 || y1 <= y0) return null;
      return {
        name: text(p.name, 30),
        box: [x0, y0, x1, y1] as [number, number, number, number],
        lines: list(p.lines, 60)
          .filter(isObj)
          .map((l) => ({
            points: points(l.points, 60),
            kind: KINDS.includes(l.kind as (typeof KINDS)[number])
              ? (l.kind as (typeof KINDS)[number])
              : 'wall',
          }))
          .filter((l) => l.points.length >= 2),
        labels: list(p.labels, 20)
          .filter(isObj)
          .map((l) => ({ x: coord(l.x), y: coord(l.y), text: text(l.text, 30) }))
          .filter(
            (l): l is { x: number; y: number; text: string } =>
              l.x !== null && l.y !== null && !!l.text,
          ),
        pins: list(p.pins, 24)
          .filter(isObj)
          .map((q) => {
            const x = coord(q.x);
            const y = coord(q.y);
            if (x === null || y === null) return null;
            const st = state(q.state);
            const sub = opt(q.sub, 40);
            return {
              x,
              y,
              label: text(q.label, 30),
              value: text(q.value, 16),
              ...(sub ? { sub } : {}),
              color: color(q.color, 'climate'),
              side: q.side === 'l' ? ('l' as const) : ('r' as const),
              ...(st ? { state: st } : {}),
            };
          })
          .filter((q) => q !== null),
      };
    })
    .filter((p) => p !== null);
  if (!panels.length) return null;
  const left = opt(s.left, 16);
  const right = opt(s.right, 16);
  return { type: 'sketch', panels, ...(left ? { left } : {}), ...(right ? { right } : {}) };
}
const roomMap = <T>(v: unknown, ids: Set<string>, f: (x: unknown) => T): Record<string, T> => {
  if (!isObj(v)) return {};
  const out: Record<string, T> = {};
  for (const [k, x] of Object.entries(v)) if (ids.has(k)) out[k] = f(x);
  return out;
};

/** Check a floor plan; null when it has no floor with rooms. */
/** One floor of a plan: box, walls, rooms (rooms without a polygon are dropped). */
function sanitizeFloor(f: O): PlanFloor {
  const box = list(f.box, 4).map(coord);
  return {
    id: text(f.id, 30),
    name: text(f.name, 40),
    box: (box.length === 4 && box.every((b) => b !== null) && box[2]! > box[0]! && box[3]! > box[1]!
      ? box
      : [0, 0, 10, 10]) as [number, number, number, number],
    walls: list(f.walls, 400)
      .map((w) => points(w, 200))
      .filter((w) => w.length >= 2),
    rooms: list(f.rooms, 60)
      .filter(isObj)
      .map((r) => ({
        id: text(r.id, 30),
        name: text(r.name, 60),
        kind: ROOM_KINDS.includes(r.kind as PlanRoomKind) ? (r.kind as PlanRoomKind) : 'room',
        polygon: points(r.polygon, 200),
        label: point(r.label) ?? [0, 0],
      }))
      .filter((r) => r.id && r.polygon.length >= 3),
  };
}

/** A rectangle [x0, y0, x1, y1] in plan units, corners sorted; null if not four sane numbers. */
const zoneRect = (v: unknown): ZoneRect | null => {
  const r = list(v, 4).map(coord);
  if (r.length !== 4 || r.some((x) => x === null)) return null;
  const [a, b, c, d] = r as number[];
  const x0 = Math.min(a!, c!);
  const x1 = Math.max(a!, c!);
  const y0 = Math.min(b!, d!);
  const y1 = Math.max(b!, d!);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
};

/** Check an area picker; null without an item id, a floor with rooms or a mode. */
function sanitizeZones(s: O): BoardZones | null {
  const id = typeof s.id === 'string' && ITEM_ID.test(s.id) ? s.id : null;
  if (!id || !isObj(s.floor)) return null;
  const floor = sanitizeFloor(s.floor);
  if (!floor.rooms.length) return null;
  const modes: BoardZones['modes'] = [];
  for (const m of list(s.modes, 4).filter(isObj)) {
    const value = typeof m.value === 'string' && CHOICE_VALUE.test(m.value) ? m.value : null;
    if (value && !modes.some((x) => x.value === value))
      modes.push({ value, label: text(m.label, 24) || value });
  }
  if (!modes.length) return null;
  const zones: BoardZones['zones'] = [];
  for (const z of list(s.zones, 40).filter(isObj)) {
    const zid = typeof z.id === 'string' && CHOICE_VALUE.test(z.id) ? z.id : null;
    const rects = (Array.isArray(z.rects) ? list(z.rects, 5) : [z.rect]).map(zoneRect);
    if (!zid || !rects.length || rects.some((r) => !r) || zones.some((x) => x.id === zid)) continue;
    zones.push({
      id: zid,
      name: text(z.name, 24) || zid,
      rects: rects as ZoneRect[],
      ...(z.own === true ? { own: true } : {}),
      ...(typeof z.mode === 'string' && modes.some((m) => m.value === z.mode)
        ? { mode: z.mode }
        : {}),
    });
  }
  const blocked = list(s.blocked, 10)
    .map(zoneRect)
    .filter((r): r is ZoneRect => r !== null);
  return { type: 'zones', id, floor, zones, blocked, modes };
}

/** Value + label lists (unique values, plain words). */
function wordOptions(v: unknown, max: number): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const m of list(v, max).filter(isObj)) {
    const value = typeof m.value === 'string' && CHOICE_VALUE.test(m.value) ? m.value : null;
    if (value && !out.some((x) => x.value === value))
      out.push({ value, label: text(m.label, 24) || value });
  }
  return out;
}

/** Check a programs section; null without an item id, a mode or a program. */
function sanitizePrograms(s: O): BoardPrograms | null {
  const id = typeof s.id === 'string' && ITEM_ID.test(s.id) ? s.id : null;
  const modes = wordOptions(s.modes, 4);
  const powers = wordOptions(s.powers, 6);
  const rooms = wordOptions(s.rooms, 20);
  if (!id || !modes.length || !powers.length) return null;
  const most = num(s.passes);
  const passes = most && Number.isInteger(most) && most >= 1 && most <= 3 ? most : 1;
  const programs: BoardPrograms['programs'] = [];
  for (const p of list(s.programs, 30).filter(isObj)) {
    const pid = typeof p.id === 'string' && CHOICE_VALUE.test(p.id) ? p.id : null;
    if (!pid || programs.some((x) => x.id === pid)) continue;
    const n = num(p.passes);
    const picked = Array.isArray(p.rooms)
      ? rooms.filter((r) => (p.rooms as unknown[]).includes(r.value)).map((r) => r.value)
      : null;
    programs.push({
      id: pid,
      name: text(p.name, 24) || pid,
      summary: text(p.summary, 80),
      mode: typeof p.mode === 'string' && modes.some((m) => m.value === p.mode) ? p.mode : null,
      power:
        typeof p.power === 'string' && powers.some((m) => m.value === p.power)
          ? p.power
          : powers[0]!.value,
      passes: n && Number.isInteger(n) && n >= 1 && n <= passes ? n : 1,
      ...(picked && rooms.length ? { rooms: picked } : {}),
      ...(p.all === true ? { all: true } : {}),
      ...(p.changed === true ? { changed: true } : {}),
      ...(p.own === true ? { own: true } : {}),
    });
  }
  if (!programs.length) return null;
  return { type: 'programs', id, programs, modes, powers, passes, rooms };
}

function sanitizePlan(s: O): Omit<BoardPlan, never> | null {
  const floors = list(s.floors, 4)
    .filter(isObj)
    .map(sanitizeFloor)
    .filter((f) => f.rooms.length);
  if (!floors.length) return null;
  const ids = new Set(floors.flatMap((f) => f.rooms.map((r) => r.id)));
  const views = list(s.views, 8)
    .filter(isObj)
    .filter((v) => VIEW_KINDS.includes(v.kind as PlanViewKind))
    .map((v) => ({
      id: text(v.id, 20) || text(v.kind, 20),
      label: text(v.label, 30),
      kind: v.kind as PlanViewKind,
      unit: text(v.unit, 8),
      values: roomMap(v.values, ids, num),
      texts: roomMap(v.texts, ids, (x) => text(x, 24)),
    }));
  const details = roomMap(s.details, ids, (x) =>
    list(x, 16)
      .filter(isObj)
      .map((d) => ({ label: text(d.label, 30), value: text(d.value, 60) })),
  );
  const tl = isObj(s.timeline) ? s.timeline : null;
  const steps = tl ? Math.min(200, Math.max(0, Math.round(num(tl.steps) ?? 0))) : 0;
  const series = (v: unknown) =>
    roomMap(v, ids, (x) => list(x, steps).map((y) => (num(y) ? 1 : 0)));
  const timeline =
    tl && steps > 0 && num(tl.start) !== null && (num(tl.stepMs) ?? 0) > 0
      ? {
          start: num(tl.start)!,
          stepMs: num(tl.stepMs)!,
          steps,
          light: series(tl.light),
          presence: series(tl.presence),
        }
      : undefined;
  const model3d = sanitizeModel3d(s.model3d);
  const lk = isObj(s.link) ? s.link : null;
  const href = lk ? text(lk.url, 300) : '';
  return {
    type: 'plan',
    floors,
    views,
    details,
    ...(timeline ? { timeline } : {}),
    ...(model3d ? { model3d } : {}),
    ...(lk && /^https?:\/\/\S+$/.test(href)
      ? { link: { label: text(lk.label, 30), url: href } }
      : {}),
  };
}

const solids = (v: unknown, max: number): Solid[] =>
  list(v, max)
    .filter(isObj)
    .map((w) => ({
      outer: points(w.outer, 400),
      holes: list(w.holes, 60)
        .map((h) => points(h, 200))
        .filter((h) => h.length >= 3),
    }))
    .filter((w) => w.outer.length >= 3);
const height = (v: unknown, fallback: number) => {
  const n = num(v);
  return n === null || n < 0 || n > 100 ? fallback : n;
};

/** Check an optional 3D model; null when there is no floor with walls. */
function sanitizeModel3d(v: unknown): BoardPlan['model3d'] | null {
  if (!isObj(v)) return null;
  const floors = list(v.floors, 4)
    .filter(isObj)
    .map((f) => ({
      id: text(f.id, 30),
      base: height(f.base, 0),
      height: height(f.height, 2.75),
      walls: solids(f.walls, 20),
    }))
    .filter((f) => f.id && f.walls.length);
  if (!floors.length) return null;
  const roof = list(v.roof, 20)
    .map((face) =>
      list(face, 12)
        .map((p) => {
          if (!Array.isArray(p) || p.length < 3) return null;
          const c = [coord(p[0]), coord(p[1]), coord(p[2])];
          return c.every((x) => x !== null) ? (c as [number, number, number]) : null;
        })
        .filter((p): p is [number, number, number] => p !== null),
    )
    .filter((face) => face.length >= 3);
  const stairs = list(v.stairs, 4)
    .filter(isObj)
    .map((st) => ({
      x0: coord(st.x0) ?? 0,
      x1: coord(st.x1) ?? 0,
      y0: coord(st.y0) ?? 0,
      y1: coord(st.y1) ?? 0,
      base: height(st.base, 0),
      height: height(st.height, 3),
      steps: Math.min(40, Math.max(1, Math.round(num(st.steps) ?? 12))),
    }))
    .filter((st) => st.x1 > st.x0 && st.y1 > st.y0);
  const blocks = list(v.blocks, 6)
    .filter(isObj)
    .map((b) => ({
      base: height(b.base, 0),
      height: height(b.height, 3),
      walls: solids(b.walls, 10),
    }))
    .filter((b) => b.walls.length);
  return { floors, roof, stairs, blocks };
}
