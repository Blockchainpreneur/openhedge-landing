import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lastFourMonths, monthlyPerformance, drawdown, chartGeometry, indexedPerformance, drawdownSeries } from '../dist/performance.mjs';

const archive = JSON.parse(await readFile(new URL('../dist/reference-performance.json', import.meta.url)));

test('reference window preserves original equity and the published cutoff', () => {
  const points = lastFourMonths(archive);
  assert.equal(points[0][0], Date.UTC(2026, 5, 1));
  assert.equal(points[0][1], 6649.80923);
  assert.equal(points.at(-1)[1], 44756.314789);
  assert.equal(points.at(-1)[2], 14982.175876);
  assert.equal(new Date(points.at(-1)[0]).toISOString(), '2026-09-24T21:04:47.906Z');
  assert.equal(archive.points[0][1], 10000);
});

test('monthly returns use the previous close and flag September as partial', () => {
  const rows = monthlyPerformance(lastFourMonths(archive));
  assert.deepEqual(rows.map(r => r.closing), [8867.579224, 13292.251998, 25738.829742, 44756.314789]);
  assert.deepEqual(rows.map(r => r.partial), [false, false, false, true]);
  assert.equal(rows[1].opening, rows[0].closing);
  const compounded = rows.reduce((value, row) => value * (1 + row.return), 1);
  assert.ok(Math.abs(compounded - 44756.314789 / 6649.80923) < 1e-10);
});

test('drawdown captures losses and does not confuse a recovery with a new peak', () => {
  assert.equal(drawdown([[0, 100], [1, 80], [2, 90], [3, 120], [4, 60]]), -0.5);
  assert.equal(drawdown([[0, 100], [1, 110]]), 0);
});

test('both chart curves share the same scale and preserve every daily point', () => {
  const points = lastFourMonths(archive), geometry = chartGeometry(points);
  assert.equal(geometry.quant.split(' ').length, points.length * 2);
  assert.equal(geometry.baseline.split(' ').length, points.length * 2);
  assert.match(geometry.quant, /^M0\.00 /);
  assert.match(geometry.quant, / L600\.00 /);
  assert.ok(geometry.max >= points.at(-1)[1]);
});

test('indexed comparison starts both accounts at 100 without changing the source balances', () => {
  const points = [[0, 500, 200], [1, 750, 180]];
  const before = structuredClone(points);
  assert.deepEqual(indexedPerformance(points), [[0, 100, 100], [1, 150, 90]]);
  assert.deepEqual(points, before);
  const indexed = indexedPerformance(lastFourMonths(archive));
  assert.ok(Math.abs(indexed.at(-1)[1] / 100 - 6.730465978946587) < 1e-12);
  assert.ok(Math.abs(indexed.at(-1)[2] / 100 - 1.5377805827319948) < 1e-12);
});

test('daily drawdown resets only at a new peak and retains every dated close', () => {
  const points = [[0, 100], [1, 80], [2, 90], [3, 120], [4, 60]];
  const series = drawdownSeries(points);
  assert.deepEqual(series.map(p => p[0]), [0, 1, 2, 3, 4]);
  [0, -.2, -.1, 0, -.5].forEach((expected, i) => assert.ok(Math.abs(series[i][1] - expected) < 1e-12));
  const full = drawdownSeries(lastFourMonths(archive));
  assert.equal(full.length, lastFourMonths(archive).length);
  assert.ok(full.every(p => p[1] <= 0));
  assert.ok(Math.abs(Math.min(...full.map(p => p[1])) + .39281282984036237) < 1e-12);
});
