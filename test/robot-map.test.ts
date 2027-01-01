// A robot vacuum's own map laid over the plan (#20): reading Roborock's maps (V1 in millimetres on a raster of 5 cm,
// B01 in metres) and Dreame's (a deflated package), converting a position by the alignment, finding the alignment by the shape of the rooms, and the
// objects and values the process writes (build/robots.js, `npm run build-backend`).
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import test from 'node:test';
import type * as RobotsModule from '../src/robots';
import {
    angleToPlan,
    autoAlign,
    coverage,
    isMapSource,
    mapIndexId,
    mapIndexOf,
    mapPosition,
    mapSourceOf,
    overlap,
    packedMap,
    planValue,
    readMapGrid,
    readRobotMap,
    robotKey,
    SIZE_SEARCH,
    toMap,
    toPlan,
    type RobotMap,
} from '../frontend/vendor-ext/robot-map';
import { alignTools } from '../frontend/vendor-ext/robot-map-form';

const { robotLinks, robotObjects, robotValue } = require(join(__dirname, '../build/robots.js')) as typeof RobotsModule;

type Vec2 = [number, number];
const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const SOURCE = 'roborock.0.Devices.a1b2c3.map.mapData';

/** A V1 map as the adapter writes it: 6 × 5 cells, walls all round, two rooms (16 and 17). */
const V1 = {
    metaData: { header_length: 20, data_length: 4242, version: { major: 1, minor: 1 }, map_index: 0, map_sequence: 77 },
    CHARGER_LOCATION: { position: [25560, 25450], angle: 0 },
    IMAGE: {
        segments: { count: 2, list: [{ id: 16, name: 'Küche', center: [25600, 25500] }] },
        position: { top: 508, left: 510 },
        dimensions: { height: 5, width: 6 },
        pixels: {
            floor: [7, 8, 9, 10, 13, 14, 15, 16, 19, 20, 21, 22],
            obstacle: [0, 1, 2, 3, 4, 5, 6, 11, 12, 17, 18, 23, 24, 25, 26, 27, 28, 29],
            segments: [33554439, 33554440, 35651593, 35651594],
        },
    },
    PATH: { current_angle: 90, points: [[25560, 25450]] },
    ROBOT_POSITION: { position: [25590, 25480], angle: 90 },
};

test('the map datapoint is known by its ID and found from any datapoint of the robot', () => {
    assert.ok(isMapSource(SOURCE));
    assert.ok(!isMapSource('roborock.0.Devices.a1b2c3.map.mapBase64'));
    assert.ok(!isMapSource('valetudo.0.map'));
    assert.ok(!isMapSource(null));
    assert.equal(mapSourceOf('roborock.0.Devices.a1b2c3.deviceStatus.state'), SOURCE);
    assert.equal(mapSourceOf('roborock.1.Devices.x.commands.app_start'), 'roborock.1.Devices.x.map.mapData');
    assert.equal(mapSourceOf('alias.0.vacuum.state'), null);
    assert.equal(mapSourceOf(undefined), null);
});

test('an alignment kept at the dock is checked', () => {
    const ok = { source: SOURCE, map: 0, rot: 90, scale: 1, mirror: true, dx: 1, dz: 2 };
    assert.deepEqual(readRobotMap(ok), ok);
    assert.equal(readRobotMap({ ...ok, map: undefined })?.map, null);
    for (const bad of [null, 'x', { ...ok, source: 'hm.0.x' }, { ...ok, scale: 0 }, { ...ok, rot: '90' }, { ...ok, dx: NaN }]) {
        assert.equal(readRobotMap(bad), null, JSON.stringify(bad));
    }
});

