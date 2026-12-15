import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Box3 } from 'three';
import { filamentColor } from '../frontend/vendor-ext/bambu-printer';
import { bambuColors, bambuStream, streamUrl } from '../frontend/vendor-ext/bambu-controls';
import { AmsLayer, buildAms, type AmsSpec } from '../frontend/vendor-ext/bambu-ams';
import { deviceWatched, type DeviceHost, type DeviceItem } from '../frontend/vendor-ext/device-cards';

test('Bambu RGBA colours retain black and white, reject malformed values', () => {
    assert.equal(filamentColor('F95D73FF'), '#f95d73');
    assert.equal(filamentColor('000000FF'), '#000000');
    assert.equal(filamentColor('#FFFFFF'), '#ffffff');
    for (const value of ['unknown', '#fff', 'red', '', 'FF0011ZZ', 123]) assert.equal(filamentColor(value), null);
});

test('AMS colours resolve selected printer only, manual override and none respect selection', () => {
    const f: DeviceItem = { id: 'x', type: 'pack:home3d.printers:bambu_x1c', entity: 'sensor.printer' };
    const states = {
        'sensor.printer': { state: 'IDLE', attributes: { iobroker_id: 'bambulab.0.one.gcode_state' } },
        'sensor.color': { state: 'F95D73FF', attributes: { iobroker_id: 'bambulab.0.one.ams.ams.0.tray.0.tray_color' } },
        'sensor.other': { state: 'FFFFFFFF', attributes: { iobroker_id: 'bambulab.0.other.ams.ams.0.tray.1.tray_color' } },
        'sensor.stream': { state: 'rtsps://printer.local/live', attributes: { iobroker_id: 'bambulab.0.one.ipcam.rtsp_url' } },
    };
    const host: DeviceHost = { hass: () => ({ states }), building: () => ({ floors: [{ id: 'eg', furniture: [f] }] }), language: () => 'de' };
    assert.deepEqual(bambuColors(host, f), ['#f95d73', null, null, null]);
    assert.ok(deviceWatched(host).includes('sensor.color'));
    assert.ok(deviceWatched(host).includes('sensor.stream'));
    assert.ok(!deviceWatched(host).includes('sensor.other'));
    f.print_colors = ['#000000'];
    assert.equal(bambuColors(host, f)[0], '#000000');
    f.print_colors = [];
    f.device_links = { print_color_1: 'none' };
    assert.equal(bambuColors(host, f)[0], null);
    assert.equal(bambuStream(host, f), 'rtsps://printer.local/live');
    f.print_stream_url = 'https://camera.local/player';
    assert.equal(bambuStream(host, f), 'https://camera.local/player');
    f.print_stream_url = 'javascript:alert(1)';
    assert.equal(bambuStream(host, f), null);
});

test('stream selection rejects executable URLs and supports HTTP and RTSP', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,test', 'file:///secret', 'not a url', '//camera/live']) assert.equal(streamUrl(url), null);
    assert.equal(streamUrl('http://camera.local/stream'), 'http://camera.local/stream');
    assert.equal(streamUrl('rtsp://printer.local/live'), 'rtsp://printer.local/live');
});

test('AMS model has four coloured reels and follows floor, scaling, removal and colour changes', () => {
    const model = buildAms(['#ff0000', '#00ff00', '#0000ff', '#ffffff']);
    const bounds = new Box3().setFromObject(model);
    assert.ok(Math.abs(bounds.max.y - 0.227) < 0.001);
    const root = new Group(), floor = new Group(); floor.position.y = 3;
    const floors = new Map([['eg', { group: floor, o: 1 }]]);
    const layer = new AmsLayer();
    const spec: AmsSpec = { id: 'p', floor: 'eg', x: 1, z: 2, y: 0.8, w: 0.389, d: 0.389, h: 0.457, rotation: 90, mirror: false, colors: ['#ff0000'] };
    layer.set([spec]); layer.update(root, floors);
    assert.equal(root.children.length, 1);
    assert.equal(root.children[0].position.y, 3 + 0.8 + 0.457);
    const first = root.children[0]; layer.update(root, floors); assert.equal(root.children[0], first);
    floor.visible = false; layer.update(root, floors); assert.equal(first.visible, false);
    spec.colors = ['#00ff00']; layer.update(root, floors); assert.notEqual(root.children[0], first);
    layer.set([]); layer.update(root, floors); assert.equal(root.children.length, 0);
    layer.dispose();
});
