// The 55 mm frame (frontend/vendor-ext/wall-frame.ts): its sizes, what its keys switch, its model and its light.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    displayGlow,
    displayText,
    drawFrame,
    fieldsOf,
    fieldValues,
    fieldInfos,
    FLUSH,
    flushDepth,
    FRAME,
    frameCells,
    frameDepth,
    frameEntities,
    frameGlow,
    frameKeys,
    frameLength,
    frameShape,
    IN_WALL,
    INSERTS,
    insertOf,
    opensMenu,
    SURFACE,
    type FrameField,
    type Insert,
} from '../frontend/vendor-ext/wall-frame';

type P3 = [number, number, number];
const C = { white: 1, whiteTop: 2, metal: 3, dark: 4 };
const frame = (...gangs: FrameField[]): { type: string; gangs: FrameField[] } => ({ type: 'wall_frame', gangs });

function draw(inserts: Insert[], vertical = false, d = FLUSH): { faces: { p: P3[]; color: number }[]; all: P3[] } {
    const faces: { p: P3[]; color: number }[] = [];
    const all: P3[] = [];
    const long = frameLength(inserts.length);
    drawFrame(
        {
            box: (x0, x1, y0, y1, z0, z1) => {
                assert.ok(x1 > x0 && y1 > y0 && z1 > z0, 'a box with a size');
                all.push([x0, y0, z0], [x1, y1, z1]);
            },
            face: (p, color) => {
                faces.push({ p, color });
                all.push(...p);
            },
            line: (a, b) => all.push(a, b),
        },
        C,
        vertical ? FRAME : long,
        d,
        vertical ? long : FRAME,
        vertical,
        inserts,
    );
    return { faces, all };
}

test('a frame without fields is one Schuko socket, an unknown insert too', () => {
    assert.deepEqual(fieldsOf({ type: 'wall_frame', gangs: null }), [{ insert: 'schuko', entity: null }]);
    assert.equal(insertOf({ insert: 'toaster' }), 'schuko');
    assert.equal(fieldsOf(frame(...Array.from({ length: 6 }, () => ({ entity: null })))).length, 4);
});

test('the keys of a frame: the second of a double switch, the relay of a HmIP-BSL for both', () => {
    const f = frame(
        { insert: 'double', entity: 'light.a', entity2: 'light.b' },
        { insert: 'hmip_bsl', entity: 'switch.relay', led: 'light.top' },
        { insert: 'lan', entity: 'switch.left_over' },
        { insert: 'switch', entity: 'none', entity2: 'light.left_over' },
    );
    assert.deepEqual(
        frameKeys(f).map(k => `${k.field}/${k.key} ${k.entity}`),
        ['0/1 light.a', '0/2 light.b', '1/1 switch.relay', '1/2 switch.relay'],
    );
    assert.deepEqual(frameEntities(f), ['light.a', 'light.b', 'switch.relay', 'light.top']);
});

test('a dimmer, a blind and a button open the menu, a switch switches at once', () => {
    assert.ok(opensMenu(frame({ insert: 'dimmer', entity: 'light.a' })));
    assert.ok(opensMenu(frame({ insert: 'blind', entity: 'cover.a' })));
    assert.ok(opensMenu(frame({ insert: 'switch', entity: 'button.a' })));
    assert.ok(!opensMenu(frame({ insert: 'schuko', entity: 'switch.a' })));
    assert.ok(!opensMenu(frame({ insert: 'dimmer', entity: null })));
});

test('turned upright or longer its middle keeps its height', () => {
    const three = [{ entity: null }, { entity: null }, { entity: null }];
    const down = frameShape({ h: 0.085, mount_y: 1 }, three, true);
    assert.deepEqual([down.w, down.h, down.mount_y], [0.085, 0.227, 0.929]);
    const back = frameShape({ h: down.h, mount_y: down.mount_y }, three, false);
    assert.deepEqual([back.w, back.h, back.mount_y], [0.227, 0.085, 1]);
    assert.ok(!('mount_y' in frameShape({ h: 0.085, mount_y: null }, three, true)));
});

test('surface-mounted it grows into the room, its back stays on the wall', () => {
    const f = { x: 3.57, z: 9.667, d: FLUSH, rotation: 270 };
    const box = frameDepth(f, SURFACE);
    assert.deepEqual(box, { x: 3.593, z: 9.667, d: SURFACE });
    assert.deepEqual(frameDepth({ ...f, ...box }, FLUSH), { x: 3.57, z: 9.667, d: FLUSH });
});

test('the fields run from left to right and from the top to the bottom', () => {
    assert.deepEqual(
        frameCells(0.156, 0.085, 2, false).map(c => [c.x.toFixed(4), c.y.toFixed(4), c.k]),
        [
            ['-0.0355', '0.0425', 1],
            ['0.0355', '0.0425', 1],
        ],
    );
    const down = frameCells(0.085, 0.156, 2, true);
    assert.ok(down[0].y > down[1].y);
    assert.ok(frameCells(0.05, 0.05, 1, false)[0].k < 1);
});