test('a point goes into the plan and back; a direction turns with the map and is mirrored with it', () => {
    const a = { rot: 37, scale: 1.02, mirror: true, dx: -3.5, dz: 8 };
    for (const p of [[0, 0], [25.6, 25.4], [-3, 7]] as Vec2[]) {
        const [x, y] = toMap(toPlan(p, a), a);
        near(x, p[0], 1e-9);
        near(y, p[1], 1e-9);
    }
    // mirrored: the map's y (up) is the plan's -z; 90° (along y) looks along -z, that is 270°
    assert.equal(angleToPlan(90, { rot: 0, mirror: true }), 270);
    assert.equal(angleToPlan(90, { rot: 0, mirror: false }), 90);
    assert.equal(angleToPlan(-90, { rot: 90, mirror: false }), 0);
    assert.equal(angleToPlan(10, { rot: 355, mirror: false }), 5);
    // the direction of a step of the map is the direction of that step in the plan
    const from = toPlan([1, 1], a);
    const to = toPlan([1 + Math.cos(0.5), 1 + Math.sin(0.5)], a);
    near(angleToPlan((0.5 * 180) / Math.PI, a), (((Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI + 360) % 360), 0.06);
});

test('a V1 map gives the position in metres, B01 as it is; other values give none', () => {
    assert.deepEqual(mapPosition(JSON.stringify(V1)), { kind: 'v1', x: 25.59, y: 25.48, angle: 90, map: null });
    assert.deepEqual(mapPosition(V1), { kind: 'v1', x: 25.59, y: 25.48, angle: 90, map: null });
    const b01 = { header: { sizeX: 3, sizeY: 2, minX: -1, minY: -2, resolution: 0.05 }, robotPos: { x: 1.5, y: -0.25, phi: 180 } };
    assert.deepEqual(mapPosition(JSON.stringify(b01)), { kind: 'b01', x: 1.5, y: -0.25, angle: 180, map: null });
    for (const none of [undefined, null, '', 'null', '[]', '42', '{}', JSON.stringify({ ...V1, ROBOT_POSITION: undefined })]) {
        assert.equal(mapPosition(none), null, String(none));
    }
    assert.throws(() => mapPosition('{"IMAGE": '));
});

test('which map the robot is on: V1 by map_status >> 2 (not while it finds out), B01 by its map ID', () => {
    assert.equal(mapIndexId(SOURCE, 'v1'), 'roborock.0.Devices.a1b2c3.deviceStatus.map_status');
    assert.equal(mapIndexId(SOURCE, 'b01'), 'roborock.0.Devices.a1b2c3.deviceStatus.current_map_id');
    assert.equal(mapIndexOf('v1', 0), 0);
    assert.equal(mapIndexOf('v1', 3), 0);
    assert.equal(mapIndexOf('v1', 4), 1);
    assert.equal(mapIndexOf('v1', '7'), 1);
    assert.equal(mapIndexOf('v1', 250), null);
    assert.equal(mapIndexOf('v1', 252), null);
    assert.equal(mapIndexOf('v1', null), null);
    assert.equal(mapIndexOf('v1', ''), null);
    assert.equal(mapIndexOf('b01', 1770281900), 1770281900);
});

test('the whole map: V1 cells from their index, row 0 at the lowest y; B01 from its raster', () => {
    const g = readMapGrid(JSON.stringify(V1))!;
    assert.equal(g.kind, 'v1');
    assert.equal(g.cell, 0.05);
    assert.equal(g.floor.length, 12);
    assert.equal(g.walls.length, 18);
    // cell 7: column 1, row 1 → (1 + 510) · 50 mm, (1 + 508) · 50 mm
    near(g.floor[0][0], 25.55);
    near(g.floor[0][1], 25.45);
    // cell 29: column 5, row 4
    near(g.walls[17][0], 25.75);
    near(g.walls[17][1], 25.6);
    assert.deepEqual(g.robot, { x: 25.59, y: 25.48, angle: 90 });
    assert.deepEqual(g.charger, [25.56, 25.45]);

    const b01 = {
        header: { sizeX: 3, sizeY: 2, minX: -1, minY: -2, resolution: 0.05 },
        mapGrid: { type: 'Buffer', data: [0, 127, 200, 1, 0, 5] },
        robotPos: { x: -0.95, y: -1.95, phi: 0 },
        chargerPos: { x: -1, y: -2, phi: 90 },
    };
    const h = readMapGrid(JSON.stringify(b01))!;
    assert.equal(h.kind, 'b01');
    assert.equal(h.floor.length, 3);
    assert.equal(h.walls.length, 1);
    near(h.floor[0][0], -0.95);
    near(h.floor[0][1], -2);
    near(h.floor[2][0], -0.9);
    near(h.floor[2][1], -1.95);
    near(h.walls[0][0], -0.9);
    assert.deepEqual(h.charger, [-1, -2]);
    assert.equal(readMapGrid('{"header": {}}'), null);
    assert.equal(readMapGrid(''), null);
});

test('the value the process writes: in the plan, with its floor and plan; none on another map', () => {
    const a: RobotMap = { source: SOURCE, map: 1, rot: 90, scale: 1, mirror: false, dx: 2, dz: 3 };
    const place = { reference: 'home3d.0/default/main', y: 2.79 };
    assert.deepEqual(planValue({ kind: 'v1', x: 1, y: 0, angle: 0, map: 1 }, a, place), {
        x: 2,
        z: 4,
        y: 2.79,
        reference: 'home3d.0/default/main',
        angle: 90,
    });
    assert.equal(planValue({ kind: 'v1', x: 1, y: 0, angle: 0, map: 0 }, a, place), null);
    // the map is not known (it is still finding out): the position counts
    assert.ok(planValue({ kind: 'v1', x: 1, y: 0, angle: null, map: null }, a, place));
    assert.equal(planValue({ kind: 'v1', x: 1, y: 0, angle: null, map: null }, a, place)?.angle, null);
    // aligned for whichever map it shows
    assert.ok(planValue({ kind: 'v1', x: 1, y: 0, angle: 0, map: 3 }, { ...a, map: null }, place));
    assert.equal(planValue(null, a, place), null);
    assert.equal(robotKey('32aa1d20-2d21', 'dock.1'), '32aa1d20-2d21.dock_1');
});

/** The floor a robot maps of these rooms, in its own coordinates (alignment `truth`), on its raster of 5 cm. */
function mapOf(rooms: Vec2[][], truth: Parameters<typeof toMap>[1]): Vec2[] {
    const pts = rooms.flat();
    const x0 = Math.min(...pts.map(p => p[0]));
    const x1 = Math.max(...pts.map(p => p[0]));
    const z0 = Math.min(...pts.map(p => p[1]));
    const z1 = Math.max(...pts.map(p => p[1]));
    const inside = (p: Vec2, r: Vec2[]): boolean => {
        let ok = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
            if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) {
                ok = !ok;
            }
        }
        return ok;
    };
    const seen = new Set<string>();
    const out: Vec2[] = [];
    for (let x = x0 + 0.025; x < x1; x += 0.025) {
        for (let z = z0 + 0.025; z < z1; z += 0.025) {
            if (!rooms.some(r => inside([x, z], r))) {
                continue;
            }
            const [u, v] = toMap([x, z], truth);
            const i = Math.round(u / 0.05);
            const j = Math.round(v / 0.05);
            if (!seen.has(`${i},${j}`)) {
                seen.add(`${i},${j}`);
                out.push([i * 0.05, j * 0.05]);
            }
        }
    }
    return out;
}

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

