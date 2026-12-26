import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, validateMappings } from '../frontend/entities';
import { roomBox, roomButton } from '../frontend/vacuum-rooms';
import type { IoAccess, StateObject } from '../frontend/model';

const BASE = 'dreame.0.722544921.remote.custom-room-cleaning';
const state = (type: string, write = true): StateObject =>
    ({ type: 'state', common: { name: 'x', type, role: 'switch', read: true, write } }) as StateObject;

// the rooms of two maps, as the adapter dreame makes them (map-1: the ground floor, map-64: upstairs)
const boxes: Record<string, StateObject> = {
    [`${BASE}.map-1.room-1`]: state('boolean'),
    [`${BASE}.map-1.living-room`]: state('boolean'),
    [`${BASE}.map-1.kitchen`]: state('boolean'),
};
const objects: Record<string, StateObject> = {
    ...boxes,
    [`${BASE}.map-64.room-1`]: state('boolean'),
    [`${BASE}.start`]: state('boolean'),
    [`${BASE}.active-map`]: state('string'),
};

test('roomBox knows the room checkboxes of a Dreame only', () => {
    assert.deepEqual(roomBox(`${BASE}.map-64.living-room`), { base: BASE, map: '64' });
    assert.equal(roomBox(`${BASE}.start`), null);
    assert.equal(roomBox(`${BASE}.active-map`), null);
    assert.equal(roomBox('roborock.0.Devices.1.rooms.16.roomClean'), null);
});

test('the button of a room selects its map, ticks only that room and presses start', async () => {
    const id = `${BASE}.map-1.living-room`;
    const m = roomButton(id, boxes, objects, 'button.abc', 'Saugen: Wohnzimmer');
    assert.ok(m);
    assert.equal(m.state, id);
    assert.deepEqual(m.actions?.press, [
        { id: `${BASE}.active-map`, value: '1' },
        { id: `${BASE}.map-1.kitchen`, value: false },
        { id: `${BASE}.map-1.room-1`, value: false },
        { id, value: true },
        { id: `${BASE}.start`, value: true },
    ]);
    assert.deepEqual(m.actions?.turn_on, m.actions?.press);
    // the store takes it: every rule writes a writable datapoint
    validateMappings([m], objects);
    // and execute() writes the rules in this order (a card's room chip presses the button)
    const written: [string, unknown][] = [];
    const io = {
        getObjects: async (ids: string[]) => Object.fromEntries(ids.map(i => [i, objects[i]])),
        getState: async () => null,
        setState: async (i: string, value: unknown) => void written.push([i, value]),
    } as unknown as IoAccess;
    await execute([m], 'button', 'press', { entity_id: 'button.abc' }, io);
    assert.deepEqual(written, [
        [`${BASE}.active-map`, '1'],
        [`${BASE}.map-1.kitchen`, false],
        [`${BASE}.map-1.room-1`, false],
        [id, true],
        [`${BASE}.start`, true],
    ]);
});

test('no button without a start to press or for a checkbox that cannot be written', () => {
    const id = `${BASE}.map-1.living-room`;
    const { [`${BASE}.start`]: _start, ...noStart } = objects;
    assert.equal(roomButton(id, boxes, noStart, 'button.abc', 'x'), null);
    assert.equal(roomButton(id, { ...boxes, [id]: state('boolean', false) }, objects, 'button.abc', 'x'), null);
    assert.equal(roomButton(`${BASE}.start`, boxes, objects, 'button.abc', 'x'), null);
    // an adapter without active-map: the rooms and start only
    const { [`${BASE}.active-map`]: _map, ...noMap } = objects;
    assert.equal(roomButton(id, boxes, noMap, 'button.abc', 'x')?.actions?.press[0].id, `${BASE}.map-1.kitchen`);
});
