import assert from 'node:assert/strict';
import test from 'node:test';
import {
    districtFlow,
    districtRuns,
    DISTRICT_DEPTH,
    DISTRICT_POINTS,
    DISTRICT_SIZE,
    districtStation,
    houseBranch,
    houseKey,
    houseKeyParts,
    houseRiser,
    houseTrunk,
    mediaShaft,
    riserKey,
    riserOf,
    SHAFT_MEDIA,
    shaftMedia,
    RISER_SLAB,
    HOUSE_Y,
    RADIATOR_BASE,
    heatShaft,
    nearestShaft,
    heatEnergy,
    heatPower,
    heatRate,
    heatSpread,
    heatTemp,
    DISTRICT_TEXT,
} from '../frontend/vendor-ext/district-heat';
import { readdirSync, readFileSync } from 'node:fs';

const st = (
    state: string,
    attributes: Record<string, unknown> = {},
): { state: string; attributes: Record<string, unknown> } => ({ state, attributes });

test('a transfer station reads its values whatever unit they come in', () => {
    // temperatures: a decimal comma, a unit in the state, Fahrenheit
    assert.equal(heatTemp(st('79,0', { unit_of_measurement: '°C' })), 79);
    assert.equal(heatTemp(st('67.6 °C')), 67.6);
    assert.equal(heatTemp(st('140', { unit_of_measurement: '°F' })), 60);
    assert.equal(heatTemp(st('unknown')), null);
    assert.equal(heatTemp(undefined), null);

    // the flow rate always in m³/h
    assert.equal(heatRate(st('0.108', { unit_of_measurement: 'm3ph' })), 0.108);
    assert.equal(heatRate(st('0,108', { unit_of_measurement: 'm³/h' })), 0.108);
    assert.equal(heatRate(st('1.8', { unit_of_measurement: 'l/min' })), 0.108);
    assert.equal(heatRate(st('500', { unit_of_measurement: 'l/h' })), 0.5);

    // the heat now always in kW
    assert.equal(heatPower(st('3.5', { unit_of_measurement: 'kW' })), 3.5);
    assert.equal(heatPower(st('3500', { unit_of_measurement: 'W' })), 3.5);
    assert.equal(heatPower(st('0.0035', { unit_of_measurement: 'MW' })), 3.5);

    // the meter reading always in kWh
    assert.equal(heatEnergy(st('3.309', { unit_of_measurement: 'MWh' })), 3309);
    assert.equal(heatEnergy(st('3309', { unit_of_measurement: 'kWh' })), 3309);
    assert.equal(Math.round(heatEnergy(st('36', { unit_of_measurement: 'GJ' }))!), 10000);

    // the spread needs both ends
    assert.equal(heatSpread(79, 67.6)!.toFixed(1), '11.4');
    assert.equal(heatSpread(79, null), null);
});

test('a transfer station is drawn as a cabinet with its panel and the two pipes', () => {
    const boxes: number[][] = [];
    const cyls: number[][] = [];
    const segs: number[][] = [];
    const b = {
        box: (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
            boxes.push([x0, x1, y0, y1, z0, z1]);
        },
        cyl: (cx: number, cz: number, r: number, y0: number, y1: number): void => {
            cyls.push([cx, cz, r, y0, y1]);
        },
        seg: (xa: number, ya: number, za: number, xb: number, yb: number, zb: number): void => {
            segs.push([xa, ya, za, xb, yb, zb]);
        },
    };
    const colors = { shell: 1, shellTop: 2, panel: 3, display: 4, flow: 5, back: 6, cover: 7, coverTop: 8 };
    const edges = { furn: null, faint: null, glow: null } as never;
    const [w, d, h] = DISTRICT_SIZE;
    districtStation(b, colors, edges, w, d, h);

    // plinth, cabinet, panel and its display
    assert.equal(boxes.length, 4);
    // the cabinet reaches the full height and width
    assert.deepEqual(boxes[1].slice(0, 2), [-w / 2, w / 2]);
    assert.equal(boxes[1][3], h);
    // its door is at the front (+z), so the panel sits in front of the shell
    assert.ok(boxes[2][4] >= d / 2);
    // two pipes, both reaching below the floor so they go into it
    assert.equal(cyls.length, 2);
    assert.ok(cyls.every(c => c[3] < 0));
    // the joint between the two covers, drawn front and back
    assert.equal(segs.length, 2);
});

