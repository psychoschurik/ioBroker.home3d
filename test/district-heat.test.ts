import assert from 'node:assert/strict';
import test from 'node:test';
import {
    districtFlow,
    districtRuns,
    DISTRICT_DEPTH,
    DISTRICT_POINTS,
    DISTRICT_SIZE,
    districtStation,
    heatEnergy,
    heatPower,
    heatRate,
    heatSpread,
    heatTemp,
} from '../frontend/vendor-ext/district-heat';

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
    const colors = { shell: 1, shellTop: 2, panel: 3, display: 4, flow: 5, back: 6 };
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
