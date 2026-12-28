// Sunlight on the walls and the light sensor outside (frontend/vendor-ext/sun-walls.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    clearSky,
    doorLeaves,
    isLightSensor,
    roomsBeyond,
    sunOnWalls,
    sunShare,
    wallSunOn,
    type SunGap,
    type SunPane,
    type SunWall,
    type V3,
    type Vec2,
} from '../frontend/vendor-ext/sun-walls';

const D = Math.PI / 180;
/** A room 4 × 3 m, 2.5 m high; the window in the wall at z = 0, the sun shines in from there. */
const room: Vec2[] = [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
];
const walls: SunWall[] = room.map((a, i) => ({
    a,
    b: room[(i + 1) % 4],
    left: 0,
    right: 0.3,
    footprint: [],
    height: 2.5,
    bucket: i,
}));
const pane = (rooms: Vec2[][] = [room]): SunPane => ({
    corners: [
        [1, 1, 0.02],
        [2, 1, 0.02],
        [2, 2, 0.02],
        [1, 2, 0.02],
    ],
    rooms,
    color: () => [1, 1, 1],
});
const sun = (el: number, side = 0): V3 => [
    Math.sin(side * D) * Math.cos(el * D),
    Math.sin(el * D),
    -Math.cos(side * D) * Math.cos(el * D),
];

function run(
    toSun: V3,
    more: { walls?: SunWall[]; gaps?: SunGap[]; panes?: SunPane[]; roof?: number } = {},
): { p: V3; bucket: number; upper: boolean }[] {
    const out: { p: V3; bucket: number; upper: boolean }[] = [];
    sunOnWalls(
        {
            panes: more.panes ?? [pane()],
            walls: more.walls ?? walls,
            gaps: more.gaps ?? [],
            toSun,
            cut: 1.2,
            roofUnder: more.roof === undefined ? undefined : () => more.roof!,
        },
        (p, _c, bucket, upper) => p.forEach(q => out.push({ p: q, bucket, upper })),
    );
    return out;
}

test('a low sun lights the wall opposite, in the height the rays reach it', () => {
    const hit = run(sun(15));
    assert.ok(hit.length > 0);
    assert.deepEqual([...new Set(hit.map(h => h.bucket))], [2]);
    const drop = 3 * Math.tan(15 * D);
    const ys = hit.map(h => h.p[1]);
    assert.ok(Math.abs(Math.min(...ys) - (1 - drop)) < 0.03);
    assert.ok(Math.abs(Math.max(...ys) - (2 - drop)) < 0.03);
    assert.ok(hit.every(h => Math.abs(h.p[2] - 3) < 0.02));
});

test('a high sun reaches the floor first: nothing on the walls', () => {
    assert.equal(run(sun(60)).length, 0);
});

test('light from the side meets the side wall', () => {
    assert.ok(run(sun(15, -60)).some(h => h.bucket === 1));
    assert.ok(run(sun(15, 60)).some(h => h.bucket === 3));
});

test('the part above the cut height folds away with the wall', () => {
    const hit = run(sun(10));
    assert.ok(hit.some(h => h.upper) && hit.some(h => !h.upper));
    assert.ok(hit.every(h => (h.upper ? h.p[1] >= 1.2 - 1e-6 : h.p[1] <= 1.2 + 1e-6)));
});

test('no light on an opening, in another room, behind a wall or above the slope', () => {
    const gap: SunGap = { start: [0, 3], axis: [1, 0], width: 4, sill: 0, top: 2.5 };
    assert.equal(run(sun(15), { gaps: [gap] }).length, 0);
    assert.equal(
        run(sun(15), {
            panes: [
                pane([
                    [
                        [9, 9],
                        [10, 9],
                        [10, 10],
                    ],
                ]),
            ],
        }).length,
        0,
    );
    const inner: SunWall = { a: [0, 1.5], b: [4, 1.5], left: 0.05, right: 0.05, footprint: [], height: 2.5, bucket: 9 };
    assert.deepEqual([...new Set(run(sun(15), { walls: [...walls, inner] }).map(h => h.bucket))], [9]);
    assert.ok(run(sun(5), { roof: 1 }).every(h => h.p[1] <= 1 + 1e-6));
});

