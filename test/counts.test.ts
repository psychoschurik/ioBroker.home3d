// The counts of the adapter's process, tested in the bundle it runs (build/counts.js, `npm run build-backend`): the
// device logic of the 3D view is only in there.
import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import type * as CountsModule from '../src/counts';
import type { StateObject, StateValue } from '../frontend/model';

const { countProject, floorKey, neededIds, readProject } = require(join(__dirname, '../build/counts.js')) as typeof CountsModule;

const square = (x: number, z: number): [number, number][] => [
    [x, z],
    [x + 4, z],
    [x + 4, z + 4],
    [x, z + 4],
];
const opening = (id: string, room_id: string, more: object = {}): object => ({
    id,
    room_id,
    edge: 0,
    offset: 1,
    width: 1,
    height: 1.2,
    sill: 0.9,
    type: 'window',
    ...more,
});
const contact = (name: string, device_class: string, area_id?: string): object => ({
    entity_id: `binary_sensor.${name}`,
    state: `hm.0.${name}`,
    name,
    attributes: { device_class },
    ...(area_id ? { area_id } : {}),
});

function building(): any {
    return {
        version: 1,
        presence: [],
        settings: {},
        floors: [
            {
                id: 'eg',
                name: 'Erdgeschoss',
                elevation: 0,
                height: 2.6,
                rooms: [
                    { id: 'kitchen', name: 'Küche', area_id: 'enum.rooms.kitchen', points: square(0, 0) },
                    { id: 'hall', name: 'Flur', area_id: null, points: square(4, 0) },
                ],
                openings: [
                    // no contact chosen: the page finds the one of the room
                    opening('w1', 'kitchen'),
                    opening('d1', 'hall', { type: 'door', contact: 'binary_sensor.front', sill: 0 }),
                    opening('g1', 'hall', { type: 'garage', cover: 'cover.garage', sill: 0 }),
                ],
                furniture: [
                    // a lamp behind a relay, named in the plan
                    { id: 'f1', type: 'lamp_ceiling', x: 5, z: 1, rotation: 0, w: 0.4, d: 0.4, h: 0.2, entity: 'switch.relay', name: 'Flurlampe' },
                ],
                placements: [],
            },
            {
                id: 'og.1',
                name: 'Obergeschoss',
                elevation: 2.6,
                height: 2.6,
                rooms: [{ id: 'bath', name: 'Bad', area_id: 'enum.rooms.bath', points: square(0, 0) }],
                openings: [opening('w2', 'bath', { contact: 'binary_sensor.bath', contact_invert: true, tilt: 'binary_sensor.bath_tilt' })],
                furniture: [],
                placements: [],
            },
        ],
    };
}

const mappings = [
    contact('kitchen_window', 'window', 'enum.rooms.kitchen'),
    contact('front', 'door'),
    contact('bath', 'window'),
    contact('bath_tilt', 'window'),
    contact('cellar', 'window'),
    contact('motion', 'motion', 'enum.rooms.kitchen'),
    { entity_id: 'cover.garage', state: 'hm.0.garage', name: 'Garagentor', attributes: { device_class: 'garage' }, map: { true: 'open', false: 'closed' } },
    { entity_id: 'light.bath', state: 'hm.0.light_bath', name: 'Bad Licht', area_id: 'enum.rooms.bath' },
    { entity_id: 'light.garden', state: 'hm.0.light_garden', name: 'Gartenlicht' },
    { entity_id: 'switch.relay', state: 'hm.0.relay', name: 'Relais 3' },
    { entity_id: 'switch.pump', state: 'hm.0.pump', name: 'Pumpe' },
    { entity_id: 'sensor.power', state: 'hm.0.power', name: 'Leistung' },
];
const objects: Record<string, StateObject> = Object.fromEntries(
    (mappings as { state: string }[]).map(m => [m.state, { type: 'state', common: { type: 'boolean' } }]),
);
const states = (values: Record<string, unknown>): Record<string, StateValue> =>
    Object.fromEntries(Object.entries(values).map(([id, val]) => [`hm.0.${id}`, { val, ts: 1, lc: 1 }]));
const shut = { kitchen_window: false, front: false, bath: true, bath_tilt: false, cellar: false, garage: false };
const project = (plans: Record<string, unknown> = { main: { id: 'main', name: null, building: building() } }) =>
    readProject(JSON.stringify({ version: 2, plans, images: {}, mappings, locate_plan: 'main' }));

test('nothing open, nothing on; datapoints without a value count as nothing', () => {
    for (const s of [states(shut), {}]) {
        const c = countProject(project(), s, objects);
        assert.deepEqual(c.all, { open: [], lightsOn: [] });
        assert.deepEqual([...c.floors.keys()], ['main/eg', 'main/og.1']);
        assert.deepEqual(c.floors.get('main/eg'), { open: [], lightsOn: [] });
    }
});

