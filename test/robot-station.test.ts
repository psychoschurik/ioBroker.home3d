import assert from 'node:assert/strict';
import test from 'node:test';
import { robotState, vacuumWord } from '../frontend/vendor-ext/device-cards';
import {
    DOCK_SIZE,
    driving,
    gatePoint,
    isStation,
    ROBOT_PARKING,
    robotStation,
    STATION_NEON,
    STATION_SIZE,
    stationBar,
    stationGate,
    stationLight,
    stationProblemText,
    stationShape,
    stationSymbol,
    stationTells,
    stationWay,
    withModel,
    type StationDraw,
} from '../frontend/vendor-ext/robot-station';

type P = [number, number];
interface Box {
    x: [number, number];
    y: [number, number];
    z: [number, number];
}

/** The viewer's robot (viewer3d.ts): a disc between 1.2 cm and 10 cm above the floor. */
const ROBOT = { r: 0.17, y0: 0.012, y1: 0.1 };

/** Every solid of the model as its bounding box. */
function draw(w: number, d: number, h: number): Box[] {
    const out: Box[] = [];
    const add = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
        assert.ok(x1 > x0 && y1 > y0 && z1 > z0, `a solid with a size: ${[x0, x1, y0, y1, z0, z1]}`);
        out.push({ x: [x0, x1], y: [y0, y1], z: [z0, z1] });
    };
    const b: StationDraw = {
        box: (x0, x1, y0, y1, z0, z1) => add(x0, x1, y0, y1, z0, z1),
        loft: (lo, _hi, y0, y1) => add(lo[0], lo[1], y0, y1, lo[2], lo[3]),
        cyl: (x, z, r, y0, y1) => add(x - r, x + r, y0, y1, z - r, z + r),
        prism: () => assert.fail('not used'),
        seg: () => undefined,
    };
    const colors = { white: 1, whiteTop: 2, metal: 3, dark: 4 };
    robotStation(b, colors, STATION_NEON, { furn: null, faint: null, glow: null } as never, w, d, h);
    return out;
}

/** Whether the robot with its middle at (x, z) runs into a solid. */
const hits = (boxes: Box[], x: number, z: number): boolean =>
    boxes.some(b => {
        const dx = x - Math.min(b.x[1], Math.max(b.x[0], x));
        const dz = z - Math.min(b.z[1], Math.max(b.z[0], z));
        return b.y[0] < ROBOT.y1 && b.y[1] > ROBOT.y0 && Math.hypot(dx, dz) < ROBOT.r;
    });

test('robot station: a variant of the robot vacuum, the charging dock stays what it was', () => {
    assert.ok(isStation({ type: 'robot_vacuum', variant: 'station' }));
    assert.ok(!isStation({ type: 'robot_vacuum', variant: null }));
    assert.ok(!isStation({ type: 'robot_mower', variant: 'station' }));
});

test('robot station: another model keeps its back at the wall', () => {
    const dock = { x: 3.9, z: 0.25, rotation: 0, d: 0.5 };
    const station = withModel(dock, true);
    assert.deepEqual(station, { variant: 'station', x: 3.9, z: 0.225, w: 0.45, d: 0.45, h: 0.45 });
    assert.deepEqual(withModel({ rotation: 0, ...station }, false), {
        variant: null,
        x: 3.9,
        z: 0.25,
        w: DOCK_SIZE[0],
        d: DOCK_SIZE[1],
        h: DOCK_SIZE[2],
    });
    // turned by 90° it faces -x
    assert.equal(withModel({ ...dock, rotation: 90 }, true).x, 3.925);
});

test('robot station: the parked robot stands free in the niche, on the way in too, also in other sizes', () => {
    for (const [w, d, h] of [STATION_SIZE, [0.45, 0.45, 0.32], [0.4, 0.4, 0.5], [0.5, 0.6, 0.6]] as const) {
        const boxes = draw(w, d, h);
        const rest = d * ROBOT_PARKING;
        for (let z = rest; z < d; z += 0.01) {
            assert.ok(!hits(boxes, 0, z), `${w} × ${d} × ${h}: free at ${z}`);
        }
        assert.ok(hits(boxes, 0, rest - 0.05), 'the back of the niche behind it');
        assert.ok(hits(boxes, 0.06, rest), 'a cheek beside it');
    }
});

test('robot station: nothing stands out over its size, in the wall or beside it', () => {
    const [w, d, h] = STATION_SIZE;
    for (const { x, y, z } of draw(w, d, h)) {
        assert.ok(x[0] >= -w / 2 - 1e-9 && x[1] <= w / 2 + 1e-9);
        assert.ok(z[0] >= -d / 2 - 1e-9 && z[1] <= d / 2 + 1e-9);
        assert.ok(y[0] >= 0 && y[1] <= h + 0.005, 'the handles in the lids');
    }
});

test('robot station: the plan symbol shows the station and one robot', () => {
    const parts = stationSymbol({ rect: () => 'rect', line: () => 'line', circle: () => 'circle' }, 0.45, 0.45);
    assert.deepEqual(parts, ['rect', 'line', 'line', 'circle']);
});