test('the light sensor tells how much of the sun comes through', () => {
    const now = Date.parse('2026-12-26T13:00:00Z');
    const st = (state: string, unit: string, at = now): Parameters<typeof sunShare>[0] => ({
        state,
        attributes: { unit_of_measurement: unit },
        last_updated: new Date(at).toISOString(),
    });
    const clear = clearSky(30);
    assert.equal(sunShare(st(String(clear), 'W/m²'), 30, now), 1);
    assert.equal(sunShare(st(String(clear * 120), 'lx'), 30, now), 1);
    assert.equal(sunShare(st(String(clear * 0.12), 'klx'), 30, now), 1);
    assert.equal(sunShare(st(String(clear * 120), 'Lux'), 30, now), 1);
    assert.equal(sunShare(st(String(clear * 0.12), 'klux'), 30, now), 1);
    assert.equal(sunShare(st(String(clear * 0.5), 'W/m²'), 30, now), 0.5);
    assert.equal(sunShare(st(String(clear * 0.2), 'W/m²'), 30, now), 0);
    // the same light is a clear winter day, but a dull summer one
    assert.ok(sunShare(st('17000', 'lx'), 12, now)! > 0.9 && sunShare(st('17000', 'lx'), 60, now) === 0);
    assert.equal(sunShare(st('0', 'lx'), 2, now), null);
    assert.equal(sunShare(st('unavailable', 'lx'), 30, now), null);
    assert.equal(sunShare(st('100', 'lx', now - 3 * 3600 * 1000), 30, now), null);
    assert.equal(sunShare(undefined, 30, now), null);
});

test('light sensors for the choice in the editor', () => {
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'lx' } }));
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'W/m²' } }));
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'lux' } }));
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'Lux' } }));
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'klux' } }));
    assert.ok(isLightSensor('sensor.a', { state: '1', attributes: { device_class: 'illuminance' } }));
    assert.ok(!isLightSensor('sensor.a', { state: '1', attributes: { unit_of_measurement: 'W' } }));
    assert.ok(!isLightSensor('light.a', { state: 'on', attributes: { unit_of_measurement: 'lx' } }));
});

/** A door in the wall opposite the window (z = 3), a second room behind it. */
const next: Vec2[] = [
    [0, 3],
    [4, 3],
    [4, 8],
    [0, 8],
];
const door = {
    start: [1, 3] as Vec2,
    axis: [1, 0] as Vec2,
    width: 1,
    toRoom: [0, -1] as Vec2,
    faceRoom: 0,
    faceOut: 0.3,
    top: 2,
    hingeAtStart: true,
    bucket: 5,
};
const nextWalls: SunWall[] = next
    .slice(1)
    .map((a, i) => ({ a, b: next[(i + 2) % 4], left: 0, right: 0.3, footprint: [], height: 2.5, bucket: 6 + i }));

function throughDoor(angle: number): { leaf: number; floor: V3[] } {
    let leaf = 0;
    const floor: V3[] = [];
    sunOnWalls(
        {
            panes: [{ ...pane(), beyond: [next] }],
            walls: [...walls, ...nextWalls, ...doorLeaves(door, [{ angle, slide: 0 }], false)],
            gaps: [{ start: door.start, axis: door.axis, width: 1, sill: 0, top: 2 }],
            toSun: sun(25),
            cut: 1.2,
        },
        (_p, _c, bucket) => {
            if (bucket === 5 || bucket === -1) leaf++;
        },
        p => floor.push(...p),
    );
    return { leaf, floor };
}

