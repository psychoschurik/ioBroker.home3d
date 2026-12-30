import assert from 'node:assert/strict';
import test from 'node:test';
import { countModules, moduleLight, SKY } from '../frontend/vendor-ext/solar-share';
import { sunDirection } from '../frontend/vendor-ext/sun-hours';

type V3 = [number, number, number];
const S = Math.sin((39 * Math.PI) / 180);
const C = Math.cos((39 * Math.PI) / 180);
// plan: north is -z, east is +x
const south: V3 = [0, C, S];
const east: V3 = [S, C, 0];
const west: V3 = [-S, C, 0];

test('at noon in winter the south roof gets most of the light', () => {
    const noon = sunDirection(180, 15, 0);
    assert.ok(moduleLight(south, noon) > 2.5 * moduleLight(east, noon));
    assert.ok(Math.abs(moduleLight(east, noon) - moduleLight(west, noon)) < 1e-9);
});

test('in the morning the east roof leads, the west roof keeps the light of the sky', () => {
    const morning = sunDirection(90, 20, 0);
    assert.ok(moduleLight(east, morning) > moduleLight(south, morning));
    const behind = moduleLight(west, morning);
    assert.ok(behind > 0 && behind <= SKY);
});

test("the plan's north turns the sun with it", () => {
    // north points down in the plan: the south side looks to -z
    const noon = sunDirection(180, 15, 180);
    assert.ok(moduleLight([0, C, -S], noon) > moduleLight(south, noon));
});

test('without the sun every field counts alike', () => {
    assert.equal(moduleLight(south, null), moduleLight(east, null));
    assert.equal(moduleLight(south, sunDirection(300, -5, 0)), 1);
});

test('modules are counted row by row, without those left out', () => {
    assert.equal(countModules([5, 5, 7], null), 17);
    assert.equal(countModules([4, 4], ['0:1', '1:3']), 6);
    // left out beyond the end of a row: nothing to take away
    assert.equal(countModules([2, 4], ['0:3']), 6);
    assert.equal(countModules([1], ['0:0']), 1);
});
