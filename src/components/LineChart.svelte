<script lang="ts">
  /**
   * A small line chart for boards: several lines over time, own colour each,
   * optionally dashed; gaps are bridged only by a faint dotted line. The drawing width follows the card, so
   * the text keeps its size on the phone.
   */
  import { num, t, time } from '../i18n/index.svelte';
  import { timeTicks } from './timeaxis';
  import { lensHost } from './lens-host.svelte';
  import { tl } from './lens-text';

  interface Line {
    label: string;
    values: (number | null)[];
    color: string;
    dashed?: boolean;
  }
  interface Props {
    x: number[];
    lines: Line[];
    unit: string;
    timeZone: string;
    label: string;
    /** axis around the values instead of from zero (temperatures, battery level) */
    tight?: boolean;
    /** legend with the last value of each line (off where the value is shown elsewhere) */
    legendValues?: boolean;
    /** a fine "now" line with a dot on each line's newest value, round time marks below */
    now?: number;
  }
  let {
    x,
    lines,
    unit,
    timeZone,
    label,
    tight = false,
    legendValues = true,
    now,
  }: Props = $props();

  let cw = $state(640);
  const VW = $derived(cw < 520 ? 380 : 640);
  const VH = $derived(cw < 520 ? 230 : 200);
  const PAD = $derived({ l: 40, r: 14, t: now === undefined ? 10 : 24, b: 22 });

  const all = $derived(lines.flatMap((l) => l.values).filter((v): v is number => v !== null));
  /** a round step for a tight axis: 0.5, 1, 2, 5, 10 … */
  const roundStep = (span: number) => {
    const p = 10 ** Math.floor(Math.log10(Math.max(span, 1e-9)));
    return ([1, 2, 5, 10].find((k) => k * p >= span / 4) ?? 10) * p;
  };
  const tightLo = $derived.by(() => {
    if (!tight || !all.length) return null;
    const step = roundStep(Math.max(...all) - Math.min(...all) || 1);
    return Math.floor(Math.min(...all) / step) * step;
  });
  const lo = $derived(tightLo ?? Math.min(0, ...all));
  const hi = $derived.by(() => {
    if (tight && all.length) {
      const step = roundStep(Math.max(...all) - Math.min(...all) || 1);
      const top = Math.ceil(Math.max(...all) / step) * step;
      return top > lo ? top : lo + step;
    }
    const m = Math.max(...all, 0);
    if (m <= 0) return 1;
    // a round top close above the largest value (104 → 120, not 200)
    const p = 10 ** Math.floor(Math.log10(m));
    const f = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * p >= m) ?? 10;
    return f * p;
  });
  const from = $derived(x[0] ?? 0);
  const to = $derived(x.at(-1) ?? 1);
  const X = (t0: number) => PAD.l + ((VW - PAD.l - PAD.r) * (t0 - from)) / Math.max(1, to - from);
  const Y = (v: number) => PAD.t + (VH - PAD.t - PAD.b) * (1 - (v - lo) / Math.max(1e-9, hi - lo));

  /** a step much longer than usual is a gap (e.g. the server was off): never bridge it (Audit05 N4-04) */
  const gapMs = $derived.by(() => {
    const d = x
      .slice(1)
      .map((t0, i) => t0 - x[i]!)
      .sort((a, b) => a - b);
    return d.length ? 3 * d[d.length >> 1]! : Infinity;
  });
  const path = (vals: (number | null)[]) => {
    let d = '';
    let open = false;
    vals.forEach((v, i) => {
      if (v === null || x[i] === undefined) {
        open = false;
        return;
      }
      if (open && x[i]! - x[i - 1]! > gapMs) open = false;
      d += `${open ? 'L' : 'M'}${X(x[i]!).toFixed(1)},${Y(v).toFixed(1)}`;
      open = true;
    });
    return d;
  };
  /** gaps inside a line as a faint dotted bridge – a hint that the course goes on, clearly no
   * measurement (a solid bridge would fake data, Audit05 N4-04); nothing before the first or after the last */
  const bridges = (vals: (number | null)[]) => {
    let d = '';
    let last: number | null = null;
    vals.forEach((v, i) => {
      if (v === null || x[i] === undefined) return;
      if (last !== null && (i - last > 1 || x[i]! - x[last]! > gapMs))
        d += `M${X(x[last]!).toFixed(1)},${Y(vals[last]!).toFixed(1)}L${X(x[i]!).toFixed(1)},${Y(v).toFixed(1)}`;
      last = i;
    });
    return d;
  };
  const ticksY = $derived([lo, (lo + hi) / 2, hi].filter((v, i, a) => a.indexOf(v) === i));
  /** decimals from the step between marks: 2,5 stays 2,5, never rounded to „3“ (Audit05 G5-01) */
  const yDigits = $derived.by(() => {
    const step = Math.abs(hi - lo) / 2;
    let d = 0;
    while (d < 2 && Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) > 1e-6) d++;
    return d;
  });
  const spanDays = $derived((to - from) / 86_400_000);
  const evenTicks = $derived.by(() => {
    const n = cw < 520 ? 3 : 5;
    return Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
  });
  /** round marks (6 h, weekdays, every 7th day), none crowding another – always, not only with "now":
   * evenly spaced marks fell on 20:37 or skipped days (Audit05 G5-02) */
  const roundTicks = $derived.by(() => {
    const out: { t: number; label: string }[] = [];
    for (const k of timeTicks(from, to, timeZone, {
      hour: (h) => t('axis.hour', { h: String(h) }),
    })) {
      const prev = out.at(-1);
      if (prev && X(k.t) - X(prev.t) < (k.label.length + prev.label.length) * 3.6 + 12) continue;
      out.push(k);
    }
    return out;
  });
  const ticksX = $derived(roundTicks.length >= 2 ? roundTicks.map((k) => k.t) : evenTicks);
  const nowX = $derived(
    now !== undefined && now >= from && now <= to + (to - from) * 0.02
      ? X(Math.min(now, to))
      : null,
  );
  const lastPoint = (vals: (number | null)[]) => {
    for (let i = vals.length - 1; i >= 0; i--)
      if (vals[i] !== null && x[i] !== undefined) return { x: X(x[i]!), y: Y(vals[i]!) };
    return null;
  };
  const fmtX = (t0: number) =>
    roundTicks.length >= 2
      ? (roundTicks.find((k) => k.t === t0)?.label ?? '')
      : spanDays > 2
        ? new Intl.DateTimeFormat('de-DE', { timeZone, day: 'numeric', month: 'numeric' }).format(
            t0,
          )
        : time(t0, timeZone);
  /** the lens (hover, finger, arrow keys): loaded on first use */
  const lens = lensHost();
  let host = $state<HTMLElement>();
  const hasForecast = $derived(lines.some((l) => l.dashed && /prognose|forecast/i.test(l.label)));
  const lensSeries = $derived.by(() => {
    let actual = false;
    return lines.map((l) => {
      const fc = l.dashed && /prognose|forecast/i.test(l.label);
      const kind = fc ? 'forecast' : hasForecast && !l.dashed && !actual ? 'actual' : undefined;
      if (kind === 'actual') actual = true;
      return { label: l.label, color: l.color, values: l.values, dashed: l.dashed, kind } as const;
    });
  });
  const lensGeom = () => {
    const k = (host?.clientWidth ?? VW) / VW;
    return {
      xAt: (i: number) => X(x[i]!) * k,
      yAt: (v: number) => Y(v) * k,
      left: PAD.l * k,
      right: (VW - PAD.r) * k,
      top: PAD.t * k,
      bottom: (VH - PAD.b) * k,
    };
  };
  const last = (vals: (number | null)[]) => {
    for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return vals[i]!;
    return null;
  };
