import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMandate } from '../dist/mandate.mjs';

// Regression: agent limits must be validated before creating a local preview.
// Found during Open Hedgefund implementation, 2026-10-07.
const valid = { name: 'My agent', budget: 1000, maxPosition: 5, maxDrawdown: 10, strategies: ['perpetuals'], mode: 'approval' };
test('a bounded mandate can enter the preview without a wallet or transfer', () => {
  const result = validateMandate(valid);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.mandate.mode, 'approval');
  assert.equal(result.mandate.budget, 1000);
});
test('invalid capital, position, drawdown and empty routes are rejected', () => {
  for (const input of [
    { ...valid, budget: 0 }, { ...valid, budget: Infinity }, { ...valid, budget: 'NaN' },
    { ...valid, maxPosition: 101 }, { ...valid, maxDrawdown: -1 },
    { ...valid, strategies: [] }, { ...valid, strategies: ['unknown-protocol'] },
    { ...valid, mode: 'unrestricted' }, { ...valid, name: ' ' },
  ]) {
    assert.equal(validateMandate(input).ok, false, JSON.stringify(input));
  }
});
test('preview accepts known strategy routes and normalizes numeric form values', () => {
  const result = validateMandate({ ...valid, budget: '2500', strategies: ['radar', 'preipo', 'yield', 'loans', 'airdrops', 'perpetuals'] });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.mandate.budget, 2500);
  assert.deepEqual(result.mandate.strategies, ['radar', 'preipo', 'yield', 'loans', 'airdrops', 'perpetuals']);
});
