import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelPrinter } from '../frontend/vendor-ext/bambu-controls';
import { printerFinish } from '../frontend/vendor-ext/bambu-printer';
import { deviceCard, type DeviceHost, type DeviceItem } from '../frontend/vendor-ext/device-cards';

test('print cancellation requires confirmation, current active state and write permission', async () => {
    const item: DeviceItem = { id: 'printer', type: 'pack:home3d.printers:bambu_x1c', device_links: { print_status: 'sensor.status', print_stop: 'button.stop' } };
    const states = { 'sensor.status': { state: 'RUNNING', attributes: {} }, 'button.stop': { state: 'off', attributes: { iobroker_write: true } } };
    const calls: unknown[] = [];
    const host: DeviceHost = { hass: () => ({ states }), building: () => null, language: () => 'de', callService: async (...args) => { calls.push(args); } };
    assert.equal(await cancelPrinter(host, item, () => false), false);
    assert.equal(calls.length, 0);
    assert.equal(await cancelPrinter(host, item, () => { states['sensor.status'].state = 'FINISH'; return true; }), false);
    assert.equal(calls.length, 0);
    states['sensor.status'].state = 'PAUSE';
    states['button.stop'].attributes.iobroker_write = false;
    assert.equal(await cancelPrinter(host, item, () => true), false);
    states['button.stop'].attributes.iobroker_write = true;
    assert.equal(await cancelPrinter(host, item, () => true), true);
    assert.deepEqual(calls, [['button', 'press', { entity_id: 'button.stop' }]]);
    host.dimmed = () => true;
    assert.equal(await cancelPrinter(host, item, () => true), false);
    assert.equal(calls.length, 1);
});

test('printer card shows real name, file basename and local finish time', () => {
    const item: DeviceItem = { id: 'p', type: 'pack:home3d.printers:bambu_x1c', name: 'Workshop printer', device_links: { print_name: 'sensor.name', print_job: 'sensor.job', print_file: 'sensor.file', print_finish: 'sensor.finish' } };
    const states = Object.fromEntries(Object.entries({ name: 'My printer', job: 'Model title', file: '/data/Metadata/plate_1.gcode', finish: '2026-12-16T13:34:10.171Z' }).map(([id, state]) => [`sensor.${id}`, { state, attributes: {} }]));
    const host: DeviceHost = { hass: () => ({ states }), building: () => null, language: () => 'de' };
    const card = deviceCard(host, 'eg', item)!;
    assert.equal(card.title, 'My printer');
    const rows = card.rows as { label: string; value: string }[];
    assert.ok(rows.some(r => r.value === 'Model title'));
    assert.ok(rows.some(r => r.value === 'plate_1.gcode'));
    assert.ok(rows.some(r => r.value === printerFinish(states['sensor.finish'].state, 'de')));
    assert.equal(printerFinish('unavailable', 'de'), null);
    assert.equal(printerFinish(0, 'de'), null);
    assert.equal(printerFinish(1797428050171, 'de'), printerFinish(1797428050.171, 'de'));
});