</script>

<ul class="legend">
  {#each lines as l (l.label)}
    {@const v = last(l.values)}
    <li>
      <span class="key" class:dashed={l.dashed} style:color={l.color}></span>{l.label}
      {legendValues && v !== null ? `${num(v, Math.abs(v) < 10 ? 1 : 0)} ${unit}` : ''}
    </li>
  {/each}
</ul>
<!-- focusable for the lens: arrow keys step through the values (role application passes the keys on) -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="plot"
  bind:this={host}
  role="application"
  tabindex="0"
  aria-label={tl('hint', { label })}
  onpointerenter={lens.wake}
  onpointerdown={lens.wake}
  onfocus={lens.wake}
>
  <svg bind:clientWidth={cw} viewBox="0 0 {VW} {VH}" role="img" aria-label={label}>
    {#each ticksY as v (v)}
      <line class="grid" x1={PAD.l} x2={VW - PAD.r} y1={Y(v)} y2={Y(v)} />
      <text class="axis" x={PAD.l - 6} y={Y(v) + 4} text-anchor="end">{num(v, yDigits)}</text>
    {/each}
    {#each ticksX as t0, i (i)}
      {#if roundTicks.length >= 2}
        <line class="grid soft" x1={X(t0)} x2={X(t0)} y1={PAD.t} y2={VH - PAD.b} />
      {/if}
      <text
        class="axis"
        x={X(t0)}
        y={VH - 4}
        text-anchor={X(t0) < PAD.l + 18
          ? 'start'
          : X(t0) > VW - PAD.r - 18
            ? 'end'
            : roundTicks.length >= 2
              ? 'middle'
              : i === 0
                ? 'start'
                : i === ticksX.length - 1
                  ? 'end'
                  : 'middle'}>{fmtX(t0)}</text
      >
    {/each}
    {#if nowX !== null}
      <line class="now" x1={nowX} x2={nowX} y1={PAD.t - 6} y2={VH - PAD.b} />
      <text
        class="axis now-text"
        x={nowX}
        y={PAD.t - 10}
        text-anchor={nowX > VW - PAD.r - 24 ? 'end' : 'middle'}>{t('sub.now')}</text
      >
    {/if}
    {#each lines as l (l.label)}
      <path class="bridge" d={bridges(l.values)} style:stroke={l.color} />
    {/each}
    {#each lines as l (l.label)}
      <path class="ln" class:dashed={l.dashed} d={path(l.values)} style:stroke={l.color} />
    {/each}
    {#if nowX !== null}
      {#each lines as l (l.label)}
        {@const p = lastPoint(l.values)}
        {#if p && !l.dashed}<circle class="dot" cx={p.x} cy={p.y} r="4" fill={l.color} />{/if}
      {/each}
    {/if}
  </svg>
  {#if lens.Lens && host}
    <lens.Lens
      {host}
      first={lens.first}
      times={x}
      series={lensSeries}
      {unit}
      axisDigits={yDigits}
      {timeZone}
      geom={lensGeom}
      {now}
    />
  {/if}
</div>

<style>
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    list-style: none;
    margin: 0 0 6px;
    padding: 0;
    font-size: var(--small);
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .legend li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .key {
    width: 16px;
    height: 4px;
    border-radius: 2px;
    background: currentColor;
  }
  .key.dashed {
    background: repeating-linear-gradient(90deg, currentColor 0 5px, transparent 5px 9px);
  }
  .plot {
    position: relative;
    touch-action: pan-y;
    cursor: crosshair;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    border-radius: 8px;
  }
  .plot:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .grid {
    stroke: var(--line);
    stroke-width: 1;
  }
  .axis {
    fill: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .grid.soft {
    opacity: 0.6;
  }
  .now {
    stroke: var(--muted);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .now-text {
    fill: var(--text-2);
  }
  .dot {
    stroke: var(--surface);
    stroke-width: 2;
  }
  .ln {
    fill: none;
    stroke-width: 2.4;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .bridge {
    fill: none;
    stroke-width: 1.6;
    stroke-dasharray: 1 5;
    stroke-linecap: round;
    opacity: 0.55;
  }
  .ln.dashed {
    stroke-dasharray: 6 5;
    stroke-width: 1.8;
  }
  @media (max-width: 600px) {
    .axis {
      font-size: 14px;
    }
  }
</style>