test('the station names its datapoints in the order the card lists them', () => {
    assert.deepEqual(
        [...DISTRICT_POINTS],
        [
            'heat_flow',
            'heat_return',
            'heat_rate',
            'heat_power',
            'heat_energy',
            'house_flow',
            'house_return',
            'heat_store',
        ],
    );
});

test('the connection to the street leaves through the nearest wall, both pipes beside each other', () => {
    const box = { x0: 0, z0: 0, x1: 10, z1: 6 };
    // the station stands close to the west wall, so that is the way out
    const west = districtRuns(1, 3, box, 3);
    assert.equal(west.back.at(-1)![0], -3);
    // half a hand's width beside the middle: the two pipes lie next to each other
    assert.ok(Math.abs(west.back.at(-1)![2] - 3) < 0.07);
    // standing close to the south wall it leaves there instead
    const south = districtRuns(5, 5.5, box, 3);
    assert.equal(south.back.at(-1)![2], 9);
    assert.ok(Math.abs(south.back.at(-1)![0] - 5) < 0.07);
    // both pipes run in the ground, side by side, never through each other
    for (const run of [west.flow, west.back]) {
        assert.equal(run.length, 4);
        // three points in the ground, the fourth where it comes up at the station
        assert.equal(run.filter(q => q[1] === -DISTRICT_DEPTH).length, 3);
        assert.equal(run.filter(q => q[1] > 0).length, 1);
    }
    assert.notEqual(west.flow[0][2], west.back[0][2]);
    // the flow comes in: its points end at the station, the return's start there
    assert.equal(Math.round(west.flow.at(-1)![0]), 1);
    assert.equal(Math.round(west.back[0][0]), 1);

    // the light rests without a rate and runs faster the more water moves
    assert.equal(districtFlow(null), 0);
    assert.equal(districtFlow(0), 0);
    assert.ok(districtFlow(0.108) > 0);
    assert.ok(districtFlow(1) > districtFlow(0.108));
    assert.ok(districtFlow(99) <= 2500);
});

test('a shaft outside takes the end of the pipes and can be moved', () => {
    const box = { x0: 0, z0: 0, x1: 10, z1: 6 };
    const items = [
        { type: 'heat_transfer', x: 1, z: 3 },
        { type: 'heat_point', x: -2, z: 1 },
        { type: 'heat_point', x: -6, z: 5 },
    ];
    // the nearer of the two shafts wins
    assert.deepEqual(nearestShaft(items, 1, 3), [-2, 1]);
    assert.equal(nearestShaft([{ type: 'radiator', x: 0, z: 0 }], 1, 3), null);
    assert.equal(nearestShaft(undefined, 1, 3), null);

    // without a shaft the pipes stop a few metres past the wall, with one they end at it
    const free = districtRuns(1, 3, box, 3);
    assert.equal(free.back.at(-1)![0], -3);
    const toShaft = districtRuns(1, 3, box, 3, [-2, 1]);
    assert.ok(Math.abs(toShaft.back.at(-1)![0] - -2) < 0.07);
    assert.ok(Math.abs(toShaft.back.at(-1)![2] - 1) < 0.07);
    // both pipes still lie in the ground
    assert.equal(toShaft.back.filter(q => q[1] < 0).length, 3);

    // the cover is drawn as a round lid with its two bars
    const cyls: number[][] = [];
    const boxes: number[][] = [];
    const b = {
        box: (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
            boxes.push([x0, x1, y0, y1, z0, z1]);
        },
        cyl: (cx: number, cz: number, r: number, y0: number, y1: number): void => {
            cyls.push([cx, cz, r, y0, y1]);
        },
        seg: (): void => {},
    };
    const colors = { shell: 1, shellTop: 2, panel: 3, display: 4, flow: 5, back: 6, cover: 7, coverTop: 8 };
    heatShaft(b, colors, { furn: null, faint: null, glow: null } as never, 0.6, 0.6, 0.06);
    assert.equal(cyls.length, 2);
    assert.equal(boxes.length, 2);
    // it lies flat on the ground: nothing of it reaches higher than its own lid
    assert.ok(cyls.every(q => q[4] <= 0.061));
    assert.ok(boxes.every(q => q[3] <= 0.065));
});

