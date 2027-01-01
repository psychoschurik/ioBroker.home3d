import assert from 'node:assert/strict';
import test from 'node:test';
import { alignRows, setCentred, staysCentred } from '../frontend/vendor-ext/wall-align';

type P = [number, number];
interface R {
    id: string;
    points: P[];
    wall_centered?: (boolean | null)[] | null;
}
const box = (id: string): R => ({
    id,
    points: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
    ],
});
const shared = [
    { room_id: 'a', edge: 1 },
    { room_id: 'b', edge: 3 },
];
const wall = (left: number, right: number, sources = shared, exterior = false, free?: string) => ({
    left,
    right,
    exterior,
    sources,
    ...(free ? { free } : {}),
});

test('a wall stays centred when one of its rooms says so on that edge', () => {
    const a = box('a');
    const b = box('b');
    assert.equal(staysCentred(shared, [a, b]), false);
    b.wall_centered = [null, null, null, true];
    assert.equal(staysCentred(shared, [a, b]), true);
    // another edge of the room does not count
    b.wall_centered = [true, null, null, null];
    assert.equal(staysCentred(shared, [a, b]), false);
});

test('only a wall that is flush or kept centred has the choice', () => {
    const a = box('a');
    const b = box('b');
    assert.equal(alignRows([wall(0.1, 0.1)], 'a', [a, b]).size, 0);
    assert.equal(alignRows([wall(0, 0.3, [{ room_id: 'a', edge: 1 }], true)], 'a', [a, b]).size, 0);
    assert.equal(alignRows([wall(0.1, 0.1, shared, false, 'f1')], 'a', [a, b]).size, 0);
    const flush = alignRows([wall(0, 0.2)], 'a', [a, b]);
    assert.deepEqual([...flush.keys()], [1]);
    assert.equal(flush.get(1)!.centred, false);
    assert.deepEqual(flush.get(1)!.sources, shared);
    // set in the other room: shown as centred here too
    b.wall_centered = [null, null, null, true];
    assert.equal(alignRows([wall(0.1, 0.1)], 'a', [a, b]).get(1)!.centred, true);
});

test('an edge split into two walls is one row with the room edges of both', () => {
    const rows = alignRows(
        [
            wall(0.2, 0),
            wall(0.1, 0.1, [
                { room_id: 'a', edge: 1 },
                { room_id: 'c', edge: 0 },
            ]),
        ],
        'a',
        [box('a'), box('b'), box('c')],
    );
    assert.equal(rows.size, 1);
    assert.deepEqual(rows.get(1)!.sources, shared);
});

test('centred is set on the edge, flush takes it away in both rooms', () => {
    const a = box('a');
    const b = box('b');
    setCentred([a, b], 'a', 1, shared, true);
    assert.deepEqual(a.wall_centered, [null, true, null, null]);
    assert.equal(b.wall_centered, undefined);
    b.wall_centered = [true, null, null, true];
    setCentred([a, b], 'a', 1, shared, false);
    assert.equal('wall_centered' in a, false);
    assert.deepEqual(b.wall_centered, [true, null, null, null]);
    // an edge the room does not have changes nothing
    setCentred([a, b], 'a', 7, [], true);
    assert.equal('wall_centered' in a, false);
});
