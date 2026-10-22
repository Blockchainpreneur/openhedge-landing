export function validateMandate(input) {
  const errors = [];
  const name = String(input?.name ?? '').trim();
  const budget = Number(input?.budget);
  const maxPosition = Number(input?.maxPosition);
  const maxDrawdown = Number(input?.maxDrawdown);
  const allowed = new Set(['perpetuals', 'radar', 'preipo', 'yield', 'loans', 'airdrops']);
  const strategies = Array.isArray(input?.strategies) ? [...new Set(input.strategies)] : [];
  if (!name || name.length > 40) errors.push('Give your agent a name between 1 and 40 characters long.');
  if (!Number.isFinite(budget) || budget < 100 || budget > 1000000) errors.push('Choose a preview budget between 100 and 1,000,000 USDC.');
  if (!Number.isFinite(maxPosition) || maxPosition < 1 || maxPosition > 25) errors.push('Limit each position to 1–25% of your budget.');
  if (!Number.isFinite(maxDrawdown) || maxDrawdown < 1 || maxDrawdown > 30) errors.push('Set a portfolio decline alert between 1% and 30%.');
  if (!strategies.length || strategies.some(route => !allowed.has(route))) errors.push('Select at least one supported strategy.');
  if (!['approval', 'bounded'].includes(input?.mode)) errors.push('These agent settings are unsupported.');
  return errors.length ? { ok: false, errors } : { ok: true, mandate: { name, budget, maxPosition, maxDrawdown, strategies, mode: input.mode } };
}