test('every insert stays in its frame, in the wall and on it, across and down', () => {
    for (const insert of INSERTS) {
        for (const n of [1, 4]) {
            for (const vertical of [false, true]) {
                for (const d of [0.005, FLUSH, SURFACE]) {
                    const long = frameLength(n) + 1e-9;
                    const [w, h] = vertical ? [FRAME + 1e-9, long] : [long, FRAME + 1e-9];
                    for (const [x, y, z] of draw(Array<Insert>(n).fill(insert), vertical, d).all) {
                        const inside = Math.abs(x) <= w / 2 && y >= -1e-9 && y <= h && z >= -d / 2 - 1e-9;
                        // a thermostat's wheel is what stands out the most
                        assert.ok(inside && z <= d / 2 + 0.0155, `${insert} ${n} ${vertical} ${d}: ${x}/${y}/${z}`);
                    }
                }
            }
        }
    }
});

test('a Schuko socket has two holes, its recess is at most as deep as a real one', () => {
    for (const d of [FLUSH, SURFACE]) {
        const holes = draw(['schuko'], false, d).faces.filter(f => f.color === C.dark);
        assert.equal(holes.length, 2);
        const deep = d / 2 - holes[0].p[0][2];
        assert.ok(deep > 0.01 && deep < 0.0185, String(deep));
    }
});

test('no face without a size, and the dark parts face the room', () => {
    for (const { p, color } of draw([...INSERTS].slice(0, 4)).faces.concat(draw([...INSERTS].slice(4, 8)).faces)) {
        const u = p[1].map((v, i) => v - p[0][i]);
        const v = p[2].map((w, i) => w - p[1][i]);
        const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        assert.ok(Math.hypot(...normal) > 1e-9);
        assert.ok(color !== C.dark || normal[2] > 0);
    }
});

test('the light: a ring, an arc as far as a dimmer is turned up, the keys of a HmIP-BSL', () => {
    const cell = { x: 0, y: 0.0425, k: 1 };
    assert.ok(frameGlow(cell, 'schuko', 'key1').length > 0);
    const right = (level: number): number =>
        Math.max(...frameGlow(cell, 'dimmer', 'key1', level).flatMap(t => t.map(p => p[0])));
    assert.ok(right(0.3) < 0 && right(1) > 0.02);
    const mean = (part: 'led' | 'led2' | 'key1' | 'key2', axis: 0 | 1, insert: Insert): number => {
        const p = frameGlow(cell, insert, part).flat();
        return p.reduce((sum, q) => sum + q[axis], 0) / p.length;
    };
    assert.ok(mean('led', 1, 'hmip_bsl') > cell.y && mean('led2', 1, 'hmip_bsl') < cell.y);
    // a light fills its key, up to the middle of the insert
    const led = frameGlow(cell, 'hmip_bsl', 'led').slice(0, 2).flat();
    assert.ok(Math.min(...led.map(p => p[1])) < cell.y + 0.001 && Math.max(...led.map(p => p[1])) > cell.y + 0.025);
    assert.ok(mean('key1', 0, 'double') < 0 && mean('key2', 0, 'double') > 0);
});

test('a display shows the temperature, the one it is set to and the humidity', () => {
    const states = {
        'climate.a': { state: 'heat', attributes: { current_temperature: 22.3, temperature: 24 } },
        'sensor.t': { state: '20.94', attributes: {} },
        'sensor.h': { state: '49', attributes: {} },
        'sensor.gone': { state: 'unavailable', attributes: {} },
    };
    const wth = { insert: 'hmip_wth', entity: 'climate.a', humidity: 'sensor.h' };
    assert.deepEqual(displayText('hmip_wth', fieldValues(wth, states)), { big: '22.3°', small: '>24.0 49%' });
    const sthd = { insert: 'hmip_sthd', entity: null, temp: 'sensor.t', humidity: 'sensor.gone' };
    assert.deepEqual(displayText('hmip_sthd', fieldValues(sthd, states)), { big: '20.9°', small: '' });
    assert.equal(displayText('hmip_sthd', fieldValues({ insert: 'hmip_sthd', entity: null }, states)), null);
    // both displays show the same from the same links
    assert.deepEqual(fieldValues({ ...wth, insert: 'hmip_sthd' }, states), fieldValues(wth, states));
    assert.deepEqual(fieldValues({ ...sthd, insert: 'hmip_wth' }, states), fieldValues(sthd, states));
    // without a display
    assert.equal(displayText('hmip_sth', fieldValues({ ...sthd, insert: 'hmip_sth' }, states)), null);
    assert.ok(opensMenu(frame(wth)) && opensMenu(frame(sthd)));
    for (const [x, y] of displayGlow({ x: 0, y: 0, k: 1 }, { big: '-18.8°', small: '>28.8 100%' }).flat()) {
        assert.ok(Math.abs(x) < 0.0195 && y > 0.0015 && y < 0.0215, `${x}/${y}`);
    }
});

test('a cavity wall box: flush and without a frame alone, in a frame with anything else', () => {
    const box = { insert: 'box', entity: 'switch.relay', power: 'sensor.w' };
    assert.equal(flushDepth([box, box]), IN_WALL);
    assert.equal(flushDepth([box, { insert: 'blank', entity: null }]), FLUSH);
    for (const [x, y, z] of draw(['box'], false, IN_WALL).all) {
        assert.ok(Math.hypot(x, y - 0.0425) < 0.035 && z < 0, `${x}/${y}/${z}`);
    }
    assert.ok(draw(['box', 'blank']).all.some(p => p[2] >= FLUSH / 2));
    // a tap tells what it does instead of switching it
    assert.ok(opensMenu(frame(box)));
    assert.deepEqual(fieldInfos(box), ['sensor.w']);
    assert.deepEqual(fieldInfos({ insert: 'schuko', entity: null, power: 'sensor.w' }), []);
});
