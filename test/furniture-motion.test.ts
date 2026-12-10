import assert from 'node:assert/strict';
import test from 'node:test';
import {
    BED_TILT,
    DESK_HIGH,
    DESK_LOW,
    deskShare,
    deskTop,
    FRIDGE_SWING,
    fridgeBody,
    fridgeDoors,
    fridgeMoves,
    fridgeSplit,
    liftDrop,
    motionBase,
    motionKind,
    motionPart,
    motionShare,
    motionState,
    movingParts,
    moves,
    partCount,
    restShare,
    screenMoves,
    screenShift,
    type MotionColors,
    type MotionDraw,
    type MotionEdges,
    type MotionItem,
    type MovingDraw,
} from '../frontend/vendor-ext/furniture-motion';

const st = (state: string, attributes: Record<string, unknown> = {}): { state: string; attributes: Record<string, unknown> } => ({
    state,
    attributes,
});

const item = (type: string, more: Partial<MotionItem> = {}): MotionItem => ({ id: 'f1', type, w: 1, d: 0.6, h: 0.75, motion: 'sensor.x', ...more });

test('the kinds of furniture that move, and only with a datapoint', () => {
    assert.equal(motionKind('desk'), 'desk');
    assert.equal(motionKind('tv_board'), 'lift');
    assert.equal(motionKind('bed'), 'bed');
    assert.equal(motionKind('wardrobe'), 'doors');
    assert.equal(motionKind('sideboard'), 'doors');
    assert.equal(motionKind('dresser'), 'drawers');
    assert.equal(motionKind('nightstand'), 'drawers');
    assert.equal(motionKind('sofa'), null);
    assert.equal(moves({ type: 'desk', motion: 'sensor.h' }), true);
    assert.equal(moves({ type: 'desk', motion: null }), false);
    assert.equal(moves({ type: 'desk', motion: 'none' }), false);
    assert.equal(moves({ type: 'sofa', motion: 'sensor.h' }), false);
});

test('a contact, a switch and a cover say open or shut, a position how far', () => {
    assert.equal(motionShare('doors', st('on')), 1);
    assert.equal(motionShare('doors', st('off')), 0);
    assert.equal(motionShare('doors', st('open')), 1);
    assert.equal(motionShare('lift', st('closed')), 0);
    assert.equal(motionShare('lift', st('open', { current_position: 40 })), 0.4);
    assert.equal(motionShare('bed', st('55', { unit_of_measurement: '%' })), 0.55);
    assert.equal(motionShare('bed', st('30', { unit_of_measurement: '°' })), 30 / BED_TILT);
    assert.equal(motionShare('doors', st('0.5')), 0.5);
    assert.equal(motionShare('doors', st('80')), 0.8);
    assert.equal(motionShare('doors', st('ajar')), null);
    assert.equal(motionShare('doors', st('')), null);
});

test('a desk reads its height in cm, mm or m, with or without a unit', () => {
    const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
    near(motionShare('desk', st('62', { unit_of_measurement: 'cm' })), 0);
    near(motionShare('desk', st('127', { unit_of_measurement: 'cm' })), 1);
    near(motionShare('desk', st('945', { unit_of_measurement: 'mm' })), deskShare(0.945));
    near(motionShare('desk', st('1.1', { unit_of_measurement: 'm' })), deskShare(1.1));
    near(motionShare('desk', st('100')), deskShare(1));
    near(motionShare('desk', st('1050')), deskShare(1.05));
    near(motionShare('desk', st('1.2')), deskShare(1.2));
    near(motionShare('desk', st('0.5')), 0.5);
    near(motionShare('desk', st('50', { unit_of_measurement: '%' })), 0.5);
    // out of its travel: at its end
    assert.equal(motionShare('desk', st('40', { unit_of_measurement: 'cm' })), 0);
    assert.equal(deskTop(0), DESK_LOW);
    assert.equal(deskTop(1), DESK_HIGH);
    assert.equal(deskTop(2), DESK_HIGH);
});

