// The plan on paper (plan-print.ts): which scale and orientation a floor gets, where its table goes, the outer dimension
// chain, the door and window symbols in metres and where a room's name goes.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vec2 } from '../frontend/vendor-ext/living-area';
import {
    chainValues,
    clipSegment,
    drawingSpace,
    labelPoint,
    openingSymbol,
    outerCorners,
    planSheets,
    scaleFor,
    type PrintFloor,
    type PrintSetup,
    type PrintWall,
} from '../frontend/vendor-ext/plan-print';

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

const floorOf = (id: string, w: number, d: number): PrintFloor => ({
    id,
    name: id,
    rooms: [{ id: `${id}-r`, name: 'Raum', points: rect(0, 0, w, d) }],
    outdoor: [],
    walls: [],
    openings: [],
    furniture: [],
    stairs: [],
    treads: [],
    holes: [],
    headroom: [],
});

const setup: PrintSetup = { paper: 'a4', scale: 100, furniture: true, table: true };

test('a floor keeps the scale asked for when it fits, else the next that does', () => {
    const space = drawingSpace('a4', true);
    assert.deepEqual(space, [277, 162]);
    assert.equal(scaleFor({ x0: 0, z0: 0, x1: 12, z1: 10 }, space, 100), 100);
    assert.equal(scaleFor({ x0: 0, z0: 0, x1: 30, z1: 20 }, space, 100), 200);
    assert.equal(scaleFor({ x0: 0, z0: 0, x1: 12, z1: 10 }, space, 50), 100);
    assert.equal(scaleFor({ x0: 0, z0: 0, x1: 5, z1: 4 }, space, 50), 50);
});

test('the orientation that keeps the scale on most floors, landscape when both do', () => {
    const tall = planSheets([floorOf('a', 8, 16)], setup, () => 3);
    assert.equal(tall.landscape, false);
    assert.equal(tall.sheets[0].scale, 100);
    const wide = planSheets([floorOf('a', 16, 8), floorOf('b', 10, 8)], setup, () => 3);
    assert.equal(wide.landscape, true);
    assert.deepEqual(
        wide.sheets.map(s => s.scale),
        [100, 100],
    );
    // nothing drawn: no sheet
    assert.equal(planSheets([{ ...floorOf('c', 1, 1), rooms: [] }], setup, () => 0).sheets.length, 0);
});

test('the table beside the drawing, below it, or on a sheet of its own', () => {
    assert.equal(planSheets([floorOf('a', 10, 8)], setup, () => 6).sheets[0].table, 'right');
    // too wide for the table beside it, room enough below
    assert.equal(planSheets([floorOf('a', 22, 6)], setup, () => 6).sheets[0].table, 'below');
    // fills the sheet
    assert.equal(planSheets([floorOf('a', 25, 14)], setup, () => 6).sheets[0].table, 'page');
    assert.equal(planSheets([floorOf('a', 10, 8)], { ...setup, table: false }, () => 6).sheets[0].table, null);
});

test('the outer dimension chain stops at the corners of the outer faces', () => {
    // an outer wall along z = 0 from x 0 to 6, its room below (on its left), the outer face 0.3 m above
    const wall: PrintWall = {
        a: [0, 0],
        b: [6, 0],
        right: 0.3,
        exterior: true,
        points: [
            [-0.3, -0.3],
            [6.3, -0.3],
            [6.1, 0.1],
            [-0.1, 0.1],
        ],
    };
    assert.deepEqual(outerCorners([wall]), [
        [-0.3, -0.3],
        [6.3, -0.3],
    ]);
    assert.deepEqual(outerCorners([{ ...wall, exterior: false }]), []);
    assert.deepEqual(chainValues([0, 6.3, 3, 3.002, -0.3, 6.3]), [-0.3, 0, 3, 6.3]);
});

