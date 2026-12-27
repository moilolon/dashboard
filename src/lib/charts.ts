// The charts, drawn by hand as SVG: no libraries. They know nothing of what they draw: a panel gives
// them its points. Two limits: a date is a day ('2026-01-31'), with no time, and the bars take no
// value below zero.

import { day, esc, fmt, t } from './format.ts';

export interface Series {
  date: string;
  value: number;
}

export interface Line {
  name?: string;
  cls?: string;
  series: Series[];
}

interface ChartOptions {
  cls?: string;
  title?: string;
  height?: number;
  to?: string;
  empty?: string;
}

interface LineOptions extends ChartOptions {
  // How a value is written, on the axis and beside the pointer: as money unless it says otherwise.
  format?: (value: number) => string;
}

// Step line: a value holds until it changes.
export function lineChart(box: HTMLElement, series: Series[], options: LineOptions = {}) {
  linesChart(box, series.length ? [{ cls: options.cls || '', series }] : [], options);
}

// Several step lines on the same axes.
//   lines: [{ name: 'Kitchen', cls: 's1', series: [{ date, value }] }]
// options.to stretches every line up to that date.
export function linesChart(box: HTMLElement, lines: Line[], options: LineOptions = {}) {
  box.innerHTML = '';
  const points = lines.flatMap((l) => l.series);
  if (!points.length) {
    box.innerHTML = `<p class="empty">${t('chart.noData')}</p>`;
    return;
  }
  const written = options.format ?? ((value: number) => fmt.money.format(value));
  // A value below zero that is written as zero goes without its sign: €0.00 and not -€0.00
  const format = (value: number) => written(value < 0 && written(-value) === written(0) ? 0 : value);
  const single = lines.length === 1;
  const width = Math.max(box.clientWidth, 280);
  const height = options.height || 210;
  const m = { top: 10, right: 12, bottom: 22, left: 54 };
  const times = points.map((s) => day(s.date).getTime());
  if (options.to) {
    times.push(day(options.to).getTime());
  }
  const t0 = Math.min(...times);
  const t1 = Math.max(...times, t0 + 86400000);
  let min = Math.min(...points.map((s) => s.value));
  let max = Math.max(...points.map((s) => s.value));
  const slack = (max - min || Math.abs(max) * 0.02 || 1) * 0.2;
  // The axis only goes below zero when some value does, and then above it only when another does
  min = min < 0 ? min - slack : Math.max(0, min - slack);
  max = min < 0 && max <= 0 ? Math.min(0, max + slack) : max + slack;
  const x = (time: number) => m.left + ((time - t0) / (t1 - t0)) * (width - m.left - m.right);
  const y = (v: number) => m.top + (1 - (v - min) / (max - min)) * (height - m.top - m.bottom);

  const paths = lines.map((l) => {
    let path = '';
    l.series.forEach((s, i) => {
      const px = x(day(s.date).getTime());
      path += i === 0 ? `M${px},${y(s.value)}` : `H${px}V${y(s.value)}`;
    });
    return `<path class="line ${l.cls || ''}" d="${path}H${x(t1)}"/>`;
  }).join('');

  const axisY = [0, 0.5, 1].map((f) => min + (max - min) * f).map((v) => `<line class="grid-y" x1="${m.left}" x2="${width - m.right}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.left - 8}" y="${y(v) + 3}" text-anchor="end">${esc(format(v))}</text>`).join('');
  const axisX = `<text x="${m.left}" y="${height - 5}">${fmt.shortDate.format(new Date(t0))}</text><text x="${width - m.right}" y="${height - 5}" text-anchor="end">${fmt.shortDate.format(new Date(t1))}</text>`;
  const first = lines[0];
  const marks = single && first.series.length > 1 && first.series.length <= 40 ? first.series.slice(1, -1).map((s) => `<circle class="mark ${first.cls || ''}" r="4" cx="${x(day(s.date).getTime())}" cy="${y(s.value)}"/>`).join('') : '';

  box.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(options.title || t('chart.trend'))}">
    <g class="axis">${axisY}${axisX}</g>
    ${paths}${marks}
    <line class="cursor" y1="${m.top}" y2="${height - m.bottom}" visibility="hidden"/>
    <rect x="${m.left}" y="${m.top}" width="${width - m.left - m.right}" height="${height - m.top - m.bottom}" fill="transparent"/>
  </svg><div class="tip" hidden></div>`;

  const svg = box.querySelector('svg')!;
  const cursor = box.querySelector('.cursor')!;
  const tip = box.querySelector<HTMLElement>('.tip')!;
  // The point of a line that holds at a time: the last one on or before it.
  const at = (series: Series[], time: number) => {
    let current: Series | null = null;
    for (const s of series) {
      if (day(s.date).getTime() <= time) {
        current = s;
      }
    }
    return current;
  };
  const move = (event: PointerEvent) => {
    const frame = svg.getBoundingClientRect();
    const px = ((event.clientX - frame.left) / frame.width) * width;
    const time = t0 + ((px - m.left) / (width - m.left - m.right)) * (t1 - t0);
    const cx = Math.min(Math.max(px, m.left), width - m.right);
    cursor.setAttribute('x1', String(cx));
    cursor.setAttribute('x2', String(cx));
    cursor.setAttribute('visibility', 'visible');
    tip.hidden = false;
    let top = m.top + 16;
    if (single) {
      const current = at(first.series, time) || first.series[0];
      tip.textContent = t('chart.since', { value: format(current.value), date: fmt.shortDate.format(day(current.date)) });
      top = y(current.value);
    } else {
      const when = fmt.shortDate.format(new Date(Math.min(Math.max(time, t0), t1)));
      tip.textContent = `${when} · ${lines.map((l) => [l, at(l.series, time)] as const).filter(([, p]) => p).map(([l, p]) => `${l.name} ${format(p!.value)}`).join(' · ')}`;
    }
    placeTip(tip, (cx / width) * frame.width, (top / height) * frame.height, frame.width);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => {
    cursor.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });
}

// Puts a chart tooltip above a point, centred on it but kept inside the chart: near an
// edge it would stick out, and in a dialog that adds a horizontal scrollbar.
function placeTip(tip: HTMLElement, left: number, top: number, frameWidth: number) {
  const half = tip.offsetWidth / 2;
  tip.style.left = `${Math.min(Math.max(left, half), Math.max(frameWidth - half, half))}px`;
  tip.style.top = `${top}px`;
}

export interface Group {
  label: string;
  values: Record<string, number>;
}

// Stacked bars: one per group, with a segment per series.
//   groups: [{ label, values: { Kitchen: 3, Hall: 1 } }]
//   series: [{ name: 'Kitchen', cls: 's1' }]
export function barChart(box: HTMLElement, groups: Group[], series: { name: string; cls: string }[], options: ChartOptions = {}) {
  box.innerHTML = '';
  const total = (g: Group) => series.reduce((sum, s) => sum + (g.values[s.name] || 0), 0);
  const highest = Math.max(...groups.map(total), 0);
  if (!groups.length || !highest) {
    box.innerHTML = `<p class="empty">${esc(options.empty || t('chart.noData'))}</p>`;
    return;
  }
  const width = Math.max(box.clientWidth, 280);
  const height = options.height || 210;
  const m = { top: 10, right: 12, bottom: 22, left: 30 };
  const ceiling = Math.max(highest, 4);
  const step = (width - m.left - m.right) / groups.length;
  const thickness = Math.min(Math.max(step - 4, 2), 28);
  const y = (v: number) => m.top + (1 - v / ceiling) * (height - m.top - m.bottom);

  const axisY = [0, 0.5, 1].map((f) => Math.round(ceiling * f)).map((v) => `<line class="grid-y" x1="${m.left}" x2="${width - m.right}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.left - 8}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('');
  const axisX = `<text x="${m.left}" y="${height - 5}">${esc(groups[0].label)}</text><text x="${width - m.right}" y="${height - 5}" text-anchor="end">${esc(groups[groups.length - 1].label)}</text>`;
  const bars = groups.map((g, i) => {
    const cx = m.left + step * i + (step - thickness) / 2;
    let base = 0;
    const segments = series.map((s) => {
      const v = g.values[s.name] || 0;
      if (!v) {
        return '';
      }
      const top = y(base + v);
      const bottom = y(base);
      base += v;
      // A 2px gap between stacked segments.
      return `<rect class="bar-${s.cls}" x="${cx}" y="${top + 1}" width="${thickness}" height="${Math.max(bottom - top - 2, 1)}" rx="2"/>`;
    }).join('');
    return `<g data-i="${i}">${segments}<rect x="${m.left + step * i}" y="${m.top}" width="${step}" height="${height - m.top - m.bottom}" fill="transparent"/></g>`;
  }).join('');

  box.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(options.title || t('chart.bars'))}"><g class="axis">${axisY}${axisX}</g>${bars}</svg><div class="tip" hidden></div>`;
  const svg = box.querySelector('svg')!;
  const tip = box.querySelector<HTMLElement>('.tip')!;
  svg.addEventListener('pointermove', (event) => {
    const group = (event.target as Element).closest<SVGGElement>('g[data-i]');
    if (!group) {
      tip.hidden = true;
      return;
    }
    const g = groups[Number(group.dataset.i)];
    const frame = svg.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = `${g.label}: ${series.map((s) => `${s.name} ${g.values[s.name] || 0}`).join(' · ')}`;
    placeTip(tip, event.clientX - frame.left, event.clientY - frame.top, frame.width);
  });
  svg.addEventListener('pointerleave', () => {
    tip.hidden = true;
  });
}

// Tiny step line of a series, from its first point to a date: the points after it are left out.
// Nothing with fewer than two points.
export function sparkline(series: Series[], to: string) {
  const points = series.filter((s) => s.date <= to);
  if (points.length < 2) {
    return '';
  }
  const t0 = day(points[0].date).getTime();
  const t1 = Math.max(day(to).getTime(), t0 + 86400000);
  const values = points.map((s) => s.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (time: number) => 2 + ((time - t0) / (t1 - t0)) * 80;
  const y = (v: number) => 19 - ((v - min) / (max - min || 1)) * 16;
  let d = '';
  points.forEach(({ date, value }, i) => {
    d += i === 0 ? `M${x(day(date).getTime())},${y(value)}` : `H${x(day(date).getTime())}V${y(value)}`;
  });
  return `<svg class="spark" viewBox="0 0 84 22" aria-hidden="true"><path d="${d}H82"/></svg>`;
}
