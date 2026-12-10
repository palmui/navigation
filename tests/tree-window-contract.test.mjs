import test from 'node:test';
import assert from 'node:assert/strict';
import { treeOffsets, treeIndexAt, treeWindowIndices } from '../dist/index.js';

test('measured offsets follow the supplied order, including fractional estimates', () => {
  const keys = Object.freeze(['c', 'a', 'b']);
  const measurements = new Map([['a', 2.25], ['c', 10.5]]);
  assert.deepEqual(treeOffsets(keys, measurements, 4.5), [0, 10.5, 12.75, 17.25]);
  assert.deepEqual(keys, ['c', 'a', 'b']);
  assert.deepEqual([...measurements], [['a', 2.25], ['c', 10.5]]);
  assert.equal(treeIndexAt([0, 10.5], -10), 0);
  assert.equal(treeIndexAt([0, 10.5], 100), 0);
});

test('virtual window normalizes overscan, invalid geometry and out-of-range scroll positions', () => {
  const offsets = Object.freeze(Array.from({ length: 21 }, (_, i) => i * 10));
  assert.deepEqual(treeWindowIndices(offsets, 100, 10), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.deepEqual(treeWindowIndices(offsets, 100, 10, invalid), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    assert.deepEqual(treeWindowIndices(offsets, invalid, 20, 0), [0, 1, 2]);
    assert.deepEqual(treeWindowIndices(offsets, 100, invalid, 0), [10]);
  }
  assert.deepEqual(treeWindowIndices(offsets, 100, 10, -2), [10, 11]);
  assert.deepEqual(treeWindowIndices(offsets, 100, 10, 1.9), [9, 10, 11, 12]);
  assert.deepEqual(treeWindowIndices(offsets, -20, 20, 0), [0, 1, 2]);
  assert.deepEqual(treeWindowIndices(offsets, 100, -20, 0), [10]);
  assert.deepEqual(treeWindowIndices(offsets, 999, 10, 0), [19]);
  assert.deepEqual(treeWindowIndices(offsets, 100, 10, 100), Array.from({ length: 20 }, (_, i) => i));
});

test('pinned rows remain numerically ordered, unique, and limited to valid integer indices', () => {
  const offsets = Object.freeze(Array.from({ length: 21 }, (_, i) => i * 10));
  const pinned = Object.freeze([19, 2, 10, 2, 10, -1, 20, 2.5, NaN, Infinity]);
  assert.deepEqual(treeWindowIndices(offsets, 80, 10, 0, pinned), [2, 8, 9, 10, 19]);
  assert.deepEqual(treeWindowIndices([0], 0, 0, 0, pinned), []);
});