test('robot station: the robot drives in and out through the front only, whichever way the station faces', () => {
    const [w, d, h] = STATION_SIZE;
    const boxes = draw(w, d, h);
    const gate = stationGate({ w, d });
    for (const rotation of [0, 90, 215]) {
        const a = (rotation * Math.PI) / 180;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        // as robotInfos places it
        const world = ([x, z]: P): P => [3 + x * c - z * s, 2 + x * s + z * c];
        const local = ([x, z]: P): P => [(x - 3) * c + (z - 2) * s, -(x - 3) * s + (z - 2) * c];
        const rest = world([0, d * ROBOT_PARKING]);
        const drive = (from: P, to: P, home: boolean): void => {
            let pos = from;
            for (let i = 0; i < 2000; i++) {
                if (Math.hypot(to[0] - pos[0], to[1] - pos[1]) < 0.02) {
                    return;
                }
                const next = stationWay(rest, -a, gate, pos, to, home);
                const way = Math.hypot(next[0] - pos[0], next[1] - pos[1]);
                const step = Math.min(1, 0.01 / way);
                pos = [pos[0] + (next[0] - pos[0]) * step, pos[1] + (next[1] - pos[1]) * step];
                const [x, z] = local(pos);
                assert.ok(!hits(boxes, x, z), `${rotation}°: free at ${x.toFixed(3)}, ${z.toFixed(3)}`);
            }
            assert.fail(`${rotation}°: never arrives`);
        };
        for (const p of [
            [0.6, 0],
            [-0.6, -0.1],
            [2, 1.5],
            [0.3, 0.45],
            [-1.5, 0.3],
            [0, 2],
        ] as P[]) {
            drive(world(p), rest, true);
            drive(rest, world(p), false);
        }
        const [gx, gz] = local(gatePoint(rest, -a, gate));
        assert.ok(Math.abs(gx) < 1e-9 && Math.abs(gz - (d / 2 + ROBOT.r + 0.03)) < 1e-9);
    }
});

test('robot station: the light bar is white for the robot, blinks for the station, red for a problem, else off', () => {
    for (const s of ['cleaning', 'segment_cleaning', 'Sweeping', 'mopping', 'returning', '5', '6']) {
        assert.equal(stationLight(s, null, null), 'white', s);
        assert.equal(stationLight(s, '0', '1'), 'white', `${s}: the robot before the station`);
    }
    for (const s of [
        'emptying',
        'washing',
        'drying',
        'washing_mop',
        'mop drying',
        'Saugt ab',
        'Mopp wird getrocknet',
    ]) {
        assert.equal(stationLight(s, '0', '0'), 'blink', s);
        // the robot stands in the station meanwhile
        assert.equal(robotState(s), 'docked', s);
    }
    for (const s of [
        'docked',
        'charging',
        'charged',
        'idle',
        'paused',
        'unavailable',
        'unknown',
        '',
        null,
        undefined,
    ]) {
        assert.equal(stationLight(s, undefined, undefined), 'off', String(s));
        assert.equal(stationLight(s, null, '1'), 'blink', `${s}: the station works`);
    }
    for (const s of ['error', 'docked', 'cleaning', 'drying', 'unavailable']) {
        assert.equal(stationLight(s, s === 'error' ? '0' : '38', '1'), 'red', `${s}: red first`);
    }
});

test('robot station: its entities tell something with a number but 0, on, or a text that does not say there is nothing', () => {
    for (const p of ['1', '38', '-1', 'on', 'true', 'True', 'Dirty water tank full']) {
        assert.ok(stationTells(p), p);
    }
    for (const p of [
        '0',
        '0.0',
        'off',
        'false',
        'OK',
        'none',
        'No error',
        'unknown',
        'unavailable',
        ' ',
        null,
        undefined,
    ]) {
        assert.ok(!stationTells(p), String(p));
    }
});

test('robot station: the light bar lies on the band over the niche, in other sizes too', () => {
    for (const [w, d, h] of [STATION_SIZE, [0.45, 0.45, 0.32], [0.4, 0.4, 0.5], [0.5, 0.6, 0.6]] as const) {
        const { half, roof, band, front } = stationShape(w, d, h);
        const bar = stationBar(w, d, h);
        assert.ok(
            bar.x < half && bar.y0 - bar.rim > roof && bar.y1 > bar.y0 && bar.y1 + bar.rim < band && bar.z > front,
        );
    }
});

test('a problem in words becomes a warning, a code or a plain "true" only the red light', () => {
    assert.equal(stationProblemText(' Refill the water '), 'Refill the water');
    for (const s of ['38', '-1', '0', 'true', 'on', 'Error', '', 'ok', 'unavailable', null, undefined]) {
        assert.equal(stationProblemText(s), null, String(s));
    }
});

test('a robot reported docked drives home first, then rests', () => {
    assert.ok(driving('docked', [3, 2], [1, 1]));
    assert.ok(!driving('docked', [1.01, 1], [1, 1]));
    assert.ok(driving('cleaning', [1, 1], [1, 1]) && driving('returning', [1, 1], [1, 1]));
    assert.ok(!driving('idle', [3, 2], [1, 1]) && !driving('error', [3, 2], [1, 1]));
});

test("the light bar of a Dreame's station by its codes", () => {
    const word = (state: string): string | undefined =>
        vacuumWord({ state, attributes: { iobroker_id: 'dreame.0.722544921.status.state' } });
    assert.equal(stationLight(word('1'), null, null), 'white');
    assert.equal(stationLight(word('5'), null, null), 'white');
    assert.equal(stationLight(word('9'), null, null), 'blink');
    assert.equal(stationLight(word('8'), null, null), 'blink');
    assert.equal(stationLight(word('22'), null, null), 'blink');
    assert.equal(stationLight(word('13'), null, null), 'off');
    assert.equal(stationLight(word('6'), null, null), 'off');
    assert.equal(stationLight(word('2'), null, null), 'off');
});