test('a closed door takes the light, an open one lets it into the next room', () => {
    const shut = throughDoor(0);
    assert.ok(shut.leaf > 0);
    assert.ok(shut.floor.every(p => p[2] <= 3 + 1e-6));
    const open = throughDoor(1.5);
    const behind = open.floor.filter(p => p[2] > 3 + 1e-6);
    assert.ok(behind.length > 0);
    assert.ok(behind.every(p => p[0] >= 1 - 0.1 && p[0] <= 2.1));
});

test('the rooms behind the doors of a lit room', () => {
    assert.deepEqual(roomsBeyond([room, next], new Set([0]), [door]), [1]);
    assert.deepEqual(roomsBeyond([room, next], new Set([0, 1]), [door]), []);
    assert.deepEqual(roomsBeyond([room, next], new Set([0]), []), []);
});

test('the light on the floor reaches the wall in a straight line, without steps', () => {
    const floor: V3[] = [];
    sunOnWalls(
        { panes: [pane()], walls: [], gaps: [], toSun: sun(30, -60), cut: 1.2 },
        () => assert.fail('no walls given'),
        p => floor.push(...p),
    );
    // the light runs into the side wall at x = 4 between these depths (more to both sides): cut off there, no gap
    assert.ok(floor.every(p => p[0] <= 4 + 1e-6));
    const covered = (x: number, z: number): boolean => {
        for (let i = 0; i < floor.length; i += 3) {
            const [a, b, c] = [floor[i], floor[i + 1], floor[i + 2]];
            const side = (p: V3, q: V3): number => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
            const s = [side(a, b), side(b, c), side(c, a)];
            if (s.every(v => v >= -1e-9) || s.every(v => v <= 1e-9)) return true;
        }
        return false;
    };
    for (let z = 1.25; z < 1.65; z += 0.013) assert.ok(covered(3.995, z), `gap at the wall, z = ${z}`);
});

test('a wall under a slope is lit up to its own top and shades only below it', () => {
    const sloped = walls.map(w => (w.bucket === 2 ? { ...w, top: (x: number) => 0.3 + 0.1 * x } : w));
    const hit = run(sun(15), { walls: sloped });
    assert.ok(hit.length > 0);
    assert.ok(hit.every(h => h.p[1] <= 0.3 + 0.1 * h.p[0] + 1e-6));
    assert.ok(Math.max(...hit.map(h => h.p[1])) < Math.max(...run(sun(15)).map(h => h.p[1])));
    // a low wall in the way: the light goes over it, a high one takes it
    const low: SunWall = { a: [0, 1.5], b: [4, 1.5], left: 0.05, right: 0.05, footprint: [], height: 2.5, bucket: 9 };
    assert.ok(!run(sun(15), { walls: [...walls, low] }).some(h => h.bucket === 2));
    assert.ok(run(sun(15), { walls: [...walls, { ...low, top: () => 0.2 }] }).some(h => h.bucket === 2));
});

test('the leaf of a door with a sidelight stands beside the fixed glass', () => {
    const door = { start: [0, 0] as Vec2, axis: [1, 0] as Vec2, width: 1.6, toRoom: [0, 1] as Vec2, faceRoom: 0.1, faceOut: 0.1, top: 2, hingeAtStart: true, bucket: 5 };
    const [whole] = doorLeaves(door, [{ angle: 0, slide: 0 }], false);
    assert.ok(Math.abs(whole.a[0] - 0.02) < 1e-9 && Math.abs(whole.b[0] - 1.58) < 1e-9);
    const [leaf] = doorLeaves({ ...door, leaf: [0.02, 1.07] }, [{ angle: 0, slide: 0 }], false);
    assert.ok(Math.abs(leaf.a[0] - 0.02) < 1e-9 && Math.abs(leaf.b[0] - 1.07) < 1e-9);
});

test('sunlight on walls: off on the tablet level and on a boat unless switched on', () => {
    assert.equal(wallSunOn(undefined, false, false), true);
    assert.equal(wallSunOn(undefined, true, false), false);
    assert.equal(wallSunOn(null, false, true), false);
    assert.equal(wallSunOn(true, true, true), true);
    assert.equal(wallSunOn(false, false, false), false);
});
