import assert from 'node:assert/strict';
import test from 'node:test';
import { discover, entities, execute } from '../frontend/entities';
import type { StateObject, StateValue } from '../frontend/types';
import {
    linked,
    PANEL_FRAME,
    PANEL_GLASS,
    PANEL_KEY_OUT,
    PANEL_KEYS,
    PANEL_RECESS,
    PANEL_SCREEN,
    panelColors,
    panelDisplay,
    panelHalo,
    panelLight,
    pressCall,
    type PanelDisplay,
} from '../frontend/vendor-ext/wall-panel';

const show = (online?: string, standby?: string): PanelDisplay =>
    panelDisplay(
        {
            'binary_sensor.online': online === undefined ? undefined : { state: online },
            'binary_sensor.saver': standby === undefined ? undefined : { state: standby },
        },
        'binary_sensor.online',
        'binary_sensor.saver',
    );

test('the display is bright in use, dim with the screensaver and dark while offline', () => {
    assert.equal(show('on', 'off'), 'bright');
    assert.equal(show('on', 'on'), 'dim');
    assert.equal(show('true', 'true'), 'dim');
    assert.equal(show('off', 'off'), 'dark');
    // offline wins: the screensaver's last value stays in its datapoint
    assert.equal(show('off', 'on'), 'dark');
});

test('a linked "reachable" without a value is offline, a screensaver without one is not on', () => {
    assert.equal(show(undefined, 'on'), 'dark');
    assert.equal(show('unavailable', 'off'), 'dark');
    assert.equal(show('on', undefined), 'bright');
    assert.equal(show('on', 'unavailable'), 'bright');
});

test('a linked "unreachable" counts the other way round, by its role', () => {
    const by = (state: string, role?: string): PanelDisplay =>
        panelDisplay({ 'binary_sensor.u': { state, attributes: { iobroker_role: role } } }, 'binary_sensor.u', null);
    for (const role of ['indicator.maintenance.unreach', 'indicator.unreach']) {
        assert.equal(by('off', role), 'bright');
        assert.equal(by('on', role), 'dark');
        assert.equal(by('unavailable', role), 'dark');
    }
    for (const role of ['indicator.reachable', 'indicator.connected', '', undefined]) {
        assert.equal(by('on', role), 'bright');
        assert.equal(by('off', role), 'dark');
    }
});

test('links that are not set do not count', () => {
    assert.equal(panelDisplay({}, null, undefined), 'bright');
    assert.equal(panelDisplay({}, 'none', 'none'), 'bright');
    assert.equal(panelDisplay({ 'switch.s': { state: 'on' } }, null, 'switch.s'), 'dim');
    assert.equal(linked('none'), null);
    assert.equal(linked(''), null);
    assert.equal(linked('button.a'), 'button.a');
});

test('a key presses a button once and toggles anything else', () => {
    // a button of ioBroker comes as a switch: its role tells it
    assert.deepEqual(pressCall('switch.left', 'button'), ['switch', 'turn_on']);
    assert.deepEqual(pressCall('switch.left', 'button.play'), ['switch', 'turn_on']);
    assert.deepEqual(pressCall('switch.relay', 'switch'), ['switch', 'toggle']);
    assert.deepEqual(pressCall('light.lamp', 'switch.light'), ['light', 'toggle']);
    assert.deepEqual(pressCall('switch.other', undefined), ['switch', 'toggle']);
});

test('a button that still holds true from its last press is pressed again', async () => {
    const id = 'mqtt.0.panel.cmd.buttons.left';
    const objects: Record<string, StateObject> = {
        [id]: { _id: id, type: 'state', common: { type: 'boolean', role: 'button', read: true, write: true } },
    } as never;
    const mappings = discover(objects);
    const states: Record<string, StateValue> = { [id]: { val: true, ack: true } as never };
    const entity = Object.values(entities(mappings, states, objects))[0];
    const written: unknown[] = [];
    const [domain, service] = pressCall(entity.entity_id, entity.attributes.iobroker_role);
    await execute(mappings, domain, service, { entity_id: entity.entity_id }, {
        getObjects: () => Promise.resolve(objects),
        getState: () => Promise.resolve(states[id]),
        setState: (_: string, v: unknown) => {
            written.push(v);
            return Promise.resolve();
        },
    } as never);
    assert.deepEqual(written, [true]);
});

