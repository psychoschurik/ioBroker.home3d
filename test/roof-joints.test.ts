import assert from 'node:assert/strict';
import test from 'node:test';
import { isCovered, type Cover, type Pt3 } from '../frontend/vendor-ext/roof-joints';

// a slope rising from 3 m at z = 0 to 6 m at z = 3, over x = 0 … 10; the same slope on its gable overhang
const slope = (x0: number, x1: number): Pt3[] => [
    [x0, 0, 3],
    [x1, 0, 3],
    [x1, 3, 6],
    [x0, 3, 6],
];
const body: Cover = { poly: slope(0, 10), depth: Infinity };
const overhang: Cover = { poly: slope(10, 10.3), depth: 0.14 };

test('roof joints: over its walls a roof hides everything below it, nothing above or beside it', () => {
    assert.equal(isCovered([body], 5, 2, 1), true);
    assert.equal(isCovered([body], 5, 4.1, 1), false);
    assert.equal(isCovered([body], 5, 2, -0.2), false);
    assert.equal(isCovered([body], 10.2, 2, 1), false);
    // on its rim counts as under it
    assert.equal(isCovered([body], 10, 2, 1), true);
});

test('roof joints: an edge lying on it stays, an overhang hides only its slab', () => {
    assert.equal(isCovered([body], 5, 3.995, 1), false);
    assert.equal(isCovered([overhang], 10.2, 3.9, 1), true);
    assert.equal(isCovered([overhang], 10.2, 3, 1), false);
});

test('roof joints: either way round, and with corners repeated or in a row', () => {
    const odd: Pt3[] = [[0, 0, 3], [0, 0, 3], [5, 0, 3], [10, 0, 3], [10, 3, 6], [0, 3, 6]];
    for (const poly of [odd, [...odd].reverse()]) {
        assert.equal(isCovered([{ poly, depth: Infinity }], 5, 3.5, 1), true);
        assert.equal(isCovered([{ poly, depth: Infinity }], 5, 4.5, 1), false);
    }
});