test('the map is laid onto the rooms by their shape: turned, mirrored and moved as the robot drew it', () => {
    // an L of three rooms; the robot's map lies turned by 23.5°, mirrored, its origin 25 m away (as Roborock's does)
    const rooms = [rect(0, 0, 5, 4), rect(5, 0, 8, 2.5), rect(0, 4, 3, 7)];
    const truth = { rot: 203.5, scale: 1, mirror: true, dx: 31, dz: -12 };
    const floor = mapOf(rooms, truth);
    const fit = autoAlign({ floor, cell: 0.05 }, rooms, { mirror: true, scale: 1 })!;
    assert.ok(fit, 'aligned');
    const dRot = ((((fit.map.rot - truth.rot) % 360) + 540) % 360) - 180;
    assert.ok(Math.abs(dRot) < 1, `turned by ${fit.map.rot}, not ${truth.rot}`);
    for (const p of [[0.5, 0.5], [7.5, 2], [2.5, 6.5]] as Vec2[]) {
        const [x, z] = toPlan(toMap(p, truth), fit.map);
        assert.ok(Math.hypot(x - p[0], z - p[1]) < 0.12, `${p} lands at ${x}, ${z}`);
    }
    assert.ok(fit.score > 0.85, `covers ${fit.score}`);
    assert.ok(Math.abs(fit.map.scale - 1) <= 0.01, `sized ${fit.map.scale}`);
    assert.ok(coverage({ floor }, rooms, fit.map) > 0.85);
    // laid wrong it covers little
    assert.ok(coverage({ floor }, rooms, { ...fit.map, dx: fit.map.dx + 3 }) < 0.6);
    assert.equal(autoAlign({ floor, cell: 0.05 }, [], { mirror: true, scale: 1 }), null);
    assert.equal(autoAlign({ floor: floor.slice(0, 5), cell: 0.05 }, rooms, { mirror: true, scale: 1 }), null);
});

