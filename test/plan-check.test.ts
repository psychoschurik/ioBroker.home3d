// The plan check of the editor (plan-check.ts): what it finds in a floor plan and what its repairs make of it, with the
// walls as the 3D view builds them.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    changesPlan,
    checkPlan,
    crossesItself,
    linksOf,
    overlapArea,
    repair,
    wallTools,
    type CheckFloor,
    type CheckPlan,
    type CheckTools,
    type Finding,
    type Vec2,
    type WallGeometry,
} from '../frontend/vendor-ext/plan-check';

// the 3D view's own geometry; its imports end in .ts, which the types of the tests do not allow
const geometry: WallGeometry = {
    ...(require('../src-www/src/geometry/walls') as Omit<WallGeometry, 'closeGaps'>),
    closeGaps: (require('../src-www/src/geometry/gaps') as Pick<WallGeometry, 'closeGaps'>).closeGaps,
};

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];
const room = (id: string, points: Vec2[], extra: object = {}): any => ({ id, name: id, area_id: null, points, ...extra });
const door = (id: string, room_id: string, edge: number, offset: number, extra: object = {}): any => ({
    id,
    room_id,
    edge,
    offset,
    width: 1,
    type: 'door',
    sill: 0,
    height: 2,
    contact: null,
    ...extra,
});
const item = (id: string, x: number, z: number, extra: object = {}): any => ({
    id,
    type: 'sofa',
    x,
    z,
    rotation: 0,
    w: 2,
    d: 0.9,
    ...extra,
});
/** Two rooms side by side, 4 × 4 m each, and what the test adds. */
const floor = (extra: Partial<CheckFloor> = {}): CheckFloor => ({
    id: 'eg',
    name: 'EG',
    elevation: 0,
    height: 2.5,
    rooms: [room('a', rect(0, 0, 4, 4)), room('b', rect(4, 0, 8, 4))],
    openings: [],
    furniture: [],
    placements: [],
    ...extra,
});
const settings = { wall_exterior: 0.3, wall_interior: 0.12 };
const plan = (...floors: CheckFloor[]): CheckPlan & { settings: any } => ({ floors, settings: { ...settings } });
const tools = (extra: Partial<CheckTools> = {}): CheckTools => ({
    ...wallTools(geometry, settings),
    known: id => !id.includes('gone'),
    missing: () => null,
    name: id => id,
    label: (kind, x) => `${kind} ${(x as { id: string }).id}`,
    areas: [],
    devices: [],
    ...extra,
});
const kinds = (found: Finding[]): string[] => found.map(f => f.kind);
/** Finds, repairs everything that can be repaired and checks that nothing repairable is left. */
function repaired(p: CheckPlan, t = tools()): CheckPlan {
    const next = structuredClone(p);
    for (let i = 0; i < 20; i++) {
        const f = checkPlan(next, tools({ ...t, ...wallTools(geometry, settings) })).find(
            x => x.fix && changesPlan(x.fix),
        );
        if (!f) {
            return next;
        }
        repair(next, f, t);
    }
    throw new Error('a repair does not make its finding go away');
}

test('the area two polygons share, their shape does not matter', () => {
    assert.equal(overlapArea(rect(0, 0, 4, 4), rect(4, 0, 8, 4)), 0, 'side by side');
    assert.ok(Math.abs(overlapArea(rect(0, 0, 4, 4), rect(3, 1, 8, 3)) - 2) < 1e-9);
    // an L around a square: the square stands in its notch
    const l: Vec2[] = [
        [0, 0],
        [4, 0],
        [4, 2],
        [2, 2],
        [2, 4],
        [0, 4],
    ];
    assert.ok(overlapArea(l, rect(2, 2, 4, 4)) < 1e-9);
    assert.ok(Math.abs(overlapArea(l, rect(1, 1, 3, 3)) - 3) < 1e-9);
    const triangle: Vec2[] = [
        [0, 0],
        [4, 0],
        [0, 4],
    ];
    assert.ok(Math.abs(overlapArea(triangle, rect(0, 0, 2, 4)) - 6) < 1e-9);
});

