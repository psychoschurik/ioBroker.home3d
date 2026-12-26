// The hem on the floor along the walls (frontend/vendor-ext/wall-shade.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { drawHems, type HemEdge, type HemPart, type Vec2 } from '../frontend/vendor-ext/wall-shade';

const W = 0.42;
const draw = (parts: HemPart[], edges: HemEdge[] = parts): Vec2[] => {
    const out: Vec2[] = [];
    drawHems(parts, edges, W, p => out.push(...p));
    return out;
};
const part = (a: Vec2, b: Vec2, cutA = false, cutB = false): HemPart => ({ a, b, cutA, cutB });

test('along a wall the hem keeps its width, beside an opening it runs out in a curve', () => {
    assert.equal(draw([part([0, 0], [3, 0])]).length, 6);
    const end = draw([part([0, 0], [3, 0], false, true)]);
    assert.ok(end.some(p => p[0] > 3.4) && end.some(p => Math.abs(p[1] + W) < 1e-9));
    assert.ok(end.filter(p => p[0] > 3).every(p => Math.hypot(p[0] - 3, p[1]) <= W + 1e-9));
});

test('a short piece between a corner and a door casts no bar into the room', () => {
    // a long wall, its outer corner at (3, 0), 10 cm of wall around the corner, then a door
    const long = part([0, 0], [3, 0]);
    const stub = part([3, 0], [3, 0.1], false, true);
    const all = draw([long, stub], [long, { a: [3, 0], b: [3, 2] }]);
    assert.ok(all.every(p => p[0] <= 3 + 0.1 + 1e-9));
    assert.ok(all.some(p => Math.abs(p[1] + W) < 1e-9));
});

test('an outer corner between two long walls is filled once', () => {
    const one = part([0, 0], [3, 0]);
    const two = part([3, 0], [3, 3]);
    assert.equal(draw([one, two]).length, 2 * 6 + 5 * 3);
});