test('windows, doors and gates per floor: found by the room, chosen, inverted, by the drive', () => {
    const c = countProject(
        project(),
        states({ kitchen_window: true, front: true, bath: false, bath_tilt: false, cellar: true, garage: true }),
        objects,
    );
    assert.deepEqual(c.floors.get(floorKey('main', 'eg'))!.open, ['Flur front', 'Flur Garagentor', 'Küche kitchen_window']);
    assert.deepEqual(c.floors.get(floorKey('main', 'og.1'))!.open, ['Bad bath']);
    // a window that is in no plan is on no floor, but open all the same
    assert.equal(c.all.open.length, 5);
    assert.ok(c.all.open.includes('cellar'));
});

test('a window named in the plan names its contact, also the one the room gave it', () => {
    const b = building();
    b.floors[0].openings[0].name = 'Fenster Spüle';
    b.floors[1].openings[0].name = 'Dachfenster';
    const c = countProject(
        project({ main: { id: 'main', name: null, building: b } }),
        states({ ...shut, kitchen_window: true, bath: false }),
        objects,
    );
    assert.deepEqual(c.floors.get(floorKey('main', 'eg'))!.open, ['Küche Fenster Spüle']);
    assert.deepEqual(c.floors.get(floorKey('main', 'og.1'))!.open, ['Bad Dachfenster']);
});

test('lights per floor: a lamp behind a relay counts, a pump does not; its name in the plan', () => {
    const c = countProject(
        project(),
        states({ ...shut, light_bath: true, light_garden: true, relay: true, pump: true }),
        objects,
    );
    assert.deepEqual(c.floors.get('main/eg')!.lightsOn, ['Flurlampe']);
    assert.deepEqual(c.floors.get('main/og.1')!.lightsOn, ['Bad Licht']);
    assert.deepEqual(c.all.lightsOn, ['Bad Licht', 'Flurlampe', 'Gartenlicht']);
    assert.deepEqual(c.all.open, []);
});

test('several plans: a copy counts a device once for the project, the trash not at all', () => {
    const p = project({
        main: { id: 'main', name: null, building: building() },
        copy: { id: 'copy', name: 'Kopie', building: building() },
        old: { id: 'old', name: 'Alt', building: building(), deleted_at: 1 },
        shed: {
            id: 'shed',
            name: 'Schuppen',
            building: { version: 1, presence: [], settings: {}, floors: [{ id: 'f', name: 'Schuppen', rooms: [], openings: [], furniture: [], placements: [] }] },
        },
    });
    const c = countProject(p, states({ ...shut, bath: true, front: true, relay: true }), objects);
    assert.deepEqual([...c.floors.keys()], ['main/eg', 'main/og.1', 'copy/eg', 'copy/og.1', 'shed/f']);
    assert.equal(c.floors.get('copy/eg')!.open.length, 1);
    // the bath's contact is inverted (true = closed): the plan without this window must not take it as open
    assert.deepEqual(c.all, { open: ['Flur front'], lightsOn: ['Flurlampe'] });
    assert.deepEqual(c.floors.get('shed/f'), { open: [], lightsOn: [] });
});

test('only the datapoints of windows and lights are followed', () => {
    const ids = neededIds(project(), objects).map(id => id.slice('hm.0.'.length));
    assert.deepEqual(ids.sort(), ['bath', 'bath_tilt', 'cellar', 'front', 'garage', 'kitchen_window', 'light_bath', 'light_garden', 'relay']);
});

test('a condition and a dimmer: its datapoints are followed, too', () => {
    const p = readProject(
        JSON.stringify({
            version: 2,
            plans: { main: { id: 'main', building: building() } },
            images: {},
            mappings: [
                { entity_id: 'light.dim', state: 'a.level', convert: 'on_off', name: 'Dimmer', attributes: { brightness: { id: 'a.bri' } }, when: { id: 'a.mode', values: ['on'] } },
            ],
        }),
    );
    assert.deepEqual(neededIds(p, {}).sort(), ['a.bri', 'a.level', 'a.mode']);
    const on = (mode: string, level: number): string[] =>
        countProject(p, { 'a.level': { val: level }, 'a.mode': { val: mode } }, {}).all.lightsOn;
    assert.deepEqual(on('on', 40), ['Dimmer']);
    assert.deepEqual(on('on', 0), []);
    assert.deepEqual(on('off', 40), []);
});

test('a file that is no project is refused', () => {
    assert.throws(() => readProject('{}'), /no floor plans/);
    assert.throws(() => readProject('{"plans":'));
});