test('a map a few per cent off in size: the size is found too (#20: 98 % on a Qrevo Curv)', () => {
    const rooms = [rect(0, 0, 5, 4), rect(5, 0, 8, 2.5), rect(0, 4, 3, 7)];
    for (const scale of [0.97, 1.05]) {
        const truth = { rot: 203.5, scale, mirror: true, dx: 31, dz: -12 };
        const floor = mapOf(rooms, truth);
        const fit = autoAlign({ floor, cell: 0.05 }, rooms, { mirror: true, scale: 1 })!;
        assert.ok(Math.abs(fit.map.scale - scale) <= 0.006, `sized ${fit.map.scale}, not ${scale}`);
        for (const p of [[0.5, 0.5], [7.5, 2], [2.5, 6.5]] as Vec2[]) {
            const [x, z] = toPlan(toMap(p, truth), fit.map);
            assert.ok(Math.hypot(x - p[0], z - p[1]) < 0.08, `${scale}: ${p} lands at ${x}, ${z}`);
        }
        // the form's size is the start: searched within SIZE_SEARCH per cent of it
        const kept = autoAlign({ floor, cell: 0.05 }, rooms, { mirror: true, scale: scale * 1.2 })!;
        assert.ok(kept.map.scale >= scale * 1.2 * (1 - SIZE_SEARCH / 100) - 1e-9, `kept ${kept.map.scale}`);
    }
});

/** What a robot draws of a flat: the faces of the walls of the rooms it cleans (6 cm inside an interior wall's middle), a cupboard. */
function seenOf(cleaned: [number, number, number, number][], cupboard: [number, number, number, number], truth: Parameters<typeof toMap>[1]): { floor: Vec2[]; walls: Vec2[]; cell: number } {
    const floor = new Map<string, Vec2>();
    const walls = new Map<string, Vec2>();
    const put = (to: Map<string, Vec2>, x: number, z: number): void => {
        const [i, j] = toMap([x, z], truth).map(v => Math.round(v / 0.05));
        to.set(`${i},${j}`, [i * 0.05, j * 0.05]);
    };
    const [cx0, cz0, cx1, cz1] = cupboard;
    const hidden = (x: number, z: number): boolean => x > cx0 && x < cx1 && z > cz0 && z < cz1;
    for (const [x0, z0, x1, z1] of cleaned) {
        for (let x = x0; x <= x1 + 1e-9; x += 0.02) {
            for (let z = z0; z <= z1 + 1e-9; z += 0.02) {
                const edge = x < x0 + 0.01 || x > x1 - 0.01 || z < z0 + 0.01 || z > z1 - 0.01;
                if (!hidden(x, z)) {
                    put(edge ? walls : floor, x, z);
                }
            }
        }
    }
    for (let x = cx0; x <= cx1; x += 0.02) {
        put(walls, x, cz1);
    }
    for (const k of walls.keys()) {
        floor.delete(k);
    }
    return { floor: [...floor.values()], walls: [...walls.values()], cell: 0.05 };
}

