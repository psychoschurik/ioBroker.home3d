import assert from 'node:assert/strict';
import test from 'node:test';
import {
    dockAt,
    drawnSpot,
    glideAt,
    glideTo,
    parkingPlace,
    parkingShare,
    parkingTexts,
    planReference,
    readPosition,
    robotSpot,
    type RobotSpot,
} from '../frontend/vendor-ext/robot-position';

const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const plan = {
    reference: 'home3d.0/default/main',
    floors: [
        { id: 'eg', elevation: 0 },
        { id: 'og', elevation: 2.79 },
    ],
    dockFloor: 'eg',
};
const spotOf = (position: string | undefined, angle?: string): RobotSpot | null =>
    robotSpot(
        {
            'sensor.pos': position === undefined ? undefined : { state: position },
            'sensor.angle': angle === undefined ? undefined : { state: angle },
        },
        { robot_position: 'sensor.pos', robot_angle: 'sensor.angle' },
        plan,
    );
const at = (x: number, z: number, heading: number | null = null, floorId = 'eg'): RobotSpot => ({
    floorId,
    pos: [x, z],
    heading,
});

test('a position is JSON with x and z; height and reference may be missing', () => {
    assert.deepEqual(readPosition('{"x":9.55,"y":2.79,"z":9.38,"reference":"home3d.0/default/main"}'), {
        x: 9.55,
        y: 2.79,
        z: 9.38,
        reference: 'home3d.0/default/main',
        angle: null,
    });
    assert.deepEqual(readPosition('{"x":0,"z":-1}'), { x: 0, z: -1, y: null, reference: null, angle: null });
    assert.equal(readPosition('{"x":0,"z":-1,"angle":90}')?.angle, 90);
    for (const bad of [undefined, '', 'unavailable', '{', '[1,2]', '5', '{"x":1}', '{"x":"1","z":2}', '{"x":1,"z":null}']) {
        assert.equal(readPosition(bad), null, String(bad));
    }
    assert.equal(readPosition('{"x":1,"z":2,"reference":7}'), null);
});

test('a position of another project or plan does not count', () => {
    assert.equal(planReference('main', 'default'), plan.reference);
    assert.ok(spotOf('{"x":5,"z":3,"reference":"home3d.0/default/main"}'));
    assert.ok(spotOf('{"x":5,"z":3}'));
    assert.equal(spotOf('{"x":5,"z":3,"reference":"home3d.0/boat/main"}'), null);
    assert.equal(spotOf('{"x":5,"z":3,"reference":"home3d.0/default/garden"}'), null);
});

test('nothing linked, no value or a removed datapoint: the robot moves as before', () => {
    assert.equal(robotSpot({}, {}, plan), null);
    assert.equal(robotSpot({}, { robot_position: 'none' }, plan), null);
    assert.equal(spotOf(undefined), null);
    assert.equal(spotOf('unavailable'), null);
});

test('the height gives the floor, without it the robot is on the floor of its dock', () => {
    assert.equal(spotOf('{"x":5,"y":2.79,"z":3}')?.floorId, 'og');
    // the floor's height was changed a little in the plan since
    assert.equal(spotOf('{"x":5,"y":2.6,"z":3}')?.floorId, 'og');
    assert.equal(spotOf('{"x":5,"y":0,"z":3}')?.floorId, 'eg');
    assert.equal(spotOf('{"x":5,"z":3}')?.floorId, 'eg');
    const same = { ...plan, floors: [{ id: 'garage', elevation: 0 }, ...plan.floors] };
    assert.equal(robotSpot({ p: { state: '{"x":5,"y":0,"z":3}' } }, { robot_position: 'p' }, same)?.floorId, 'eg');
});

