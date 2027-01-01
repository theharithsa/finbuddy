import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate } from '../shared/split-allocation';
test('paise and percentage remainders are deterministic', () => {
  assert.deepEqual(allocate(1000, 'equal', [0, 0]), [33334, 33333, 33333]);
  assert.deepEqual(allocate(1000, 'percent', [20, 30]), [50000, 20000, 30000]);
  assert.deepEqual(allocate(10.01, 'percent', [33.33, 33.33]), [334, 334, 333]);
  assert.deepEqual(allocate(100, 'amount', [7.02, 9.35]), [8363, 702, 935]);
  assert.equal(allocate(100, 'percent', [80, 20]), null);
  assert.equal(allocate(0.02, 'equal', [0, 0]), null);
  assert.equal(allocate(100, 'amount', [1.234]), null);
  assert.equal(allocate(100, 'percent', [-50]), null);
});