test('a robot that cleans only some of the rooms: the walls give size and place, whatever size the form has (#20)', () => {
    // 12 × 8 m, the robot cleans three of six rooms
    const rooms = [rect(0, 0, 5, 4.5), rect(5, 0, 8.5, 4.5), rect(8.5, 0, 12, 3), rect(8.5, 3, 12, 8), rect(0, 4.5, 3.5, 8), rect(3.5, 4.5, 8.5, 8)];
    const cleaned: [number, number, number, number][] = [
        [0, 0, 4.94, 4.44],
        [5.06, 0, 8.44, 4.44],
        [3.56, 4.56, 8.44, 8],
    ];
    const truth = { rot: 92, scale: 0.98, mirror: true, dx: 31, dz: -12 };
    const grid = seenOf(cleaned, [1, 0, 2.6, 0.6], truth);
    const dock: Vec2 = [0.1, 2];
    for (const scale of [1, 0.98, 1.04]) {
        const fit = autoAlign(grid, rooms, { mirror: true, scale }, { from: toMap(dock, truth), to: dock }, 0.12)!;
        assert.ok(Math.abs(fit.map.scale - truth.scale) < 0.006, `from ${scale}: sized ${fit.map.scale}`);
        assert.ok(Math.abs(fit.map.rot - truth.rot) < 0.3, `from ${scale}: turned by ${fit.map.rot}`);
        for (const p of [dock, [8.2, 0.3], [8.2, 7.7], [3.8, 7.7]] as Vec2[]) {
            const [x, z] = toPlan(toMap(p, truth), fit.map);
            assert.ok(Math.hypot(x - p[0], z - p[1]) < 0.05, `from ${scale}: ${p} lands at ${x}, ${z}`);
        }
        // little in common with all the rooms, but the map lies in them
        const { share, inRooms } = overlap(grid, rooms, fit.map);
        assert.ok(share < 0.6 && inRooms > 0.95, `share ${share}, in rooms ${inRooms}`);
        assert.equal(fit.score, share);
    }
    // by the area alone it comes out too large
    const byArea = autoAlign({ floor: grid.floor, cell: 0.05 }, rooms, { mirror: true, scale: 1 })!;
    assert.ok(byArea.map.scale > 1.01, `sized ${byArea.map.scale}`);
});

test('a room that fits either way round: the charger at the dock decides', () => {
    const rooms = [rect(0, 0, 6, 4)];
    const truth = { rot: 120, scale: 1, mirror: true, dx: 10, dz: 40 };
    const floor = mapOf(rooms, truth);
    const dock: Vec2 = [0.4, 2];
    const charger = toMap(dock, truth);
    for (const hint of [{ from: charger, to: dock }]) {
        const fit = autoAlign({ floor, cell: 0.05 }, rooms, { mirror: true, scale: 1 }, hint)!;
        const at = toPlan(charger, fit.map);
        assert.ok(Math.hypot(at[0] - dock[0], at[1] - dock[1]) < 0.2, `charger at ${at}`);
    }
});

test('the dialog turns the map around a point that stays; the first guess puts the charger on the dock', () => {
    const a = { rot: 10, scale: 1, mirror: true, dx: 1, dz: 2 };
    const p: Vec2 = [25, 26];
    for (const change of [{ rot: 100 }, { scale: 1.1 }, { mirror: false }]) {
        const b = alignTools.around(a, p, change);
        const [x0, z0] = toPlan(p, a);
        const [x1, z1] = toPlan(p, b);
        near(x0, x1, 1e-9);
        near(z0, z1, 1e-9);
    }
    const grid = readMapGrid(V1)!;
    const guess = alignTools.firstGuess(grid, [rect(0, 0, 4, 4)], [3, 1]);
    assert.equal(guess.mirror, true);
    const at = toPlan(grid.charger!, guess);
    near(at[0], 3, 1e-9);
    near(at[1], 1, 1e-9);
});

const project = (furniture: object[], elevation = 0): RobotsModule.RobotLink[] =>
    robotLinks(
        new Map([
            [
                'default',
                {
                    name: null,
                    mappings: [],
                    floors: [],
                    plans: [
                        {
                            plan: 'main',
                            name: null,
                            places: [],
                            lamps: new Set(),
                            building: { floors: [{ id: 'og', name: 'OG', elevation, rooms: [], furniture }] },
                        },
                    ],
                },
            ],
        ]) as never,
    );