test('the texts are there in all eleven languages', () => {
    // the languages of ioBroker; German and English are the ones every other falls back to
    const LANGUAGES = ['de', 'en', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh'];
    const keys = Object.keys(DISTRICT_TEXT.en).sort();
    assert.ok(keys.length > 10);
    for (const lang of LANGUAGES) {
        const table = DISTRICT_TEXT[lang];
        assert.ok(table, `card texts missing for ${lang}`);
        assert.deepEqual(Object.keys(table).sort(), keys, `card texts incomplete for ${lang}`);
        assert.ok(
            Object.values(table).every(v => typeof v === 'string' && v.trim() !== ''),
            `an empty card text in ${lang}`,
        );
    }
});

test('the names of the furniture are in the vendor language files', () => {
    // de and en are patched into i18n.ts, Ukrainian has no file of the 3D view (EXTRA_LANGUAGES);
    // every file of the folder, so that a new language cannot miss them
    const FILES = readdirSync('frontend/public/vendor/lang').filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
    assert.ok(FILES.length >= 19, `only ${FILES.length} language files`);
    const KEYS = ['furn_heat_transfer', 'furn_heat_point', 'furn_media_shaft', 'heat_route_flow', 'heat_route_return'];
    for (const code of FILES) {
        const table = JSON.parse(readFileSync(`frontend/public/vendor/lang/${code}.json`, 'utf8')) as Record<
            string,
            string
        >;
        for (const key of KEYS) {
            assert.ok(typeof table[key] === 'string' && table[key].trim() !== '', `${key} missing in ${code}.json`);
        }
    }
});

test('the branch to a radiator runs along the floor from the riser and comes up at its foot', () => {
    const eg = houseBranch([3.6, 5.6], { x: 0.5, z: 4.7, mount_y: 0.12 });
    assert.equal(eg.flow.length, 3);
    assert.equal(eg.flow[0][1], HOUSE_Y);
    assert.equal(eg.flow[1][1], HOUSE_Y);
    assert.ok(Math.abs(eg.flow[2][1] - 0.15) < 1e-9, 'comes up to the foot of the radiator');
    assert.ok(Math.abs(eg.flow[2][0] - 0.5) < 0.07 && Math.abs(eg.flow[2][2] - 4.7) < 0.07);
    // the return runs the other way round, beside the flow, never on it
    assert.equal(eg.back.length, 3);
    assert.ok(Math.abs(eg.back[0][1] - 0.15) < 1e-9, 'the return starts at the foot of the radiator');
    assert.ok(Math.hypot(eg.back[0][0] - eg.flow[2][0], eg.back[0][2] - eg.flow[2][2]) > 0.05);
    // a radiator without a mount height hangs on its brackets
    const og = houseBranch([3.6, 5.6], { x: 8.7, z: 5.9 });
    assert.ok(Math.abs(og.flow[2][1] - (RADIATOR_BASE + 0.03)) < 1e-9);
    // a way laid by hand replaces the middle, the ends stay
    const laid = houseBranch([3.6, 5.6], { x: 8.7, z: 5.9 }, [[3.6, 7], [8.7, 7]]);
    assert.equal(laid.flow.length, 5);
    assert.ok(laid.flow.slice(0, 4).every(q => q[1] === HOUSE_Y));
    assert.ok(Math.abs(laid.flow[1][2] - 7) < 0.07 && Math.abs(laid.flow[2][2] - 7) < 0.07);
    // the key names the station first and the radiator after it, and is read back the same way
    assert.equal(houseKey('s', 'r1'), 'heat:s:rad:r1');
    assert.deepEqual(houseKeyParts('heat:s:rad:r1'), { station: 's', radiator: 'r1' });
    assert.equal(houseKeyParts('heat:s:flow'), null);
    assert.equal(houseKeyParts('grid'), null);
});

test('the riser shows one piece per floor: up to the ceiling where the station stands, out of the slab above', () => {
    // the station's floor, radiators above: from the station's foot up to the ceiling
    const eg = houseRiser([3.6, 5.6], true, true, 2.7);
    assert.equal(eg.flow.length, 2);
    assert.ok(eg.flow[0][1] > 0 && eg.flow[0][1] < 0.1);
    assert.equal(eg.flow[1][1], 2.7);
    // the return beside it, running down
    assert.equal(eg.back[0][1], 2.7);
    assert.ok(Math.abs(eg.back[0][0] - eg.flow[0][0]) > 0.05);
    // the floor above: out of the slab to where the branches run
    const og = houseRiser([3.6, 5.6], false, true, 2.5);
    assert.equal(og.flow[0][1], -RISER_SLAB);
    assert.equal(og.flow[1][1], HOUSE_Y);
    // radiators in a cellar: down into the slab, and there down from the ceiling
    assert.equal(houseRiser([3.6, 5.6], true, false, 2.7).flow[1][1], -RISER_SLAB);
    assert.equal(houseRiser([3.6, 5.6], false, false, 2.3).flow[0][1], 2.3);
    // a floor the riser runs through: the piece past the branches, from their height to the ceiling (down to the slab)
    assert.deepEqual(houseRiser([3.6, 5.6], false, true, 2.5, true).flow.map(q => q[1]), [HOUSE_Y, 2.5]);
    assert.deepEqual(houseRiser([3.6, 5.6], false, false, 2.3, true).flow.map(q => q[1]), [HOUSE_Y, -RISER_SLAB]);
});

test('a riser shaft takes the riser: the trunk runs from the station to it, upstairs the pipes come up at its own', () => {
    // the first shaft of a floor counts, anything else does not
    assert.deepEqual(riserOf([{ type: 'radiator', x: 1, z: 1 }, { type: 'media_shaft', x: 1.9, z: 0.5 }]), [1.9, 0.5]);
    assert.equal(riserOf([{ type: 'heat_point', x: 1, z: 1 }]), null);
    // a shaft that does not carry the heating is no riser for it
    assert.equal(riserOf([{ type: 'media_shaft', x: 1, z: 1, shaft_media: ['power'] }]), null);
    assert.deepEqual(riserOf([{ type: 'media_shaft', x: 1, z: 1, shaft_media: ['power', 'heat'] }]), [1, 1]);
    // the media: the heating alone when nothing is set, else what is set, unknown words dropped
    assert.deepEqual(shaftMedia({}), ['heat']);
    assert.deepEqual(shaftMedia({ shaft_media: ['data', 'power', 'gas'] }), ['power', 'data']);
    assert.deepEqual(SHAFT_MEDIA, ['heat', 'power', 'water', 'data']);
    assert.equal(riserOf(undefined), null);
    assert.equal(riserKey('s'), 'heat:s:riser');
    // the trunk: from the station's foot down to the floor and over to the shaft, side by side, a laid way in the middle
    const t = houseTrunk([3.6, 5.6], [1.9, 0.5]);
    assert.equal(t.flow.length, 3);
    assert.ok(t.flow[0][1] > 0 && t.flow[1][1] === HOUSE_Y && t.flow[2][1] === HOUSE_Y);
    assert.ok(Math.abs(t.flow[2][0] - 1.9) < 0.07 && Math.abs(t.flow[2][2] - 0.5) < 0.07);
    assert.ok(Math.hypot(t.back[0][0] - t.flow[2][0], t.back[0][2] - t.flow[2][2]) > 0.05);
    assert.equal(houseTrunk([3.6, 5.6], [1.9, 0.5], [[3.6, 0.5]]).flow.length, 4);
    // the shaft is drawn as a clear duct - a plinth, four slim posts and a rim, so that it can be tapped in 3D; the
    // heating's pipes are the scene's riser, so the piece itself draws none of them
    const cyls: number[][] = [];
    const boxes: number[][] = [];
    const segs: number[][] = [];
    const b = {
        box: (...a: number[]): void => {
            boxes.push(a);
        },
        cyl: (...a: number[]): void => {
            cyls.push(a);
        },
        seg: (...a: number[]): void => {
            segs.push(a);
        },
    };
    const colors = { shell: 1, shellTop: 2, panel: 3, display: 4, flow: 5, back: 6, cover: 7, coverTop: 8 };
    mediaShaft(b as never, colors, { furn: null, faint: null, glow: null } as never, 0.3, 0.3, 2.5);
    assert.equal(boxes.length, 9, 'a plinth, four posts, four rim pieces');
    assert.ok(boxes[0][3] <= 0.15, 'only a low plinth on the floor, the duct itself stays clear');
    assert.ok(boxes.slice(1, 5).every(q => q[3] === 2.5 && q[1] - q[0] <= 0.021), 'slim posts up to the ceiling');
    assert.equal(segs.length, 0, 'no lines: lines cannot be tapped');
    assert.equal(cyls.length, 0, 'the heating is the scene\'s riser, not drawn twice');
    // every other medium set adds its own run, side by side, up to the top of the shaft
    mediaShaft(b as never, colors, { furn: null, faint: null, glow: null } as never, 0.3, 0.3, 2.5, ['heat', 'power', 'water', 'data']);
    assert.equal(cyls.length, 3);
    assert.ok(cyls.every(q => q[4] === 2.5));
    assert.equal(new Set(cyls.map(q => q[0])).size, 3, 'in a row, none on another');
    cyls.length = 0;
    mediaShaft(b as never, colors, { furn: null, faint: null, glow: null } as never, 0.3, 0.3, 2.5, ['power']);
    assert.equal(cyls.length, 1);
});