test('an outline that crosses itself', () => {
    assert.equal(crossesItself(rect(0, 0, 4, 4)), false);
    assert.equal(
        crossesItself([
            [0, 0],
            [4, 4],
            [4, 0],
            [0, 4],
        ]),
        true,
    );
});

test('a sound plan has no findings', () => {
    const p = plan(
        floor({
            openings: [
                door('d', 'a', 1, 2, { contact: 'none' }),
                door('w', 'a', 0, 2, { type: 'window', contact: 'binary_sensor.w' }),
                // without a contact on purpose, like the door
                door('v', 'b', 0, 2, { type: 'window', contact: 'none' }),
            ],
            furniture: [item('s', 2, 2, { entity: 'light.l' })],
            placements: [{ entity_id: 'sensor.t', x: 1, z: 1 }],
        }),
        floor({ id: 'og', name: 'OG', elevation: 2.5, rooms: [room('c', rect(0, 0, 8, 4))] }),
    );
    assert.deepEqual(checkPlan(p, tools({ devices: [['light.l'], ['sensor.t', 'sensor.t2']] })), []);
});

test('rooms: overlaps, gaps, no area, crossed outline', () => {
    // 5 cm over each other: pulled onto one line
    const strip = plan(floor({ rooms: [room('a', rect(0, 0, 4.05, 4)), room('b', rect(4, 0, 8, 4))] }));
    const found = checkPlan(strip, tools());
    assert.deepEqual(kinds(found), ['rooms_overlap']);
    assert.deepEqual(found[0].fix, { do: 'close' });
    assert.equal(found[0].vars.area, 0.2);
    assert.deepEqual(checkPlan(repaired(strip), tools()), []);
    // a metre over each other: only shown, on the smaller room
    const wide = checkPlan(plan(floor({ rooms: [room('a', rect(0, 0, 5, 4)), room('b', rect(4, 0, 8, 4))] })), tools());
    assert.deepEqual(kinds(wide), ['rooms_overlap']);
    assert.equal(wide[0].fix, undefined);
    assert.deepEqual(wide[0].at, { kind: 'room', id: 'b' });
    // a corner of a room as a room of its own
    const inside = checkPlan(plan(floor({ rooms: [room('a', rect(0, 0, 5, 4)), room('b', rect(3, 0, 5, 2))] })), tools());
    assert.deepEqual(
        inside.map(f => [f.kind, f.level, f.at?.id]),
        [['room_inside', 'hint', 'b']],
    );
    // a gap of 10 cm; one of 60 cm is a shaft
    const gap = plan(floor({ rooms: [room('a', rect(0, 0, 4, 4)), room('b', rect(4.1, 0, 8, 4))] }));
    assert.deepEqual(kinds(checkPlan(gap, tools())), ['rooms_gap']);
    assert.equal(checkPlan(gap, tools())[0].vars.cm, 10);
    assert.deepEqual(checkPlan(repaired(gap), tools()), []);
    assert.deepEqual(
        checkPlan(plan(floor({ rooms: [room('a', rect(0, 0, 4, 4)), room('b', rect(4.6, 0, 8, 4))] })), tools()),
        [],
    );
    // an overlap elsewhere: the gap is shown at its own rooms
    const both = checkPlan(
        plan(
            floor({
                rooms: [room('a', rect(0, 0, 4.05, 4)), room('b', rect(4, 0, 8, 4)), room('c', rect(20, 0, 24, 4)), room('d', rect(24.1, 0, 28, 4))],
            }),
        ),
        tools(),
    );
    assert.deepEqual(kinds(both), ['rooms_overlap', 'rooms_gap']);
    assert.equal(both[1].at?.id, 'c');
    // three rooms at one corner, 5 cm between two of them: one repair is enough
    const corner = plan(
        floor({
            rooms: [room('a', rect(0, 0, 4, 4)), room('b', rect(4.1, 0, 8, 5)), room('c', rect(0, 4, 4, 8)), room('d', rect(4, 5, 8, 8))],
        }),
    );
    repair(corner, checkPlan(corner, tools())[0], tools());
    assert.deepEqual(checkPlan(corner, tools()), []);
    const broken = plan(
        floor({
            rooms: [
                room('a', rect(0, 0, 4, 4)),
                room('flat', rect(4, 0, 4, 4)),
                room('x', [
                    [10, 0],
                    [14, 4],
                    [14, 0],
                    [10, 4],
                ]),
            ],
        }),
    );
    assert.deepEqual(kinds(checkPlan(broken, tools())), ['room_empty', 'room_crossed']);
    assert.deepEqual(
        repaired(broken).floors[0].rooms.map(r => r.id),
        ['a', 'x'],
    );
});