test('where the part goes: the share, turned round, a run, or its rest without a value', () => {
    const desk = item('desk', { h: 0.75 });
    assert.deepEqual(motionState(desk, undefined), { out: restShare(desk), moving: 0, time: 20 });
    assert.ok(Math.abs(restShare(desk) - deskShare(0.75)) < 1e-9);
    assert.equal(motionState(desk, st('unavailable')).out, restShare(desk));
    assert.equal(motionState(item('wardrobe'), st('unknown')).out, 0);
    assert.equal(motionState(item('wardrobe'), st('on')).out, 1);
    assert.equal(motionState(item('wardrobe', { motion_invert: true }), st('on')).out, 0);
    assert.equal(motionState(item('tv_board'), st('opening')).moving, 1);
    assert.equal(motionState(item('tv_board'), st('opening')).out, null);
    assert.equal(motionState(item('tv_board', { motion_invert: true }), st('closing')).moving, 1);
    // a cover that tells its position while it runs: the position
    assert.equal(motionState(item('tv_board'), st('opening', { current_position: 30 })).out, 0.3);
    // a text it cannot read: at rest
    assert.equal(motionState(item('bed'), st('flat')).out, 0);
});

test('doors and drawers: how many, and which move', () => {
    assert.equal(partCount('wardrobe', 1, 2), 2);
    assert.equal(partCount('wardrobe', 2, 2), 4);
    assert.equal(partCount('sideboard', 1.8, 0.8), 4);
    assert.equal(partCount('tall_cabinet', 0.6, 2), 1);
    assert.equal(partCount('dresser', 1, 0.9), 4);
    assert.equal(partCount('nightstand', 0.5, 0.55), 1);
    assert.equal(partCount('desk', 1.4, 0.75), 0);
    assert.deepEqual(movingParts(item('wardrobe', { w: 2 })), [0, 1, 2, 3]);
    assert.deepEqual(movingParts(item('wardrobe', { w: 2, motion_part: 3 })), [2]);
    // a door that is not there any more (the wardrobe got narrower): all of them
    assert.deepEqual(movingParts(item('wardrobe', { w: 1, motion_part: 3 })), [0, 1]);
    assert.deepEqual(movingParts(item('dresser', { h: 0.9 })), [0]);
    assert.deepEqual(movingParts(item('dresser', { h: 0.9, motion_part: 4 })), [3]);
    assert.deepEqual(movingParts(item('nightstand')), [0]);
    assert.deepEqual(movingParts(item('desk')), []);
});

test("a desk's monitor rides with its top, a lift's TV sinks into its board", () => {
    const desk = item('desk', { h: 0.75 });
    assert.ok(Math.abs(screenShift(desk, 1) - (DESK_HIGH - 0.75)) < 1e-9);
    assert.ok(Math.abs(screenShift(desk, restShare(desk))) < 1e-9);
    const lift = item('tv_board', { w: 1.6, h: 0.8 });
    assert.equal(screenShift(lift, 1), 0);
    assert.ok(Math.abs(screenShift(lift, 0) + liftDrop(1.6, 0.8)) < 1e-9);
    assert.equal(screenShift(item('wardrobe'), 1), 0);
    // a board high enough hides the whole screen; a low one as far as it can
    assert.ok(Math.abs(liftDrop(1.6, 0.8) - (1.28 * 0.56 + 0.12)) < 1e-9);
    assert.equal(liftDrop(1.6, 0.4), 0.46);
    assert.equal(screenMoves([lift, item('wardrobe', { id: 'f2' })], new Set(['f1'])), true);
    assert.equal(screenMoves([lift], new Set(['f2'])), false);
    assert.equal(screenMoves([item('wardrobe')], new Set(['f1'])), false);
    assert.equal(screenMoves([item('desk', { motion: null })], new Set(['f1'])), false);
});

/** A builder that notes what is drawn: boxes with their heights and depths, turns and tilts. */
function recorder(): { draw: MovingDraw; boxes: number[][]; turns: number[]; tilts: number[] } {
    const boxes: number[][] = [];
    const turns: number[] = [];
    const tilts: number[] = [];
    const make = (): MotionDraw => ({
        box: (x0, x1, y0, y1, z0, z1) => void boxes.push([x0, x1, y0, y1, z0, z1]),
        pad: (x0, x1, y0, y1, z0, z1) => void boxes.push([x0, x1, y0, y1, z0, z1]),
        loft: () => undefined,
        lyingCyl: () => undefined,
        seg: () => undefined,
        rotated: (_cx, _cz, deg) => {
            turns.push(deg);
            return make();
        },
    });
    const draw = Object.assign(make(), {
        tilted: (_y: number, _z: number, deg: number, part: () => void) => {
            tilts.push(deg);
            part();
        },
    });
    return { draw, boxes, turns, tilts };
}

const C: MotionColors = { body: 1, bodyTop: 2, fabricTop: 3, cushion: 4, wood: 5, woodTop: 6, white: 7, whiteTop: 8, metal: 9, dark: 10 };
const E = { furn: null, faint: null, glow: null } as unknown as MotionEdges;