test('the process follows the robots whose dock has an aligned map, and writes their position in the plan', () => {
    const map = { source: SOURCE, map: null, rot: 0, scale: 1, mirror: true, dx: -25, dz: 30 };
    const links = project(
        [
            { id: 'dock.1', type: 'robot_vacuum', name: 'Robbi', robot_map: map },
            { id: 'dock2', type: 'robot_vacuum' },
            { id: 'dock3', type: 'robot_vacuum', robot_map: { ...map, source: 'hm.0.x' } },
        ],
        2.79,
    );
    assert.equal(links.length, 1);
    assert.equal(links[0].id, 'robots.default.main.dock_1');
    assert.equal(links[0].reference, 'home3d.0/default/main');
    assert.equal(links[0].y, 2.79);
    const value = JSON.parse(robotValue(links[0], { kind: 'v1', x: 25.5, y: 25, angle: 90, map: null }));
    assert.deepEqual(value, { x: 0.5, z: 5, y: 2.79, reference: 'home3d.0/default/main', angle: 270 });
    assert.equal(robotValue(links[0], null), '');

    const objects = robotObjects(new Map([['default', { name: 'Haus', plans: [{ plan: 'main', name: 'EG' }] }]]) as never, links);
    assert.deepEqual([...objects.keys()], ['robots', 'robots.default', 'robots.default.main', 'robots.default.main.dock_1']);
    const state = objects.get('robots.default.main.dock_1')!;
    assert.equal(state.type, 'state');
    assert.equal((state.common as ioBroker.StateCommon).name, 'Robbi');
    assert.equal((state.common as ioBroker.StateCommon).role, 'json');
    assert.equal((state.common as ioBroker.StateCommon).write, false);
    assert.equal(objects.get('robots.default.main')?.common?.name, 'EG');
    // no aligned robot: no folder either
    assert.equal(robotObjects(new Map(), []).size, 0);
});

// ---- Dreame ----
const DREAME = 'dreame.0.1234567890.map.mergedCloud';

/**
 * Dreame's `map.mergedCloud` as the adapter writes it: a header of 27 bytes (Int16 LE), a byte per cell (row 0 at the
 * lowest y), the rest JSON, deflated, in base64 in `{mapstr: [{map}]}`; positions in mm, 32767: none.
 */
function dreameValue(o: {
    map?: number;
    robot?: [number, number, number] | null;
    charger?: [number, number] | null;
    cell?: number;
    width: number;
    height: number;
    origin: [number, number];
    cells: number[];
}): string {
    const header = Buffer.alloc(27);
    const robot = o.robot ?? [32767, 32767, 32767];
    const charger = o.charger ?? [32767, 32767];
    header.writeInt16LE(o.map ?? 0, 0);
    header.writeUInt8(73, 4);
    header.writeInt16LE(robot[0], 5);
    header.writeInt16LE(robot[1], 7);
    header.writeInt16LE(robot[2], 9);
    header.writeInt16LE(charger[0], 11);
    header.writeInt16LE(charger[1], 13);
    header.writeInt16LE(o.cell ?? 50, 17);
    header.writeInt16LE(o.width, 19);
    header.writeInt16LE(o.height, 21);
    header.writeInt16LE(o.origin[0], 23);
    header.writeInt16LE(o.origin[1], 25);
    const meta = Buffer.from(JSON.stringify({ seg_inf: {}, ha: { robotAngle: robot[2] }, trpts: [] }));
    const map = deflateSync(Buffer.concat([header, Buffer.from(o.cells), meta])).toString('base64');
    return JSON.stringify({ mapstr: [{ id: 0, name: '', angle: '0', map }], curr_id: 1 });
}

/** What the process does with the state's value. */
const unpack = (value: unknown): unknown => {
    const packed = packedMap(value);
    return packed ? new Uint8Array(inflateSync(packed)) : value;
};

test('Dreame: the map datapoint is known and found from any datapoint of the robot', () => {
    assert.ok(isMapSource(DREAME));
    assert.ok(!isMapSource('dreame.0.1234567890.map.maps.1.image'));
    assert.equal(mapSourceOf('dreame.0.1234567890.status.state'), DREAME);
    assert.equal(mapSourceOf('dreame.1.987.remote.start-sweep'), 'dreame.1.987.map.mergedCloud');
    assert.equal(mapSourceOf('dreame.0.info.connection'), null);
    assert.equal(mapIndexId(DREAME, 'dreame'), null);
    // the ID an alignment was saved with up to 0.32.0 was that of a cleaning, not of a floor
    assert.equal(readRobotMap({ source: DREAME, map: 3, rot: 0, scale: 1, mirror: true, dx: 0, dz: 0 })?.map, null);
});

