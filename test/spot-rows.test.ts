import assert from 'node:assert/strict';
import test from 'node:test';
import {
    isSpotRow,
    spotDefaults,
    spotGrid,
    spotOffsets,
    spotPoints,
    spotsOf,
    spotSymbol,
    withCount,
    withGap,
    withRowGap,
    withRows,
    type SpotItem,
} from '../frontend/vendor-ext/spot-rows';

const row = (o: Partial<SpotItem> = {}): SpotItem => ({
    type: 'lamp_spots',
    x: 0,
    z: 0,
    rotation: 0,
    w: 1.8,
    d: 0.6,
    spots: 3,
    spot_rows: 1,
    ...o,
});

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('spots: only the two row types', () => {
    assert.equal(isSpotRow('lamp_spots'), true);
    assert.equal(isSpotRow('lamp_spots_floor'), true);
    assert.equal(isSpotRow('lamp_downlight'), false);
    assert.equal(spotsOf({ ...row(), type: 'lamp_downlight' }), null);
    assert.deepEqual(spotDefaults('lamp_downlight'), {});
    assert.deepEqual(spotDefaults('lamp_spots'), { spots: 3, spot_rows: 1 });
    assert.deepEqual(spotDefaults('lamp_spots_floor'), { spots: 4, spot_rows: 1 });
});

test('spots: each in the middle of its cell, half the spacing to the edge', () => {
    const pts = spotOffsets(row());
    assert.equal(pts.length, 3);
    near(pts[0][0], -0.6);
    near(pts[1][0], 0);
    near(pts[2][0], 0.6);
    for (const p of pts) {
        near(p[1], 0);
    }
    const g = spotGrid(row());
    near(g.gapX, 0.6);
    near(g.gapZ, 0.6);
    near(g.r, 0.045);
});

test('spots: rows in the depth, row by row', () => {
    const pts = spotOffsets(row({ w: 1.2, d: 1.2, spots: 2, spot_rows: 2 }));
    assert.deepEqual(
        pts.map(p => p.map(v => Math.round(v * 1000) / 1000)),
        [
            [-0.3, -0.3],
            [0.3, -0.3],
            [-0.3, 0.3],
            [0.3, 0.3],
        ],
    );
});

test('spots: without a number one about every 60 cm, at least one, at most 24', () => {
    assert.equal(spotGrid(row({ spots: null, w: 2.4 })).cols, 4);
    assert.equal(spotGrid(row({ spots: null, w: 0.1 })).cols, 1);
    assert.equal(spotGrid(row({ spots: 100 })).cols, 24);
    assert.equal(spotGrid(row({ spot_rows: null })).rows, 1);
});

test('spots: smaller when they stand close, floor spots smaller than ceiling spots', () => {
    near(spotGrid(row({ w: 0.3, spots: 3 })).r, 0.04);
    near(spotGrid(row({ type: 'lamp_spots_floor' })).r, 0.035);
});

test('spots: turned with the item', () => {
    const pts = spotPoints(row({ x: 2, z: 1, rotation: 90 }));
    near(pts[0][0], 2);
    near(pts[0][1], 0.4);
    near(pts[2][0], 2);
    near(pts[2][1], 1.6);
});

test('spots: the form keeps the spacing and changes the size', () => {
    assert.deepEqual(withCount(row(), 5), { spots: 5, spot_rows: 1, w: 3 });
    assert.deepEqual(withGap(row(), 0.8), { spots: 3, spot_rows: 1, w: 2.4 });
    // one row turning into two: the rows as far apart as the spots
    assert.deepEqual(withRows(row({ d: 0.2 }), 2), { spots: 3, spot_rows: 2, d: 1.2 });
    assert.deepEqual(withRows(row({ d: 1, spot_rows: 2 }), 3), { spots: 3, spot_rows: 3, d: 1.5 });
    assert.deepEqual(withRowGap(row({ d: 1.2, spot_rows: 2 }), 0.4), { spots: 3, spot_rows: 2, d: 0.8 });
    // at least 5 cm apart
    assert.deepEqual(withGap(row(), 0), { spots: 3, spot_rows: 1, w: 0.15 });
});

test('spots: the plan symbol joins the spots of a row and the rows', () => {
    const lines: number[][] = [];
    let dots = 0;
    let rings = 0;
    spotSymbol(row({ w: 1.2, d: 1.2, spots: 2, spot_rows: 2 }), {
        circle: (_x, _z, _r, cls) => (cls ? dots++ : rings++),
        line: (x0, z0, x1, z1) => lines.push([x0, z0, x1, z1]),
    });
    assert.equal(dots, 4);
    assert.equal(rings, 4);
    // two rows and the line between them
    assert.equal(lines.length, 3);
});
