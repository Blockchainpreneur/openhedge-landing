import { chartGeometry } from './performance.mjs';

export function selectPeriod(points, period) {
  if (period === 'todo') return points.map(p => [...p]);
  const duration = period === 'semana' ? 7 * 86400000 : 30 * 86400000;
  const start = Math.max(points[0][0], points.at(-1)[0] - duration);
  const before = points.filter(p => p[0] <= start).at(-1);
  const after = points.find(p => p[0] > start);
  if (!after || before[0] === start) return [[...before], ...points.filter(p => p[0] > start)];
  const weight = (start - before[0]) / (after[0] - before[0]);
  const opening = [start, before[1] + (after[1] - before[1]) * weight, before[2] + (after[2] - before[2]) * weight];
  return [opening, ...points.filter(p => p[0] > start)];
}

export async function initReferenceChart() {
  const panel = document.querySelector('.historico-card');
  if (!panel) return;
  const usd = (v, decimals = 2) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const pct = value => `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(2)}%`;
  try {
    const response = await fetch(new URL('./reference-performance.json', import.meta.url));
    if (!response.ok) throw new Error('Reference archive unavailable');
    const archive = await response.json();
    const render = period => {
      const points = selectPeriod(archive.points, period), first = points[0], last = points.at(-1);
      const geometry = chartGeometry(points);
      panel.querySelector('[data-serie="quant"]').setAttribute('d', geometry.quant);
      panel.querySelector('[data-serie="top10"]').setAttribute('d', geometry.baseline);
      panel.querySelector('svg path[fill]').setAttribute('d', `${geometry.quant} L600 210 L0 210 Z`);
      panel.querySelector('.historico-max').textContent = usd(geometry.max, 0);
      panel.querySelector('.historico-min').textContent = usd(geometry.min, 0);
      panel.querySelector('.historico-value').textContent = usd(last[1]);
      const change = panel.querySelector('.historico-change');
      change.dataset.direction = last[1] < first[1] ? 'down' : 'up';
      const context = document.createElement('span');
      context.textContent = ` over ${period === 'todo' ? 'the full period' : period === 'semana' ? 'the last 7 days' : 'the last 30 days'}`;
      change.replaceChildren(document.createTextNode(pct(last[1] / first[1] - 1)), context);
      const times = panel.querySelectorAll('.historico-dates time');
      [first[0], last[0]].forEach((timestamp, i) => { const date = new Date(timestamp).toISOString(); times[i].dateTime = date; times[i].textContent = date.slice(0, 10); });
      panel.querySelectorAll('.historico-legend p').forEach((row, i) => {
        row.querySelector('strong').textContent = usd(last[i + 1]);
        row.querySelector('small').textContent = `${i ? 'Same 10 wallets, proportional 1× copy without dynamic rules' : 'Dynamic model rules'} · from ${usd(first[i + 1])} · ${pct(last[i + 1] / first[i + 1] - 1)}`;
      });
    };
    panel.querySelectorAll('input[type="radio"]').forEach(input => input.addEventListener('change', () => render(input.value)));
    render(panel.querySelector('input:checked').value);
  } catch {
    // The original published archive remains visible if the data file cannot load.
    panel.querySelectorAll('input[type="radio"]').forEach(input => { input.disabled = true; });
  }
}
