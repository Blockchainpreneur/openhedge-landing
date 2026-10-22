export function lastFourMonths(archive) {
  const end = archive.points.at(-1)[0];
  const date = new Date(end);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 3, 1);
  const opening = archive.points.filter(p => p[0] < start).at(-1);
  if (!opening) throw new Error('Archive does not cover four calendar months.');
  return [[start, opening[1], opening[2]], ...archive.points.filter(p => p[0] >= start)];
}

export function drawdown(points, series = 1) {
  let peak = points[0][series], worst = 0;
  for (const point of points) {
    peak = Math.max(peak, point[series]);
    worst = Math.min(worst, point[series] / peak - 1);
  }
  return worst;
}

export function indexedPerformance(points) {
  const opening = points[0];
  return points.map(point => [point[0], point[1] / opening[1] * 100, point[2] / opening[2] * 100]);
}

export function drawdownSeries(points, series = 1) {
  let peak = points[0][series];
  return points.map(point => {
    peak = Math.max(peak, point[series]);
    return [point[0], point[series] / peak - 1];
  });
}

export function monthlyPerformance(points) {
  const rows = [];
  let opening = points[0];
  for (let month = 0; month < 4; month++) {
    const start = new Date(points[0][0]);
    const end = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + month + 1, 1);
    const closes = points.filter(p => p[0] > opening[0] && p[0] < end);
    const close = closes.at(-1);
    if (!close) throw new Error('Missing monthly closes.');
    rows.push({ date: Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + month, 1), opening: opening[1], closing: close[1], return: close[1] / opening[1] - 1, baselineReturn: close[2] / opening[2] - 1, drawdown: drawdown([opening, ...closes]), partial: month === 3 && close[0] < end - 1 });
    opening = close;
  }
  return rows;
}

export function chartGeometry(points) {
  const values = points.flatMap(p => p.slice(1));
  const min = Math.min(...values), max = Math.max(...values);
  const padding = Math.max(1, (max - min) * 0.1);
  const top = max + padding, bottom = min - padding;
  const start = points[0][0], duration = points.at(-1)[0] - start;
  const path = series => points.map((p, i) => `${i ? 'L' : 'M'}${((p[0] - start) / duration * 600).toFixed(2)} ${((top - p[series]) / (top - bottom) * 210).toFixed(2)}`).join(' ');
  return { quant: path(1), baseline: path(2), min, max };
}
