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