test('a rim of 0.8 mm runs around the glass and the keys, the picture has a black border', () => {
    const [l, r] = PANEL_KEYS;
    const mm = (v: number): number => Math.round(v * 86 * 100) / 100;
    for (const f of PANEL_FRAME) {
        assert.equal(mm(Math.min(f.x1 - f.x0, f.y1 - f.y0)), 0.8);
    }
    // up to the rim on all sides: the glass, and the keys but for the gap they move in
    assert.deepEqual([mm(PANEL_GLASS.x0 + 0.5), mm(0.5 - PANEL_GLASS.x1), mm(1 - PANEL_GLASS.y1)], [0.8, 0.8, 0.8]);
    assert.deepEqual([mm(l.x0 + 0.5), mm(0.5 - r.x1), mm(l.y0), mm(r.x0 - l.x1)], [1, 1, 1, 1.2]);
    assert.equal(mm(PANEL_GLASS.y0 - l.y1), 1);
    for (const gap of [
        PANEL_SCREEN.x0 - PANEL_GLASS.x0,
        PANEL_GLASS.x1 - PANEL_SCREEN.x1,
        PANEL_SCREEN.y0 - PANEL_GLASS.y0,
        PANEL_GLASS.y1 - PANEL_SCREEN.y1,
    ]) {
        assert.ok(mm(gap) > 5 && mm(gap) < 6);
    }
    // the display lies back, the keys stand out by half a millimetre
    assert.ok(PANEL_RECESS > 0);
    assert.equal(PANEL_KEY_OUT, 0.0005);
    const light = (c: number): number => (c >> 16) + ((c >> 8) & 255) + (c & 255);
    assert.ok(light(panelColors(null).body) > 600);
    assert.ok(light(panelColors('black').body) < 40);
    // black is marked for the shader: no green, as much red as blue
    for (const c of [...Object.values(panelColors('black')), panelColors(null).glass] as number[]) {
        assert.equal((c >> 8) & 255, 0);
        assert.equal(c >> 16, c & 255);
        assert.ok(c & 255);
    }
    for (const v of [null, 'black']) {
        assert.ok(light(panelColors(v).glass) < 30);
        assert.ok(light(panelColors(v).joint) < light(panelColors(v).body));
    }
});

test('the glass, the keys and the rim lie on the panel and do not overlap', () => {
    const parts = [PANEL_GLASS, ...PANEL_KEYS, ...PANEL_FRAME];
    for (const r of parts) {
        assert.ok(r.x0 >= -0.5 && r.x1 <= 0.5 && r.y0 >= 0 && r.y1 <= 1 && r.x0 < r.x1 && r.y0 < r.y1);
    }
    for (const [i, a] of parts.entries()) {
        for (const b of parts.slice(i + 1)) {
            assert.ok(a.x1 <= b.x0 + 1e-9 || b.x1 <= a.x0 + 1e-9 || a.y1 <= b.y0 + 1e-9 || b.y1 <= a.y0 + 1e-9);
        }
    }
});

test('the light stays on the display and falls from bright over dim to nothing', () => {
    const sum = (d: PanelDisplay): number =>
        panelLight(d).reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0) * (r.color[0] + r.color[1] + r.color[2]), 0);
    for (const d of ['bright', 'dim'] as const) {
        for (const r of panelLight(d)) {
            assert.ok(r.x0 >= 0 && r.x1 <= 1 && r.y0 >= 0 && r.y1 <= 1 && r.x0 < r.x1 && r.y0 < r.y1);
        }
    }
    assert.ok(sum('bright') > 4 * sum('dim'));
    assert.ok(sum('dim') > 0);
    assert.deepEqual(panelLight('dark'), []);
    assert.ok(panelHalo('bright') > panelHalo('dim') && panelHalo('dim') > 0);
    assert.equal(panelHalo('dark'), 0);
});
