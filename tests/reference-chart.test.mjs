import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPeriod } from '../dist/reference-chart.mjs';

test('the original all-period chart keeps every point without mutating its archive', () => {
  const points = [[0, 100, 100], [86400000, 120, 110]];
  const selected = selectPeriod(points, 'todo');
  assert.deepEqual(selected, points);
  selected[0][1] = 0;
  assert.equal(points[0][1], 100);
});

test('week and month match the original interpolation between daily closes', () => {
  const day = 86400000;
  const points = [[0, 100, 200], [day, 200, 300], [7.5 * day, 400, 500], [30.5 * day, 800, 900]];
  const week = selectPeriod(points, 'semana');
  assert.equal(week[0][0], 23.5 * day);
  assert.ok(Math.abs(week[0][1] - (400 + 400 * 16 / 23)) < 1e-10);
  const month = selectPeriod(points, 'mes');
  assert.deepEqual(month[0], [0.5 * day, 150, 250]);
  assert.deepEqual(week.at(-1), points.at(-1));
});