test('Dreame: the package is unpacked; position and direction come from its header', () => {
    // 4 × 3 cells of 5 cm: walls all round but for room 7 and plain floor; origin at -100 mm / 200 mm
    const value = dreameValue({
        map: 3,
        robot: [-25, 275, -90],
        charger: [-75, 225],
        width: 4,
        height: 3,
        origin: [-100, 200],
        cells: [255, 255, 255, 255, 251, 7, 254, 0, 255, 252, 253, 255],
    });
    assert.equal(packedMap(JSON.stringify(V1)), null);
    assert.equal(packedMap('{"mapstr": []}'), null);
    assert.equal(packedMap(42), null);
    assert.deepEqual(mapPosition(unpack(value)), { kind: 'dreame', x: -0.025, y: 0.275, angle: -90, map: null });
    // a comma and more after the base64 (some models): cut off
    const wrapped = JSON.parse(value) as { mapstr: { map: string }[] };
    wrapped.mapstr[0].map += ',1,2';
    assert.deepEqual(mapPosition(unpack(JSON.stringify(wrapped))), { kind: 'dreame', x: -0.025, y: 0.275, angle: -90, map: null });
    // without a fix: no position
    assert.equal(mapPosition(unpack(dreameValue({ width: 1, height: 1, origin: [0, 0], cells: [254] }))), null);
    assert.equal(mapPosition(new Uint8Array(10)), null);

    const g = readMapGrid(unpack(value))!;
    assert.equal(g.kind, 'dreame');
    assert.equal(g.cell, 0.05);
    // floor: 7 (a room), 254, 253; walls: 255 and 251; 0 and 252 are nothing
    assert.equal(g.floor.length, 3);
    assert.equal(g.walls.length, 7);
    // cell 5: column 1, row 1 → its middle at -100 + 1.5 · 50 mm, 200 + 1.5 · 50 mm
    near(g.floor[0][0], -0.025);
    near(g.floor[0][1], 0.275);
    // cell 10: column 2, row 2
    near(g.floor[2][0], 0.025);
    near(g.floor[2][1], 0.325);
    assert.deepEqual(g.robot, { x: -0.025, y: 0.275, angle: -90 });
    assert.deepEqual(g.charger, [-0.075, 0.225]);
    // shorter than its header
    assert.equal(readMapGrid(new Uint8Array(20)), null);
});

test('Dreame: the map is laid onto the rooms, and the position is still shown after the next cleaning', () => {
    const rooms = [rect(0, 0, 5, 4), rect(5, 0, 8, 2.5), rect(0, 4, 3, 7)];
    // Dreame counts from near its charger, in Int16 millimetres
    const truth = { rot: 71, scale: 1, mirror: true, dx: 3, dz: -2 };
    const points = mapOf(rooms, truth);
    const cols = points.map(p => Math.round(p[0] / 0.05));
    const rows = points.map(p => Math.round(p[1] / 0.05));
    const c0 = Math.min(...cols) - 1;
    const r0 = Math.min(...rows) - 1;
    const width = Math.max(...cols) - c0 + 2;
    const height = Math.max(...rows) - r0 + 2;
    const cells = new Array<number>(width * height).fill(0);
    points.forEach((_, i) => (cells[(rows[i] - r0) * width + cols[i] - c0] = 10));
    const dock: Vec2 = [0.4, 2];
    const [cx, cy] = toMap(dock, truth).map(v => Math.round(v * 1000));
    const value = dreameValue({
        map: 2,
        robot: [cx, cy, 45],
        charger: [cx, cy],
        width,
        height,
        // so that the middle of a cell lies on the raster of mapOf
        origin: [c0 * 50 - 25, r0 * 50 - 25],
        cells,
    });
    const grid = readMapGrid(unpack(value))!;
    assert.equal(grid.floor.length, points.length);
    const fit = autoAlign(grid, rooms, { mirror: true, scale: 1 }, { from: grid.charger!, to: dock })!;
    // the share covered depends on how the turned raster falls on the plan's: here about 0.76
    assert.ok(fit.score > 0.7, `covers ${fit.score}`);
    // as saved up to 0.32.0, with the ID of the cleaning it was made with
    const a = readRobotMap({ source: DREAME, map: 2, ...fit.map })!;
    const place = { reference: 'home3d.0/default/main', y: 0 };
    const v = planValue(mapPosition(unpack(value)), a, place)!;
    assert.ok(Math.hypot(v.x - dock[0], v.z - dock[1]) < 0.12, `robot at ${v.x}, ${v.z}`);
    // the next cleaning has another ID in the same coordinates
    const next = dreameValue({ map: 3, robot: [cx, cy, 45], width: 1, height: 1, origin: [0, 0], cells: [254] });
    assert.deepEqual(planValue(mapPosition(unpack(next)), a, place), v);
});