test('0° looks along x, 90° along z; without a number the way decides', () => {
    // the viewer turns the robot by its heading, 0 = +z: it looks along (sin, cos)
    const looks = (angle: string): [number, number] => {
        const h = spotOf('{"x":5,"z":3}', angle)!.heading!;
        return [Math.sin(h), Math.cos(h)];
    };
    near(looks('0')[0], 1);
    near(looks('90')[1], 1);
    near(looks('180')[0], -1);
    near(looks('270')[1], -1);
    assert.equal(spotOf('{"x":5,"z":3}', 'unavailable')?.heading, null);
    assert.equal(spotOf('{"x":5,"z":3}', '')?.heading, null);
    assert.equal(spotOf('{"x":5,"z":3}')?.heading, null);
    // a direction in the position counts while none is linked; a linked one wins
    near(Math.sin(spotOf('{"x":5,"z":3,"angle":0}')!.heading!), 1);
    near(Math.cos(spotOf('{"x":5,"z":3,"angle":0}', '90')!.heading!), 1);
});

test('a position from the robot\'s own map wins over a linked datapoint; without one the datapoint counts', () => {
    const states = { 'sensor.pos': { state: '{"x":1,"z":1}' } };
    const robot = { robot_position: 'sensor.pos' };
    const fromMap = '{"x":4,"z":2,"y":0,"reference":"home3d.0/default/main","angle":90}';
    const spot = robotSpot(states, robot, plan, fromMap)!;
    assert.deepEqual(spot.pos, [4, 2]);
    near(Math.cos(spot.heading!), 1);
    assert.deepEqual(robotSpot(states, robot, plan, '')?.pos, [1, 1]);
    assert.deepEqual(robotSpot(states, robot, plan, undefined)?.pos, [1, 1]);
    assert.deepEqual(robotSpot({}, {}, plan, fromMap)?.pos, [4, 2]);
});

const BUILT_IN = parkingShare('robot_vacuum', () => NaN);

/** Where the 3D view parks the robot at a dock (robotInfos of view3d.ts). */
const parked = (dock: { x: number; z: number; rotation: number }, off: number): { pos: [number, number]; heading: number } => {
    const a = (dock.rotation * Math.PI) / 180;
    return { pos: [dock.x - Math.sin(a) * off, dock.z + Math.cos(a) * off], heading: -a };
};

test('the parking place: the built-in dock has its own, a pack says it by its model', () => {
    assert.equal(BUILT_IN, 0.14);
    assert.equal(
        parkingShare('pack:home3d.smarthome:robot_vacuum', () => 0.227),
        0.227,
    );
    for (const rotation of [0, 37, 90, 180, 270]) {
        const dock = { x: 3, z: 0.4, rotation, d: 0.5 };
        const place = parkingPlace(dock, 0.227);
        const { pos } = parked(dock, 0.5 * 0.227);
        near(place[0], pos[0]);
        near(place[1], pos[1]);
    }
    // turned by 90° the front looks along -x
    near(parkingPlace({ x: 3, z: 1, rotation: 90, d: 1 }, 0.2)[0], 2.8);
});

test('the parking place to copy: two decimals', () => {
    const dock = { x: 8, z: 0.4, rotation: 271.5, d: 0 };
    assert.deepEqual(parkingTexts(dock, 0.14, 'en'), { x: '8.00', z: '0.40' });
    assert.deepEqual(parkingTexts(dock, 0.14, 'de'), { x: '8,00', z: '0,40' });
    // no "-0.00"
    assert.equal(parkingTexts({ ...dock, x: -0.001 }, 0.14, 'en').x, '0.00');
});

test('the dock goes where its parking place lies under the robot, in every rotation', () => {
    // the built-in dock and one of a pack, whose robot stands further out
    for (const [d, parking] of [
        [0.5, BUILT_IN],
        [0.62, 0.227],
    ]) {
        for (const rotation of [0, 37, 90, 180, 270, 345]) {
            const place = dockAt(at(4.2, 1.7), { x: 4.6, z: 1.65, rotation, d }, parking);
            assert.equal(place.rotation, rotation);
            const { pos } = parked(place, d * parking);
            near(pos[0], 4.2, 0.001);
            near(pos[1], 1.7, 0.001);
        }
    }
});

