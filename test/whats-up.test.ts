import assert from 'node:assert/strict';
import test from 'node:test';
import { checkItems, fixAll, isPhone, settled, stepNow, whatsUp, type UpInput, type UpRoom } from '../frontend/vendor-ext/whats-up';

const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });
const kitchen: UpRoom = { id: 'kitchen', floorId: 'eg', name: 'Küche' };
const living: UpRoom = { id: 'living', floorId: 'eg', name: 'Wohnzimmer' };
const hall: UpRoom = { id: 'hall', floorId: 'eg', name: 'Flur' };
const ROOMS: Record<string, UpRoom> = {
    'light.k1': kitchen,
    'light.k2': kitchen,
    'light.l1': living,
    'media_player.tv': living,
    'lock.front': hall,
    'binary_sensor.terrace': living,
    'binary_sensor.smoke': hall,
};

function input(states: UpInput['states'], extra: Partial<UpInput> = {}): UpInput {
    return {
        states,
        roomOf: id => ROOMS[id] ?? null,
        name: id => id.split('.')[1],
        openings: [],
        planContacts: new Set(),
        alerts: [],
        health: [],
        t: (key, vars) => (vars ? `${key}(${Object.values(vars).join(',')})` : key),
        ...extra,
    };
}

test('lights on: one item per room, all off with one tap', () => {
    const items = whatsUp(
        input({ 'light.k1': st('on'), 'light.k2': st('on'), 'light.l1': st('on'), 'light.off': st('off'), 'light.x': st('on') }),
    );
    const lights = items.filter(i => i.group === 'on');
    assert.deepEqual(
        lights.map(i => [i.name, i.room?.name ?? null, i.fix?.ids]),
        [
            ['up_lights(2)', 'Küche', ['light.k1', 'light.k2']],
            ['l1', 'Wohnzimmer', ['light.l1']],
            ['x', null, ['light.x']],
        ],
    );
    assert.equal(lights[0].fix?.service, 'turn_off');
    assert.ok(lights.every(i => i.check));
});

test('open windows of the plan, contacts, gates and locks; the plan decides for its own contacts', () => {
    const items = whatsUp(
        input(
            {
                'binary_sensor.kitchen_window': st('on', { device_class: 'window' }),
                'binary_sensor.terrace': st('on', { device_class: 'door' }),
                'binary_sensor.motion': st('on', { device_class: 'motion' }),
                'cover.garage': st('open', { device_class: 'garage' }),
                'cover.blind': st('open', { device_class: 'shutter' }),
                'lock.front': st('unlocked'),
                'lock.back': st('locked'),
                'lock.shed': st('jammed'),
            },
            {
                planContacts: new Set(['binary_sensor.kitchen_window']),
                openings: [{ entity: 'binary_sensor.kitchen_window', kind: 'window', tilted: true, close: null, room: kitchen }],
            },
        ),
    );
    assert.deepEqual(
        items.map(i => [i.group, i.entity, i.status]),
        [
            ['open', 'binary_sensor.kitchen_window', 'up_tilted'],
            ['open', 'binary_sensor.terrace', 'up_open'],
            ['open', 'cover.garage', 'up_open'],
            ['lock', 'lock.front', 'up_unlocked'],
            ['lock', 'lock.shed', 'up_jammed'],
        ],
    );
    assert.deepEqual(items[2].fix, { domain: 'cover', service: 'close_cover', ids: ['cover.garage'], label: 'up_close' });
    assert.equal(items[3].fix?.service, 'lock');
    // a jammed lock cannot be locked with a tap
    assert.equal(items[4].fix, null);
});

test('a gate of the plan is listed once, with its drive', () => {
    const items = whatsUp(
        input(
            { 'cover.gate': st('open', { device_class: 'gate' }), 'binary_sensor.gate': st('on', { device_class: 'garage_door' }) },
            {
                planContacts: new Set(['binary_sensor.gate', 'cover.gate']),
                openings: [{ entity: 'binary_sensor.gate', kind: 'garage', tilted: false, close: 'cover.gate', room: null }],
            },
        ),
    );
    assert.equal(items.length, 1);
    assert.equal(items[0].fix?.ids[0], 'cover.gate');
});

test('warnings first, the health last, neither in the house check', () => {
    const items = whatsUp(
        input(
            { 'media_player.tv': st('playing'), 'light.k1': st('on') },
            {
                alerts: [{ kind: 'smoke', entity: 'binary_sensor.smoke', text: 'Rauch', room: hall }],
                health: [
                    { entity: 'binary_sensor.smoke', problem: 'battery', battery: 9 },
                    { entity: 'sensor.attic', problem: 'unreach', battery: null },
                    { entity: 'sensor.cellar', problem: 'battery', battery: null },
                ],
            },
        ),
    );
    assert.deepEqual(
        items.map(i => [i.group, i.status]),
        [
            ['alert', ''],
            ['on', 'up_on'],
            ['on', 'up_playing'],
            ['tech', 'up_battery(9)'],
            ['tech', 'up_unreach'],
            ['tech', 'up_battery_low'],
        ],
    );
    assert.deepEqual(
        checkItems(items).map(i => i.entity),
        ['light.k1', 'media_player.tv'],
    );
    assert.equal(items[2].fix?.service, 'media_pause');
});

test('the house check follows its steps by key', () => {
    const before = whatsUp(input({ 'light.k1': st('on'), 'light.k2': st('on'), 'lock.front': st('unlocked') }));
    const steps = checkItems(before);
    assert.equal(steps.length, 2);
    // one light of the kitchen went off: the step stays, with one light now
    const later = whatsUp(input({ 'light.k1': st('on'), 'light.k2': st('off'), 'lock.front': st('locked') }));
    assert.equal(settled(steps[0], later), true);
    assert.equal(settled(steps[1], later), false);
    assert.equal(stepNow(steps[1], later).fix?.ids.length, 1);
    assert.equal(stepNow(steps[0], later), steps[0]);
});

test('the phone view by address or screen', () => {
    assert.equal(isPhone('?phone'), true);
    assert.equal(isPhone('?phone=1'), true);
    assert.equal(isPhone('?phone=0'), false);
    // no matchMedia in node: not a phone
    assert.equal(isPhone(''), false);
});

test('all off: one call per service with every entity', () => {
    const items = whatsUp(
        input({ 'light.k1': st('on'), 'light.k2': st('on'), 'light.l1': st('on'), 'media_player.tv': st('playing'), 'lock.front': st('unlocked') }),
    );
    assert.deepEqual(
        fixAll(items.filter(i => i.group === 'on')).map(f => [f.service, f.ids]),
        [
            ['turn_off', ['light.k1', 'light.k2', 'light.l1']],
            ['media_pause', ['media_player.tv']],
        ],
    );
});

test('names without the room in front', () => {
    const items = whatsUp(
        input(
            { 'binary_sensor.kitchen_window': st('on', { device_class: 'window' }) },
            { name: (id, room) => `${room?.name ?? '-'}:${id}`, roomOf: () => kitchen },
        ),
    );
    assert.equal(items[0].name, 'Küche:binary_sensor.kitchen_window');
});