test('rooms and those of ioBroker: assigned by the same name, cleared when gone', () => {
    const areas = [
        { id: 'enum.rooms.kitchen', name: 'Küche' },
        { id: 'enum.rooms.bath', name: 'Bad' },
    ];
    const p = plan(
        floor({
            rooms: [
                room('a', rect(0, 0, 4, 4), { name: 'küche ' }),
                room('b', rect(4, 0, 8, 4), { area_id: 'enum.rooms.old', name: 'Flur' }),
                room('c', rect(8, 0, 12, 4), { area_id: 'enum.rooms.bath', name: 'Bad' }),
            ],
        }),
    );
    const t = tools({ areas });
    assert.deepEqual(kinds(checkPlan(p, t)), ['area_gone', 'area_same']);
    assert.deepEqual(
        repaired(p, t).floors[0].rooms.map(r => r.area_id),
        ['enum.rooms.kitchen', null, 'enum.rooms.bath'],
    );
    // while the rooms of ioBroker are not known nothing is said about them
    assert.deepEqual(checkPlan(p, tools()), []);
});

test('openings: without a wall, off its piece of wall, too wide, over each other', () => {
    const p = plan(
        floor({
            openings: [
                door('ok', 'a', 0, 2),
                door('lost', 'zz', 0, 2),
                door('far', 'a', 3, 9),
                door('off', 'b', 0, 0.3),
                door('wide', 'b', 1, 2, { width: 5 }),
            ],
        }),
    );
    const found = checkPlan(p, tools());
    assert.deepEqual(kinds(found), ['opening_lost', 'opening_lost', 'opening_wide', 'opening_off']);
    assert.deepEqual(found[0].fix, { do: 'remove' }, 'its room is gone');
    assert.equal(found[1].fix?.do, 'fit', 'its wall is there: moved onto it');
    const after = repaired(p).floors[0].openings;
    assert.deepEqual(
        after.map(o => o.id),
        ['ok', 'far', 'off', 'wide'],
    );
    assert.equal(after[0].offset, 2, 'the good one stays where it is');
    assert.equal(after[2].offset, 0.5);
    assert.equal(after[3].width, 4);

    // two in one wall: beside each other and above each other is fine
    const two = (o: object): string[] =>
        kinds(checkPlan(plan(floor({ openings: [door('d', 'a', 0, 1.5), door('w', 'a', 0, 2, o)] })), tools()));
    assert.deepEqual(two({}), ['openings_cross']);
    assert.deepEqual(two({ offset: 3 }), []);
    assert.deepEqual(two({ sill: 2.05, height: 0.4, type: 'window' }), [], 'a window above the door');
    // the same wall from the other room
    const shared = floor({ openings: [door('d', 'a', 1, 2), door('e', 'b', 3, 2)] });
    assert.deepEqual(kinds(checkPlan(plan(shared), tools())), ['openings_cross']);
});