test("the desk's top rides between its lowest and highest height", () => {
    const desk = item('desk', { w: 1.4, d: 0.7 });
    const top = (t: number) => {
        const r = recorder();
        motionPart(r.draw, C, desk, 1.4, 0.7, 0.75, t);
        return Math.max(...r.boxes.filter(b => b[1] - b[0] >= 1.4 - 1e-9).map(b => b[3]));
    };
    assert.ok(Math.abs(top(0) - DESK_LOW) < 1e-9);
    assert.ok(Math.abs(top(1) - DESK_HIGH) < 1e-9);
    // what stands still stays below the lowest top
    const r = recorder();
    motionBase(r.draw, C, E, desk, 1.4, 0.7, 0.75);
    assert.ok(r.boxes.length > 4);
    assert.ok(Math.max(...r.boxes.map(b => b[3])) < DESK_LOW - 0.035);
});

test("doors swing open from their hinges, a drawer slides out, a bed's head tilts up", () => {
    const wardrobe = item('wardrobe', { w: 1, d: 0.6, h: 2 });
    const r = recorder();
    motionPart(r.draw, C, wardrobe, 1, 0.6, 2, 1);
    // two doors of a pair: the left one turns one way, the right one the other
    assert.deepEqual(r.turns, [100, -100]);
    const shut = recorder();
    motionPart(shut.draw, C, wardrobe, 1, 0.6, 2, 0);
    assert.deepEqual(shut.turns, [0, -0]);

    const dresser = item('dresser', { w: 1, d: 0.5, h: 0.9 });
    const front = (t: number) => {
        const d = recorder();
        motionPart(d.draw, C, dresser, 1, 0.5, 0.9, t);
        return d.boxes[0];
    };
    // the top drawer, out by three quarters of the depth
    assert.ok(front(0)[2] > 0.6);
    assert.ok(Math.abs(front(1)[5] - front(0)[5] - (0.5 - 0.08) * 0.75) < 1e-9);

    const bed = recorder();
    motionPart(bed.draw, C, item('bed', { w: 1.6, d: 2.1, h: 0.9 }), 1.6, 2.1, 0.9, 0.5);
    assert.deepEqual(bed.tilts, [BED_TILT / 2]);
});

test('what stands still of a cabinet leaves room for the moving doors only', () => {
    const r = recorder();
    // four doors, the third one moves: three shut doors stand still
    motionBase(r.draw, C, E, item('wardrobe', { w: 2, d: 0.6, h: 2, motion_part: 3 }), 2, 0.6, 2);
    const doors = r.boxes.filter(b => Math.abs(b[5] - (0.3 - 0.02)) < 1e-9 && b[2] === 0.08);
    assert.equal(doors.length, 3);
});

test('a plain fridge opens its doors only with a door sensor', () => {
    assert.equal(fridgeMoves({ type: 'fridge', door_left: 'binary_sensor.fridge' }), true);
    assert.equal(fridgeMoves({ type: 'fridge', door_left: null, door_right: 'binary_sensor.freezer' }), true);
    assert.equal(fridgeMoves({ type: 'fridge', door_left: 'none', door_right: null }), false);
    assert.equal(fridgeMoves({ type: 'fridge' }), false);
    // the smart fridge has its own doors
    assert.equal(fridgeMoves({ type: 'fridge_smart', door_left: 'binary_sensor.fridge' }), false);
});

test("the fridge's door swings on its own, the freezer's stays shut; both stay within the fridge", () => {
    const r = recorder();
    fridgeDoors(r.draw, C, 0.5, 0.7, 0.85, 1, 0);
    assert.deepEqual(r.turns, [FRIDGE_SWING, 0]);
    // every part of the doors (handles too) lies on the door it belongs to
    const split = fridgeSplit(0.85);
    for (const b of r.boxes) {
        assert.ok(b[2] >= 0 && b[3] <= 0.85 + 1e-9, `${b[2]} … ${b[3]} within the height`);
        assert.ok(b[3] <= split || b[2] >= split, `${b[2]} … ${b[3]} on one door`);
    }
    // the body behind them leaves the doors' depth free at the front
    const body = recorder();
    fridgeBody(body.draw, C, E, 0.5, 0.7, 0.85);
    assert.ok(Math.max(...body.boxes.map(b => b[5])) <= 0.35 - 0.05 + 1e-9);
    assert.ok(Math.max(...body.boxes.map(b => b[3])) <= 0.85 + 1e-9);
});
