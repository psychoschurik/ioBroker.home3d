import assert from 'node:assert/strict';
import test from 'node:test';
import type { Mesh, MeshBasicMaterial } from 'three';
import {
    buildAirPurifier,
    pm25,
    purifierRate,
    RING_OFF,
    RING_ON,
    ringColor,
} from '../frontend/vendor-ext/air-purifier';
import { MeterFlow } from '../frontend/vendor-ext/home-data';
import { homeScene, homeWatched, type BuildingLike, type HomeInput } from '../frontend/vendor-ext/home-view';

const st = (state: string, attributes: Record<string, unknown> = {}): { state: string; attributes: Record<string, unknown> } => ({
    state,
    attributes,
});

test('a purifier: its fan, its PM2.5 and the colour of its ring', () => {
    assert.equal(purifierRate(st('off')), 0);
    assert.equal(purifierRate(st('true')), 1);
    assert.equal(purifierRate(st('on', { percentage: 50 })), 0.5);
    assert.equal(purifierRate(st('2')), 0.5);
    assert.equal(pm25(null), null);
    assert.equal(pm25(st('unavailable')), null);
    assert.equal(pm25(st('7,5')), 7.5);
    assert.equal(pm25(st('-1')), null);
    // off: dark, whatever the air; on without a sensor: blue
    assert.equal(ringColor(false, 80), RING_OFF);
    assert.equal(ringColor(true, null), RING_ON);
    // the steps of the US AQI: very good, good, moderate, poor
    assert.equal(ringColor(true, 12), RING_ON);
    const good = ringColor(true, 20);
    const moderate = ringColor(true, 40);
    const poor = ringColor(true, 120);
    assert.equal(new Set([RING_ON, good, moderate, poor]).size, 4);
    assert.equal(ringColor(true, 35.4), good);
    assert.equal(ringColor(true, 55.4), moderate);
});

test('a purifier model: a body with its slots and a ring on top', () => {
    const g = buildAirPurifier(0.22, 0.22, 0.36);
    assert.ok(g.children.length > 20);
    const ring = g.userData.ring as Mesh;
    assert.ok(ring && g.children.includes(ring));
    assert.ok(ring.position.y > 0.36);
    assert.equal((ring.material as MeshBasicMaterial).color.getHex(), RING_OFF);
});

const square = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

test('home: a purifier stands on its floor, its ring by its air, its air by its fan', () => {
    const b: BuildingLike = {
        settings: {},
        floors: [
            {
                id: 'eg',
                elevation: 0,
                height: 2.6,
                rooms: [{ id: 'hall', name: 'Flur', area_id: null, points: square(0, 0, 5, 4) }],
                openings: [],
                furniture: [
                    {
                        id: 'air',
                        type: 'air_purifier_round',
                        x: 1,
                        z: 1,
                        w: 0.22,
                        d: 0.22,
                        h: 0.36,
                        rotation: 0,
                        entity: 'fan.levoit',
                        purifier_pm: 'sensor.pm25',
                    },
                    { id: 'off', type: 'air_purifier_round', x: 3, z: 1, w: 0.22, d: 0.22, h: 0.36, rotation: 0, entity: 'switch.other' },
                ],
            },
        ],
    };
    const states = {
        'fan.levoit': st('on', { percentage: 33 }),
        'sensor.pm25': st('40'),
        'switch.other': st('off'),
    };
    const input: HomeInput = {
        hass: { states },
        building: b,
        now: Date.parse('2026-12-21T12:00:00Z'),
        t: k => k,
        areaEntities: () => [],
        climate: () => ({ t: null, rh: null }),
        openings: new Map(),
        contacts: new Map(),
        markers: [],
        wind: null,
        tOut: null,
        leaks: [],
        priceHistory: [],
        health: false,
        meter: new MeterFlow(),
        fmt: (n, d) => n.toFixed(d),
        time: ms => new Date(ms).toISOString().slice(11, 16),
    };
    const by = Object.fromEntries((homeScene(input).scene.purifiers ?? []).map(v => [v.id, v]));
    assert.equal(by.air.y, 0);
    assert.equal(by.air.rate, 0.33);
    assert.equal(by.air.ring, ringColor(true, 40));
    assert.equal(by.off.rate, 0);
    assert.equal(by.off.ring, RING_OFF);
    const watched = homeWatched({ states }, b, () => [], false);
    assert.ok(watched.includes('fan.levoit') && watched.includes('sensor.pm25') && watched.includes('switch.other'));
});