test('devices that are gone: placed, linked, in the settings; text of the user is no link', () => {
    const p = plan(
        floor({
            openings: [door('d', 'a', 0, 2, { contact: 'binary_sensor.gone' })],
            furniture: [
                item('s', 2, 2, { name: 'light.gone', entity: 'light.gone', clients: ['sensor.gone', 'sensor.ok'] }),
                item('t', 6, 2, { pictures: [{ entity: 'media_player.gone' }] }),
                item('n', 6, 3, { type: 'note', note: { text: 'light.gone' } }),
            ],
            placements: [
                { entity_id: 'sensor.gone', x: 1, z: 1, name: 'Alt' },
                { entity_id: 'sensor.ok', x: 1, z: 2 },
            ],
        }),
    );
    p.settings.outside = 'sensor.gone';
    const found = checkPlan(p, tools());
    assert.deepEqual(
        found.map(f => `${f.kind} ${f.vars.name} ${f.fix?.do ?? '-'}`),
        [
            'link_gone binary_sensor.gone unlink',
            'link_gone light.gone unlink',
            'link_gone sensor.gone unlink',
            'link_gone media_player.gone -',
            'device_gone Alt remove',
            'setting_gone sensor.gone unlink',
        ],
    );
    const next = repaired(p) as CheckPlan & { settings: any };
    const f = next.floors[0] as any;
    assert.equal(f.openings[0].contact, null);
    assert.equal(f.furniture[0].entity, null);
    assert.deepEqual(f.furniture[0].clients, ['sensor.ok']);
    assert.equal(f.furniture[0].name, 'light.gone');
    assert.equal(f.furniture[2].note.text, 'light.gone');
    assert.deepEqual(
        f.placements.map((x: any) => x.entity_id),
        ['sensor.ok'],
    );
    assert.equal(next.settings.outside, null);
    assert.deepEqual(
        [...linksOf({ a: 'light.x', b: [{ c: 'light.x' }], entity_id: 'light.y' })],
        [['light.x', false]],
        'one place that cannot be emptied is enough',
    );
});

test('datapoints that are gone, contacts at two openings, devices in no place', () => {
    const p = plan(
        floor({
            openings: [
                door('d', 'a', 0, 1, { contact: 'binary_sensor.c' }),
                door('e', 'a', 0, 3, { contact: 'binary_sensor.c' }),
            ],
            placements: [{ entity_id: 'light.l', x: 1, z: 1 }],
        }),
    );
    const found = checkPlan(
        p,
        tools({
            missing: id => (id === 'light.l' ? 'hue.0.lamp.on' : null),
            devices: [['light.l'], ['switch.main', 'binary_sensor.c'], ['fan.f', 'sensor.f']],
        }),
    );
    assert.deepEqual(kinds(found), ['datapoint_gone', 'contact_twice', 'unplaced']);
    assert.deepEqual(found[0].fix, { do: 'datapoint', entity: 'light.l' });
    assert.equal(changesPlan(found[0].fix!), false);
    assert.equal(found[0].vars.id, 'hue.0.lamp.on');
    assert.deepEqual(found[2].vars, { n: 1, names: 'fan.f' }, 'a device counts as placed by any of its datapoints');
    assert.deepEqual(checkPlan(plan(), tools({ devices: [['fan.f']] })), [], 'an empty plan');
    assert.deepEqual(checkPlan(plan(floor({ rooms: [] })), tools({ devices: [['fan.f']] })), [], 'no room yet');
    // left as it is: only for the devices it named
    const key = (...devices: string[][]): string => checkPlan(plan(floor()), tools({ devices }))[0].key;
    assert.equal(key(['fan.f'], ['fan.g']), key(['fan.g'], ['fan.f']));
    assert.notEqual(key(['fan.f']), key(['fan.f'], ['fan.g']));
});

