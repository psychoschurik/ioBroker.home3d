import assert from 'node:assert/strict';
import test from 'node:test';
import { cutTriangle, GABLE_STEP, gableWindow, insetPolygon, swingSash } from '../frontend/vendor-ext/gable-window';
import { roofTops } from '../frontend/vendor-ext/gable-glass';
import type { Pt } from '../frontend/vendor-ext/porthole';

const area = (p: Pt[]): number =>
    p.reduce((n, a, i) => n + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;
const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
// a slope rising from 0.6 m to 2.1 m over a window 1.5 m wide
const slope = roofTops(1.5, s => 0.6 + s, GABLE_STEP);

test('gable window: a triangle from its sill up to the slope', () => {
    const g = gableWindow(slope, 1.5, 0.6, 3)!;
    assert.equal(g.outline.length, 3);
    near(area(g.outline), (1.5 * 1.5) / 2);
    near(g.top, 2.1);
    assert.equal(g.sill, 0.6);
    assert.equal(g.capped, false);
    assert.equal(g.tallStart, false);
});

test('gable window: its height ends it below the roof, a higher roof leaves upright sides', () => {
    const capped = gableWindow(slope, 1.5, 0.6, 1)!;
    assert.equal(capped.capped, true);
    near(capped.top, 1.6);
    assert.equal(capped.outline.length, 4);
    near(area(capped.outline), 1.5 - 0.5);
    const trapezium = gableWindow(
        roofTops(2, s => 2 - s * 0.5, GABLE_STEP),
        2,
        0.5,
        3,
    )!;
    assert.equal(trapezium.outline.length, 4);
    assert.equal(trapezium.tallStart, true);
    // under the ridge: five corners, no side is taller
    const ridge = gableWindow(
        roofTops(2, s => 3 - Math.abs(s - 1), GABLE_STEP),
        2,
        0.5,
        3,
    )!;
    assert.equal(ridge.outline.length, 5);
    assert.equal(ridge.tallStart, null);
});

test('gable window: no room under the roof', () => {
    assert.equal(
        gableWindow(
            roofTops(1, () => 0.7, GABLE_STEP),
            1,
            0.6,
            2,
        ),
        null,
    );
});

test('gable window: frame and sash are equally wide all round, also along the slope', () => {
    const g = gableWindow(slope, 1.5, 0.6, 3)!;
    const inner = insetPolygon(g.outline, 0.06);
    assert.equal(inner.length, 3);
    const [a, b] = [inner[1], inner[2]];
    // distance of the inner slope from the outer one (45°)
    const top = inner.reduce((p, q) => (q[1] > p[1] ? q : p));
    near((0.6 + top[0] - top[1]) / Math.SQRT2, 0.06);
    assert.ok(a && b);
    // the low end of a trapezium (4 cm) has no room for the frame: it falls away, nothing crosses
    const low = gableWindow(
        roofTops(1.5, s => 0.64 + s, GABLE_STEP),
        1.5,
        0.6,
        3,
    )!;
    const ring = insetPolygon(low.outline, 0.06);
    assert.equal(ring.length, 3);
    assert.ok(area(ring) > 0);
    assert.ok(insetPolygon(g.outline, 2).length < 3);
});

test('gable window: under a valley the frame follows the dip', () => {
    const valley = (low: number): number[] => roofTops(2, s => low + Math.abs(s - 1), GABLE_STEP);
    const g = gableWindow(valley(1.5), 2, 0.5, 3)!;
    assert.equal(g.outline.length, 5);
    const inner = insetPolygon(g.outline, 0.06);
    assert.equal(inner.length, 5);
    // straight below the valley, by the frame's width across the 45° slopes
    const dip = inner.find(p => Math.abs(p[0] - 1) < 1e-6)!;
    near(dip[1], 1.5 - 0.06 * Math.SQRT2);
    near(Math.min(...inner.map(p => p[0])), 0.06);
    near(Math.max(...inner.map(p => p[0])), 1.94);
    // a valley down to the sill leaves no single window
    assert.equal(gableWindow(valley(0.4), 2, 0.5, 3), null);
});

test('gable window: a triangle across the cut is split there, its area kept', () => {
    const parts: { tri: number[][]; above: boolean }[] = [];
    cutTriangle([0, 0, 0.5], [2, 0, 0.5], [2, 0, 2.5], 1.5, (a, b, c, above) => parts.push({ tri: [a, b, c], above }));
    assert.equal(parts.length, 3);
    for (const { tri, above } of parts) {
        assert.ok(tri.every(p => (above ? p[2] >= 1.5 - 1e-9 : p[2] <= 1.5 + 1e-9)));
    }
    near(
        parts.reduce((n, { tri }) => n + area(tri.map((p): Pt => [p[0], p[2]])), 0),
        2,
    );
});

test('gable window: the sash turns about its tall side and tilts about its bottom edge', () => {
    const ring = gableWindow(slope, 1.5, 0.6, 3)!.outline;
    const turned = swingSash(ring, 0.1, { turn: Math.PI / 2, tilt: 0, atStart: false });
    // the tall side stays, the tip swings into the room
    const hinge = turned(1.5, 0.1, 2.1);
    [1.5, 0.1, 2.1].forEach((v, i) => near(hinge[i], v));
    const tip = turned(0, 0.1, 0.6);
    [1.5, 1.6, 0.6].forEach((v, i) => near(tip[i], v));
    const tilted = swingSash(ring, 0.1, { turn: 0, tilt: 0.2, atStart: false });
    near(tilted(0, 0.1, 0.6)[1], 0.1);
    assert.ok(tilted(1.5, 0.1, 2.1)[1] > 0.35, 'its top leans into the room');
});
