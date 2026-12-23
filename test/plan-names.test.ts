import test from 'node:test';
import assert from 'node:assert/strict';
import { planName, planNames, setPlanNames } from '../frontend/vendor-ext/plan-names';

test('a device named in the plan is named so everywhere; a placed device before its furniture', () => {
    const building = {
        floors: [
            {
                placements: [
                    { entity_id: 'light.a', name: ' Leselicht ' },
                    { entity_id: 'light.b', name: '' },
                    { entity_id: 'light.c', name: null },
                ],
                furniture: [
                    { entity: 'light.a', name: 'Stehlampe' },
                    { entity: 'light.b', name: 'Deckenlampe' },
                    { entity: 'none', name: 'Sofa' },
                    { entity: null, name: 'Tisch' },
                ],
            },
            { placements: [{ entity_id: 'light.a', name: 'Zweiter Name' }] },
        ],
    };
    assert.deepEqual(
        [...planNames(building)],
        [
            ['light.a', 'Leselicht'],
            ['light.b', 'Deckenlampe'],
        ],
    );
    assert.equal(planNames(null).size, 0);
    setPlanNames(building);
    assert.equal(planName('light.a'), 'Leselicht');
    assert.equal(planName('light.c'), undefined);
    setPlanNames(undefined);
    assert.equal(planName('light.a'), undefined);
});

test('a named window or door names its sensors, also those assigned by room; the second leaf with 2', () => {
    const building = {
        floors: [
            {
                placements: [{ entity_id: 'binary_sensor.placed', name: 'Mein Kontakt' }],
                openings: [
                    { id: 'w1', name: ' Fenster Küche links ', contact: 'binary_sensor.k1', tilt: 'binary_sensor.t1' },
                    { id: 'w2', name: 'Terrassentür', contact: null, contact2: 'binary_sensor.k2b', tilt2: 'none' },
                    { id: 'w3', name: '', contact: 'binary_sensor.k3' },
                    { id: 'w4', name: 'Bad', contact: 'binary_sensor.placed' },
                ],
            },
        ],
        settings: { roof: { windows: [{ id: 'r1', name: 'Dachfenster Bad', contact: 'binary_sensor.r1', window: 'cover.r1' }] } },
    };
    // without the 3D view's links: the sensors set by hand
    assert.deepEqual(Object.fromEntries(planNames(building)), {
        'binary_sensor.placed': 'Mein Kontakt',
        'binary_sensor.k1': 'Fenster Küche links',
        'binary_sensor.t1': 'Fenster Küche links',
        'binary_sensor.k2b': 'Terrassentür 2',
        'binary_sensor.r1': 'Dachfenster Bad',
    });
    // with them: the contact the room gave the terrace door counts too
    const links = new Map([
        ['w1', { contact: 'binary_sensor.k1', tilt: 'binary_sensor.t1' }],
        ['w2', { contact: 'binary_sensor.auto', contact2: 'binary_sensor.k2b', tiltAngle: 'sensor.angle' }],
    ]);
    const named = planNames(building, links);
    assert.equal(named.get('binary_sensor.auto'), 'Terrassentür');
    assert.equal(named.get('sensor.angle'), 'Terrassentür');
    assert.equal(named.get('binary_sensor.k3'), undefined);
    // asked when a name is wanted: another map of links, other names
    let now: Map<string, { contact?: string }> = new Map([['w2', { contact: 'binary_sensor.a' }]]);
    setPlanNames(building, () => now);
    assert.equal(planName('binary_sensor.a'), 'Terrassentür');
    now = new Map([['w2', { contact: 'binary_sensor.b' }]]);
    assert.equal(planName('binary_sensor.a'), undefined);
    assert.equal(planName('binary_sensor.b'), 'Terrassentür');
    setPlanNames(null);
    assert.equal(planName('binary_sensor.b'), undefined);
});

test('a name asked while the sensors of the openings are worked out does not ask them again', () => {
    const building = { floors: [{ openings: [{ id: 'w1', name: 'Fenster', contact: 'binary_sensor.k1' }] }] };
    let calls = 0;
    // as in the editor: working out the links sorts the devices by name, which asks for names again
    setPlanNames(building, () => {
        calls++;
        assert.equal(planName('binary_sensor.k1'), undefined);
        return new Map([['w1', { contact: 'binary_sensor.k1' }]]);
    });
    assert.equal(planName('binary_sensor.k1'), 'Fenster');
    assert.equal(calls, 1);
    setPlanNames(null);
});