test('furniture twice in one place and far outside', () => {
    const p = plan(
        floor({
            furniture: [
                item('s1', 2, 2),
                item('s2', 2.01, 2, { entity: 'light.l' }),
                item('s3', 2, 2, { rotation: 90 }),
                item('far', 60, 2),
            ],
        }),
    );
    const found = checkPlan(p, tools());
    assert.deepEqual(kinds(found), ['item_twice', 'item_lost']);
    assert.equal(found[0].at?.id, 's1', 'the one with a link stays');
    const next = repaired(p).floors[0].furniture;
    assert.deepEqual(
        next.map(m => m.id),
        ['s2', 's3', 'far'],
    );
    assert.deepEqual([next[2].x, next[2].z], [2.4, 2], 'beside what stands in the middle of the room');
    // a garden belongs to the plan
    const garden = { id: 'g', points: rect(50, 0, 70, 10) };
    assert.deepEqual(checkPlan(plan(floor({ furniture: [item('far', 60, 2)], outdoor: [garden] })), tools()), []);
});

test('floors in each other: the upper one and all above it move up', () => {
    const p = plan(
        floor({ height: 2.8 }),
        floor({ id: 'og', name: 'OG', elevation: 2.5 }),
        floor({ id: 'dg', name: 'DG', elevation: 5 }),
        // beside the house: nothing stands on it
        floor({ id: 'gar', name: 'Garage', elevation: 1, rooms: [room('g', rect(20, 0, 24, 4))] }),
    );
    const found = checkPlan(p, tools());
    assert.deepEqual(kinds(found), ['floors_cross']);
    assert.equal(found[0].vars.m, 0.3);
    assert.deepEqual(
        repaired(p).floors.map(f => f.elevation),
        [0, 2.8, 5.3, 1],
    );
});

test('every finding has its own key and stays the same', () => {
    const p = plan(
        floor({
            openings: [door('lost', 'zz', 0, 2), door('off', 'b', 0, 0.3)],
            furniture: [item('s1', 2, 2, { entity: 'light.gone' }), item('s2', 2, 2)],
        }),
    );
    const keys = checkPlan(p, tools()).map(f => f.key);
    assert.ok(keys.length > 3);
    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual(
        checkPlan(p, tools()).map(f => f.key),
        keys,
    );
});

test('a wall across ends the piece of wall an opening stands in', () => {
    // the living room's long wall, two rooms behind it that meet at z = 4: the 3D view moves the door beside that wall
    const p = plan(
        floor({
            rooms: [room('a', rect(0, 0, 6, 5)), room('b', rect(6, 0, 10, 4)), room('c', rect(6, 4, 10, 6))],
            openings: [door('d', 'a', 1, 4.3, { width: 0.95 })],
        }),
    );
    const found = checkPlan(p, tools());
    assert.deepEqual(kinds(found), ['opening_off']);
    assert.equal(found[0].level, 'hint');
    assert.equal(found[0].vars.cm, 17);
    assert.equal(repaired(p).floors[0].openings[0].offset, 4.475);
});

test('the texts are there in every language of the 3D view, with their placeholders', () => {
    const tasks = readFileSync(join(__dirname, '..', 'tasks.ts'), 'utf8');
    const block = /const CHECK_TEXTS[^{]*\{([\s\S]*?)\n\};/.exec(tasks)![1];
    const texts = new Map<string, string[]>();
    for (const m of block.matchAll(/^ {4}(pc_[a-z_]+): \[([\s\S]*?)\],?$/gm)) {
        texts.set(m[1], [...new Set(m[2].match(/\{[a-z]+\}/g) ?? [])]);
    }
    assert.ok(texts.size >= 40, String(texts.size));
    const source = readFileSync(join(__dirname, '..', 'frontend/vendor-ext/plan-check.ts'), 'utf8');
    const kindList = /export type FindingKind =([\s\S]*?);/.exec(source)![1].match(/[a-z_]+/g)!;
    for (const kind of kindList) {
        assert.ok(texts.has(`pc_${kind}`), kind);
    }
    const dir = join(__dirname, '..', 'frontend/public/vendor/lang');
    for (const file of readdirSync(dir)) {
        const own = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
        for (const [key, places] of texts) {
            assert.ok(own[key], `${file}: ${key}`);
            assert.deepEqual([...new Set(own[key].match(/\{[a-z]+\}/g) ?? [])].sort(), [...places].sort(), `${file}: ${key}`);
        }
    }
});
