import assert from 'node:assert/strict';
import test from 'node:test';
import { pcBusy, pcImage, pcScreens, pcSend, pcTick, pcExtraFields } from '../frontend/vendor-ext/pc-controls';
import { deviceCard, autoRole, type DeviceHost, type DeviceItem } from '../frontend/vendor-ext/device-cards';
let serial = 10;
function fixture() {
    const root = `winctrl.${serial++}`;
    const id = (name: string) => `sensor.${root.replaceAll('.', '_')}_${name}`;
    const states: ReturnType<DeviceHost['hass']>['states'] = {};
    for (const [name, value] of Object.entries({
        'info.connection': 'on',
        command: '',
        status: '2',
        response: '',
        lastCommand: '',
    })) {
        states[id(name)] = {
            state: value,
            last_changed: 'before',
            attributes: { iobroker_id: `${root}.${name}`, iobroker_write: name === 'command' },
        };
    }
    const item: DeviceItem = {
        id: root,
        type: 'pack:home3d.computers:pc_monitor',
        entity: id('info.connection'),
        pc_shutdown_trigger: 'off',
        pc_restart_trigger: 'reboot',
        pc_buttons: [
            { label: 'Musik', trigger: 'music' },
            { label: 'Browser', trigger: '/browser' },
            { label: 'Arbeit', trigger: 'work' },
        ],
        pc_capture: true,
        pc_capture_trigger: '/capture',
    };
    const calls: unknown[] = [];
    const building = { floors: [{ id: 'floor', furniture: [item] }] };
    const host: DeviceHost = {
        hass: () => ({ states }),
        building: () => building,
        language: () => 'de',
        callService: async (...args) => {
            calls.push(args);
        },
        updateBuilding: fn => fn(building),
    };
    const change = (name: string, value: string) => {
        states[id(name)] = { ...states[id(name)]!, state: value, last_changed: `${value}-${calls.length}` };
    };
    return { host, item, states, id, calls, change };
}
test('three custom labels/commands persist independently and never execute from the editor', () => {
    const f = fixture();
    const fields = pcExtraFields(f.host, f.item, fn => fn(f.item)) as { label: string; set?: (v: string[]) => void }[];
    fields.find(x => x.label === 'Eigener Knopf 2 · Beschriftung')!.set!(['Neuer Name']);
    fields.find(x => x.label === 'Eigener Knopf 2 · WinCtrl-Trigger')!.set!([' /changed ']);
    assert.deepEqual(f.item.pc_buttons?.[1], { label: 'Neuer Name', trigger: '/changed' });
    assert.equal(f.item.pc_buttons?.[0].trigger, 'music');
    assert.equal(f.calls.length, 0);
    const buttons = deviceCard(f.host, 'floor', f.item)!.buttons as { title: string; onTap: () => void }[];
    assert.equal(buttons.length, 2);
    const custom = (deviceCard(f.host, 'floor', f.item)!.chips as {items:typeof buttons}[])[0].items;
    assert.equal(custom.length, 3);
    custom.find(b => b.title === 'Neuer Name')!.onTap();
    assert.deepEqual(f.calls, [['sensor', 'set_value', { entity_id: f.id('command'), value: '/changed' }]]);
});
test('restart needs confirmation and remains separate from shutdown', () => {
    const f = fixture();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    try {
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: () => false } });
        const button = (deviceCard(f.host, 'floor', f.item)!.buttons as { title: string; onTap: () => void }[]).find(
            b => b.title === 'PC neu starten',
        )!;
        button.onTap();
        assert.equal(f.calls.length, 0);
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: () => true } });
        button.onTap();
        assert.deepEqual(f.calls, [['sensor', 'set_value', { entity_id: f.id('command'), value: 'reboot' }]]);
    } finally {
        if (previous) Object.defineProperty(globalThis, 'window', previous);
        else Reflect.deleteProperty(globalThis, 'window');
    }
});
test('capture happens at most once per minute and waits for WinCtrl to finish', async () => {
    const f = fixture();
    await pcTick(f.host, 1_000_000);
    await pcTick(f.host, 1_010_000);
    assert.equal(f.calls.length, 1);
    f.change('status', '1');
    await pcTick(f.host, 1_060_000);
    assert.equal(f.calls.length, 1);
    f.change('status', '2');
    await pcTick(f.host, 1_061_000);
    assert.equal(f.calls.length, 2);
    assert.equal((f.calls[0] as any[])[2].value, '/capture');
});
test('offline, read-only, replay, missing status and disabled capture never send', async () => {
    for (const mode of ['offline', 'readonly', 'replay', 'status', 'disabled', 'trigger', 'write']) {
        const f = fixture();
        if (mode === 'offline') f.change('info.connection', 'off');
        if (mode === 'readonly') f.host.canEdit = () => false;
        if (mode === 'replay') f.host.dimmed = () => true;
        if (mode === 'status') delete f.states[f.id('status')];
        if (mode === 'disabled') f.item.pc_capture = false;
        if (mode === 'trigger') f.item.pc_capture_trigger = '';
        if (mode === 'write') f.states[f.id('command')]!.attributes.iobroker_write = false;
        await pcTick(f.host);
        assert.equal(f.calls.length, 0, mode);
    }
});
test('manual commands prevent overlapping screenshots and do not get retried', async () => {
    const f = fixture();
    assert.equal(await pcSend(f.host, f.item, 'music', 1000), true);
    assert.equal(await pcSend(f.host, f.item, 'music', 1001), false);
    await pcTick(f.host, 2000);
    assert.equal(f.calls.length, 1);
    f.change('status', '0');
    assert.equal(pcBusy(f.host, f.item, 2001), false);
    assert.equal(f.calls.length, 1);
});
test('only a successful matching screenshot response becomes a screen texture; unrelated results retain last image', () => {
    const f = fixture();
    const png =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
    f.change('response', png);
    f.change('lastCommand', 'music');
    assert.equal(pcScreens(f.host).length, 0);
    f.change('lastCommand', 'capture');
    assert.equal(pcScreens(f.host)[0].picture, png);
    f.change('lastCommand', 'music');
    f.change('response', 'OK');
    assert.equal(pcScreens(f.host)[0].picture, png);
    assert.equal(pcImage('OK'), null);
    assert.equal(pcImage('https://example.com/a.jpg'), null);
    assert.equal(pcImage('data:image/svg+xml,<svg/>'), null);
    f.item.pc_capture_trigger = '/different';
    assert.equal(pcScreens(f.host).length, 0);
    assert.equal(autoRole(f.host.hass(), f.item, 'pc_status'), f.id('status'));
});
test('explicit screenshot source works without automatically issuing any command', () => {
    const f = fixture();
    f.item.pc_capture = false;
    f.item.device_links = { pc_picture: 'sensor.picture' };
    f.states['sensor.picture'] = { state: 'https://example.com/screen.jpg', attributes: {} };
    assert.equal(pcScreens(f.host)[0].picture, 'https://example.com/screen.jpg');
    assert.equal(f.calls.length, 0);
});