test('with a direction the dock is turned too, the way round nearer to its rotation so far', () => {
    for (const real of [0, 60, 90, 200, 350]) {
        for (const turned of [-20, 0, 20]) {
            const { heading } = parked({ x: 0, z: 0, rotation: real }, 0);
            // docked backwards it looks away from the dock, forwards into it
            for (const h of [heading, heading + Math.PI]) {
                const dock = { x: 3, z: 3, rotation: (real + turned + 360) % 360, d: 0.5 };
                const place = dockAt(at(3.1, 3.2, h), dock, BUILT_IN);
                assert.equal(place.rotation, real, `${real}° placed ${turned}° off`);
                const { pos } = parked(place, 0.5 * BUILT_IN);
                near(pos[0], 3.1, 0.001);
                near(pos[1], 3.2, 0.001);
            }
        }
    }
});

test('the first position puts the robot there, the next ones it glides to in their rhythm', () => {
    const first = glideTo(null, at(5, 3), 0.7, 1000);
    const start = glideAt(first, 1000);
    assert.deepEqual(start.pos, [5, 3]);
    near(start.heading, 0.7);
    assert.equal(start.moving, false);
    const a = glideTo(first, at(5.4, 3), 0, 3000);
    near(glideAt(a, 4000).pos[0], 5.2);
    // it turned into its way (along x)
    near(glideAt(a, 4000).heading, Math.PI / 2);
    assert.equal(glideAt(a, 4000).moving, true);
    near(glideAt(a, 5000).pos[0], 5.4);
    assert.equal(glideAt(a, 5000).moving, false);
    // a position that comes early takes over where the robot is drawn
    const b = glideTo(a, at(5.4, 3.4), 0, 4000);
    assert.deepEqual(b.from, glideAt(a, 4000).pos);
    assert.equal(b.ms, 1000);
    // after a rest the usual time
    assert.equal(glideTo(b, at(5.4, 3.6), 0, 600000).ms, 2000);
});

test('the same position again does not start over, a new direction only turns', () => {
    const a = glideTo(glideTo(null, at(5, 3, 0), 0, 0), at(5.4, 3, 0), 0, 2000);
    assert.equal(glideTo(a, at(5.4, 3, 0), 0, 2500), a);
    const turned = glideTo(a, at(5.4, 3, 1), 0, 2500);
    assert.equal(turned.start, a.start);
    near(glideAt(turned, 3000).heading, 1);
    near(glideAt(turned, 3000).pos[0], 5.2);
    // the short way round
    const back = glideTo(glideTo(null, at(5, 3, 3), 0, 0), at(5, 3, -3), 0, 1000);
    assert.ok(Math.abs(glideAt(back, 1250).heading) > 3);
});

test('another floor or a way no robot drives: it appears there', () => {
    const a = glideTo(null, at(5, 3), 0, 0);
    assert.deepEqual(glideAt(glideTo(a, at(5.2, 3, null, 'og'), 0, 2000), 2000).pos, [5.2, 3]);
    assert.deepEqual(glideAt(glideTo(a, at(15, 3), 0, 2000), 2000).pos, [15, 3]);
});

test('docked, the robot is drawn on its parking place, wherever its map has it; else where it reports to be', () => {
    const dock = { floorId: 'eg', rest: [3, 1.2] as [number, number], restHeading: -Math.PI / 2 };
    const parkedSpot = { floorId: 'eg', pos: [3, 1.2], heading: -Math.PI / 2 };
    assert.deepEqual(drawnSpot(at(3.08, 1.25, 0), 'docked', dock), parkedSpot);
    assert.deepEqual(drawnSpot(at(9, 9, null, 'og'), 'docked', dock), parkedSpot);
    // passing its dock, on the way home, without a linked vacuum or while that is not available
    for (const state of ['cleaning', 'returning', 'idle', 'error', 'unavailable', undefined]) {
        const spot = at(3.08, 1.25, 0);
        assert.equal(drawnSpot(spot, state, dock), spot, String(state));
    }
    // without a valid position it moves as before
    assert.equal(drawnSpot(null, 'docked', dock), null);
});
