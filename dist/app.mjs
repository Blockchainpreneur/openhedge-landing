import { validateMandate } from './mandate.mjs';

const dialog = document.querySelector('#fund-dialog');
const evidence = document.querySelector('#performance-dialog');
const form = document.querySelector('#mandate-form');
const result = document.querySelector('#mandate-result');
const openers = new WeakMap();

// Keep the action in reach on mobile without duplicating a visible card CTA.
const mobileFund = document.querySelector('.mobile-fund-bar');
if (mobileFund && 'IntersectionObserver' in window) {
  const visible = new Set();
  const closingCard = document.querySelector('#access');
  let closingVisible = false;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === closingCard) { closingVisible = entry.isIntersecting; continue; }
      if (entry.isIntersecting && entry.intersectionRatio >= .65) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    mobileFund.hidden = closingVisible || visible.size > 0;
  }, { threshold: [0, .65, 1] });
  document.querySelectorAll('.card [data-fund]:not(.strategy-card)').forEach(button => observer.observe(button));
  if (closingCard) observer.observe(closingCard);
}

function openDialog(target, opener) {
  openers.set(target, opener);
  target.showModal();
}
// Funding links navigate directly; strategy buttons keep their previews.
document.querySelectorAll('button[data-fund]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.strategy) {
    for (const option of form.querySelectorAll('[name="strategy"]')) option.checked = option.value === button.dataset.strategy;
    form.hidden = false;
    result.hidden = true;
    document.querySelector('#form-errors').hidden = true;
  }
  openDialog(dialog, button);
  (form.hidden ? document.querySelector('#edit-mandate') : form.elements.name).focus();
}));
document.querySelectorAll('[data-evidence]').forEach(button => button.addEventListener('click', () => openDialog(evidence, button)));
document.querySelectorAll('dialog').forEach(target => {
  target.querySelector('[data-close]').addEventListener('click', () => target.close());
  target.addEventListener('close', () => openers.get(target)?.focus());
  target.addEventListener('click', event => {
    if (event.target !== target) return;
    const bounds = target.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) target.close();
  });
  // Preserve native dialog scrolling without changing Quant's scroll engine.
  for (const event of ['wheel', 'touchstart', 'touchmove', 'keydown']) target.addEventListener(event, e => e.stopPropagation());
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(form);
  const checked = validateMandate({ name: values.get('name'), budget: values.get('budget'), maxPosition: values.get('maxPosition'), maxDrawdown: values.get('maxDrawdown'), mode: values.get('mode'), strategies: values.getAll('strategy') });
  const error = document.querySelector('#form-errors');
  error.hidden = checked.ok;
  if (!checked.ok) { error.textContent = checked.errors.join(' '); return; }
  const mandate = checked.mandate;
  document.querySelector('#result-name').textContent = mandate.name;
  const names = { perpetuals: 'Hyperliquid', radar: 'Low-cap radar', preipo: 'Pre-IPO research', yield: 'DeFi yields', loans: 'Lending & loans', airdrops: 'Airdrops' };
  const rows = [['Preview budget', `${mandate.budget.toLocaleString('en-US')} USDC`], ['Agent focus', 'Continuous opportunity discovery'], ['Max position', `${mandate.maxPosition}%`], ['Portfolio decline alert', `${mandate.maxDrawdown}%`], ['Opportunity paths', mandate.strategies.map(s => names[s]).join(', ')]];
  document.querySelector('#result-values').replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('p');
    const key = document.createElement('strong'); key.textContent = `${label}: `;
    row.append(key, document.createTextNode(value)); return row;
  }));
  form.hidden = true; result.hidden = false;
  document.querySelector('#edit-mandate').focus();
});
document.querySelector('#edit-mandate').addEventListener('click', () => {
  result.hidden = true; form.hidden = false; form.elements.name.focus();
});
evidence.querySelectorAll('[data-range]').forEach(button => button.addEventListener('click', () => {
  evidence.querySelectorAll('[data-period]').forEach(panel => { panel.hidden = panel.dataset.period !== button.dataset.range; });
  evidence.querySelectorAll('[data-range]').forEach(control => {
    const active = control === button;
    control.setAttribute('aria-pressed', String(active));
    control.classList.toggle('pill-solid', active);
  });
}));


// Product examples illustrate the workflow without implying a live account.
const agentDemo = document.querySelector('[data-agent-demo]');
const examples = {
  hyperliquid: {
    market: 'BTC perpetual', logo: 'hyperliquid.svg', brand: 'Hyperliquid',
    intelligence: 'Specialist positions + order-book depth',
    checks: 'Liquidity · funding · total route cost',
    log: 'Reading specialist positions', outcome: 'Position tracked. Route prepared.',
  },
  radar: {
    market: 'New-pair discovery', logo: 'fomo.svg', brand: 'Fomo',
    intelligence: 'Independent wallet demand + social traction',
    checks: 'Token identity · liquidity · retained buyers',
    log: 'Analyzing new pairs and wallet activity', outcome: 'Noise filtered. Candidates compared.',
  },
  yield: {
    market: 'USDC lending', logo: 'aave.svg', brand: 'Aave',
    intelligence: 'Lending rates + collateral conditions',
    checks: 'Route cost · borrowing rate · liquidation exposure',
    log: 'Comparing lending and reward routes', outcome: 'Rates compared. Yield path prepared.',
  },
};
agentDemo?.querySelectorAll('[data-scenario]').forEach(button => button.addEventListener('click', () => {
  const example = examples[button.dataset.scenario];
  if (!example) return;
  agentDemo.dataset.agentDemo = button.dataset.scenario;
  for (const control of agentDemo.querySelectorAll('[data-scenario]')) control.setAttribute('aria-pressed', String(control === button));
  for (const key of ['market', 'intelligence', 'checks', 'log', 'outcome']) agentDemo.querySelector(`[data-demo-${key}]`).textContent = example[key];
  const logo = agentDemo.querySelector('[data-demo-logo]');
  logo.src = `/assets/integrations/${example.logo}`;
  logo.alt = example.brand;
}));

// Extra motion runs only where the reader can see it. Values and axes stay fixed.
const motionSurfaces = [...document.querySelectorAll('.motion-surface')];
const inView = new Set();
const updateMotion = () => {
  for (const surface of motionSurfaces) {
    const motion = !document.hidden && inView.has(surface) ? 'running' : 'paused';
    if (surface.dataset.motion !== motion) surface.dataset.motion = motion;
  }
};
if ('IntersectionObserver' in window) {
  const motionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) inView.add(entry.target);
      else inView.delete(entry.target);
    }
    updateMotion();
  }, { rootMargin: '60px', threshold: 0 });
  motionSurfaces.forEach(surface => motionObserver.observe(surface));
  document.addEventListener('visibilitychange', updateMotion);
}
