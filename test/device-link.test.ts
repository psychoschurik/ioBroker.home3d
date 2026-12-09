import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraDeviceSensors, deviceEntities, entityDevice, isDetectionSensor } from '../frontend/vendor-ext/device-link';
import { carParked, carSpot } from '../frontend/vendor-ext/car-card';

const entry = (id: string, device?: string) => ({ entity_id: id, ...(device ? { iobroker_device: device } : {}) });
const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });

const hass = {
    entities: {
        'camera.whisky': entry('camera.whisky', 'frigate.0.Whisky'),
        'binary_sensor.person': entry('binary_sensor.person', 'frigate.0.Whisky'),
        'binary_sensor.motion': entry('binary_sensor.motion', 'frigate.0.Whisky'),
        'binary_sensor.door': entry('binary_sensor.door', 'frigate.0.Whisky'),
        'binary_sensor.recording': entry('binary_sensor.recording', 'frigate.0.Whisky'),
        'sensor.fps': entry('sensor.fps', 'frigate.0.Whisky'),
        'binary_sensor.hall': entry('binary_sensor.hall', 'hm-rpc.0.ABC'),
        'binary_sensor.loose': entry('binary_sensor.loose'),
        'camera.loose': entry('camera.loose'),
    },
    states: {
        'camera.whisky': st('on'),
        'binary_sensor.person': st('off', { friendly_name: 'Person', iobroker_id: 'frigate.0.Whisky.person.active' }),
        'binary_sensor.motion': st('on', { device_class: 'motion', friendly_name: 'Bewegung' }),
        'binary_sensor.door': st('off', { device_class: 'door', friendly_name: 'Motion door' }),
        'binary_sensor.recording': st('on', { friendly_name: 'Aufnahme', iobroker_id: 'frigate.0.Whisky.recordings_state' }),
        'sensor.fps': st('5', { friendly_name: 'Motion fps' }),
        'binary_sensor.hall': st('off', { device_class: 'motion' }),
        'binary_sensor.loose': st('off', { device_class: 'motion' }),
        'camera.loose': st('on'),
    },
};

test('device-link: the device of an entity and its siblings', () => {
    assert.equal(entityDevice(hass, 'camera.whisky'), 'frigate.0.Whisky');
    assert.equal(entityDevice(hass, 'camera.loose'), null);
    assert.equal(entityDevice(hass, null), null);
    assert.equal(entityDevice(hass, 'camera.unknown'), null);
    // a registry of Home Assistant keeps its device_id
    assert.equal(entityDevice({ states: {}, entities: { a: { entity_id: 'a', device_id: 'd1' } } }, 'a'), 'd1');
    assert.deepEqual(deviceEntities(hass, 'hm-rpc.0.ABC'), ['binary_sensor.hall']);
    assert.deepEqual(deviceEntities(hass, null), []);
});

test('device-link: detections by class, else by role, datapoint or name', () => {
    assert.ok(isDetectionSensor(hass, 'binary_sensor.motion'));
    assert.ok(isDetectionSensor(hass, 'binary_sensor.person'));
    // a door is no detection, even when its name says motion
    assert.ok(!isDetectionSensor(hass, 'binary_sensor.door'));
    assert.ok(!isDetectionSensor(hass, 'binary_sensor.recording'));
    assert.ok(!isDetectionSensor(hass, 'sensor.fps'));
    const named = (name: string) => ({ states: { 'binary_sensor.x': st('off', { friendly_name: name }) } });
    assert.ok(isDetectionSensor(named('Einfahrt Car'), 'binary_sensor.x'));
    assert.ok(isDetectionSensor(named('Bewegungsmelder Flur'), 'binary_sensor.x'));
    assert.ok(isDetectionSensor(named('Katze'), 'binary_sensor.x'));
    // short words only as words of their own
    assert.ok(!isDetectionSensor(named('SD card full'), 'binary_sensor.x'));
    assert.ok(!isDetectionSensor(named('Status indicator'), 'binary_sensor.x'));
    assert.ok(!isDetectionSensor(named('Batterie leer'), 'binary_sensor.x'));
});

test('device-link: the detection sensors of a camera are those of its device', () => {
    assert.deepEqual(cameraDeviceSensors(hass, 'camera.whisky'), ['binary_sensor.person', 'binary_sensor.motion']);
    // without a device nothing counts, not every motion sensor of the house
    assert.deepEqual(cameraDeviceSensors(hass, 'camera.loose'), []);
});

test('car-card: a parking spot or one of our cars, home by its presence datapoint', () => {
    assert.ok(carSpot({ type: 'parking' }));
    assert.ok(carSpot({ type: 'car_van' }));
    assert.ok(!carSpot({ type: 'sofa' }));
    const states = { 'binary_sensor.home': st('on'), 'binary_sensor.away': st('off'), 'sensor.gone': st('unavailable') };
    const spot = () => 'pack/car';
    assert.equal(carParked(states, { type: 'car_sedan' }, spot), 'car_sedan');
    assert.equal(carParked(states, { type: 'car_sedan', entity: 'none' }, spot), 'car_sedan');
    assert.equal(carParked(states, { type: 'car_sedan', entity: 'binary_sensor.home' }, spot), 'car_sedan');
    assert.equal(carParked(states, { type: 'car_sedan', entity: 'binary_sensor.away' }, spot), null);
    assert.equal(carParked(states, { type: 'car_sedan', entity: 'sensor.gone' }, spot), null);
    // a parking spot keeps its own rule
    assert.equal(carParked(states, { type: 'parking', entity: 'binary_sensor.away' }, spot), 'pack/car');
});
