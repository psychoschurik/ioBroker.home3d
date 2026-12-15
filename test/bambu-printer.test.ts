import assert from 'node:assert/strict';
import test from 'node:test';
import { BAMBU_PACK, PRINTER_POINTS, printerPhase } from '../frontend/vendor-ext/bambu-printer';
import { autoRole, deviceCard, deviceFields, type DeviceHost, type DeviceItem } from '../frontend/vendor-ext/device-cards';
import { devicesOf } from '../frontend/device-add';
import type { StateObject } from '../frontend/model';
const root = 'bambulab.0.testPrinter';
const item: DeviceItem = { id: 'printer', type: 'pack:home3d.printers:bambu_x1c', entity: 'sensor.status' };
function fixture() {
    const states: ReturnType<DeviceHost['hass']>['states'] = {
        'sensor.status': { state: 'RUNNING', attributes: { iobroker_id: root + '.gcode_state' } },
        'sensor.progress': { state: '42', attributes: { iobroker_id: root + '.mc_percent' } },
        'sensor.bed': { state: '60', attributes: { iobroker_id: root + '.bed_temper' } },
        'button.pause': { state: 'off', attributes: { iobroker_id: root + '.control.pause', iobroker_write: true } },
        'button.resume': { state: 'off', attributes: { iobroker_id: root + '.control.resume', iobroker_write: true } },
        'sensor.other': { state: '99', attributes: { iobroker_id: 'bambulab.0.another.mc_remaining_time' } },
    };
    const calls: unknown[] = [];
    const host: DeviceHost = { hass: () => ({ states }), building: () => ({ floors: [{ id: 'eg', furniture: [item] }] }), language: () => 'de', callService: async (...args) => { calls.push(args); } };
    return { host, states, calls };
}
test('X1C has its real dimensions, printable detail, and entity fields', () => {
    assert.deepEqual(BAMBU_PACK.items[0].size, [0.389, 0.389, 0.457]);
    assert.ok(BAMBU_PACK.items[0].parts.length > 20);
    const { host } = fixture();
    assert.ok(deviceFields(host, item).length >= Object.keys(PRINTER_POINTS).length);
});
test('printer telemetry stays with its selected printer, and buttons follow print status', async () => {
    const { host, states, calls } = fixture();
    assert.equal(autoRole(host.hass(), item, 'print_progress'), 'sensor.progress');
    assert.equal(autoRole(host.hass(), item, 'print_remaining'), null);
    const card = deviceCard(host, 'eg', item)!;
    assert.deepEqual(card.main, { text: '42 %', sub: 'Fortschritt' });
    const buttons = card.buttons as { title: string; onTap: () => void }[];
    assert.equal(buttons[0].title, 'Druck pausieren');
    assert.equal(calls.length, 0);
    buttons[0].onTap();
    assert.deepEqual(calls, [['button', 'press', { entity_id: 'button.pause' }]]);
    states['sensor.status']!.state = 'PAUSE';
    assert.equal((deviceCard(host, 'eg', item)!.buttons as { title: string }[])[0].title, 'Druck fortsetzen');
    states['button.resume']!.attributes.iobroker_write = false;
    assert.deepEqual(deviceCard(host, 'eg', item)!.buttons, []);
    assert.equal(printerPhase('FINISH'), 'finished');
    assert.equal(printerPhase('unavailable'), 'unknown');
});
test('selecting gcode_state adds only bounded printer data, including when status was already connected', async () => {
    const objects: Record<string, StateObject> = {};
    for (const suffix of [...Object.values(PRINTER_POINTS), 'control.homing', 'ipcam.rtsp_url']) {
        const id = root + '.' + suffix;
        const button = suffix.startsWith('control.');
        objects[id] = { _id: id, type: 'state', common: { name: suffix, type: button ? 'boolean' : suffix === 'gcode_state' || suffix === 'subtask_name' ? 'string' : 'number', role: button ? 'button' : 'value', read: true, write: button } };
    }
    const io = { getObjects: async (ids: string[]) => Object.fromEntries(ids.filter(id => objects[id]).map(id => [id, objects[id]])), statesUnder: async () => objects, rooms: async () => ({}) };
    for (const known of [new Map<string, string>(), new Map([[root + '.gcode_state', 'sensor.status']])]) {
        const result = await devicesOf(io, [root + '.gcode_state'], known);
        assert.ok(result.byId.get(root + '.gcode_state'));
        assert.ok(result.added.some(m => m.state.endsWith('.mc_percent')));
        assert.ok(!result.added.some(m => /homing/.test(m.state)));
        assert.ok(result.added.some(m => m.state.endsWith('.ipcam.rtsp_url')));
        assert.ok(result.added.some(m => m.state.endsWith('.tray.0.tray_color')));
        assert.equal(new Set(result.added.map(m => m.entity_id)).size, result.added.length);
    }
});