test('a door swings from its hinge into the room, a window has its panes in the middle of the wall', () => {
    const door = openingSymbol({
        type: 'door',
        p0: [0, 0],
        p1: [0.9, 0],
        n: [0, 1],
        across: [0.12, 0.12],
        style: 'swing',
        hingeAtP0: true,
        out: false,
        two: false,
    });
    assert.equal(door[0].kind, 'gap');
    assert.deepEqual(door[1], { kind: 'arc', hinge: [0, 0.12], leaf: [0, 1.02], free: [0.9, 0.12] });
    const outward = openingSymbol({ type: 'door', p0: [0, 0], p1: [0.9, 0], n: [0, 1], across: [0.12, 0.12], style: 'swing', hingeAtP0: false, out: true, two: false });
    const arc = outward[1] as { hinge: Vec2; leaf: Vec2 };
    assert.deepEqual(arc.hinge, [0.9, -0.12]);
    assert.ok(Math.abs(arc.leaf[1] + 1.02) < 1e-9);
    const win = openingSymbol({ type: 'window', p0: [0, 0], p1: [1.2, 0], n: [0, 1], across: [0.2, 0.1], style: 'swing', hingeAtP0: true, out: false, two: true });
    assert.deepEqual(
        win.map(p => p.kind),
        ['gap', 'line', 'line', 'line'],
    );
    const pane = win[1] as { a: Vec2 };
    assert.ok(Math.abs(pane.a[1] - (0.05 + 0.035)) < 1e-9);
    // sidelights: the leaf between them, their glass beside it
    const lit = openingSymbol({
        type: 'door',
        p0: [0, 0],
        p1: [1.5, 0],
        n: [0, 1],
        across: [0.12, 0.12],
        style: 'swing',
        hingeAtP0: true,
        out: false,
        two: false,
        leaf: [
            [0, 0],
            [1, 0],
        ],
        panes: [
            [
                [1, 0],
                [1.5, 0],
            ],
        ],
    });
    assert.deepEqual(
        lit.map(p => p.kind),
        ['gap', 'line', 'line', 'arc'],
    );
    assert.deepEqual((lit[3] as { free: Vec2 }).free, [1, 0.12]);
});

test('where a room name goes, and a line cut to the drawing', () => {
    assert.deepEqual(labelPoint(rect(0, 0, 4, 2)), [2, 1]);
    // an L: its centroid lies outside, the name goes inside
    const l: Vec2[] = [
        [0, 0],
        [6, 0],
        [6, 1],
        [1, 1],
        [1, 6],
        [0, 6],
    ];
    const p = labelPoint(l);
    assert.ok((p[0] < 1 && p[1] < 6) || (p[1] < 1 && p[0] < 6), String(p));
    assert.deepEqual(clipSegment([-2, 1], [6, 1], { x0: 0, z0: 0, x1: 4, z1: 2 }), [
        [0, 1],
        [4, 1],
    ]);
    assert.equal(clipSegment([-2, 5], [6, 5], { x0: 0, z0: 0, x1: 4, z1: 2 }), null);
});

test('a room name keeps clear of the stair hole', () => {
    // a hall of 6 × 3 m with the hole of the stair in its middle: the name with its area (1.6 × 0.6 m) goes beside it
    const hall = rect(0, 0, 6, 3);
    const hole = rect(2.2, 0.8, 3.8, 2.2);
    const p = labelPoint(hall, [hole], [1.6, 0.6]);
    const [hw, hh] = [0.8, 0.3];
    const overlaps = p[0] + hw > 2.2 && p[0] - hw < 3.8 && p[1] + hh > 0.8 && p[1] - hh < 2.2;
    assert.ok(!overlaps, String(p));
    assert.ok(p[0] - hw >= 0 && p[0] + hw <= 6 && p[1] - hh >= 0 && p[1] + hh <= 3, String(p));
    // nothing in the way: the middle as before
    assert.deepEqual(labelPoint(hall, [], [1.6, 0.6]), [3, 1.5]);
    // a stair elsewhere in the room changes nothing
    assert.deepEqual(labelPoint(hall, [rect(4.5, 0, 6, 1)], [1.6, 0.6]), [3, 1.5]);
    // no room for the label beside it: at least not on the hole, as far from it and the walls as can be
    const small = rect(0, 0, 2, 1);
    const q = labelPoint(small, [rect(0.6, 0.2, 1.4, 0.8)], [1.6, 0.6]);
    assert.ok(!(q[0] > 0.6 && q[0] < 1.4 && q[1] > 0.2 && q[1] < 0.8), String(q));
});

test('where two outer walls meet in line (an inner wall joins them), the chain does not stop', () => {
    const wall = (x0: number, x1: number): PrintWall => ({
        a: [x0, 0],
        b: [x1, 0],
        right: 0.3,
        exterior: true,
        points: [
            [x0, -0.3],
            [x1, -0.3],
            [x1, 0],
            [x0, 0],
        ],
    });
    assert.deepEqual(outerCorners([wall(0, 3), wall(3, 6)]), [
        [0, -0.3],
        [6, -0.3],
    ]);
});
