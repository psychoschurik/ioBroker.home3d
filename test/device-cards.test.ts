import assert from 'node:assert/strict';
import test from 'node:test';
import {
    autoRole,
    autoRoomCleaner,
    carPlugPhase,
    chargePhase,
    coolLevel,
    roomCleaners,
    deviceCards,
    deviceFields,
    deviceKind,
    deviceLink,
    deviceModule,
    deviceWatched,
    districtScene,
    radiatorHeats,
    shaftFields,
    fullAt,
    mainEntity,
    robotState,
    vacuumPhase,
    vacuumWord,
    wallboxPhase,
    type DeviceHost,
    type DeviceItem,
} from '../frontend/vendor-ext/device-cards';
import { DISTRICT_DEPTH } from '../frontend/vendor-ext/district-heat';

type St = { state: string; attributes: Record<string, unknown>; last_changed?: string };
const st = (state: string, attributes: Record<string, unknown> = {}): St => ({ state, attributes });
const io = (id: string, name: string, role = '', more: Record<string, unknown> = {}): Record<string, unknown> => ({
    friendly_name: name,
    iobroker_id: id,
    iobroker_role: role,
    ...more,
});

const states: Record<string, St> = {
    // a Roborock: its state code, battery and buttons below the same device
    'sensor.v_state': st('5', io('mihome-vacuum.0.info.state', 'Saugroboter Status', 'value.state')),
    'sensor.v_bat': st('82', io('mihome-vacuum.0.info.battery', 'Akku', 'value.battery', { unit_of_measurement: '%' })),
    'switch.v_start': st('off', io('mihome-vacuum.0.control.start', 'start', 'button')),
    'switch.v_pause': st('off', io('mihome-vacuum.0.control.pause', 'pause', 'button')),
    'switch.v_home': st('off', io('mihome-vacuum.0.control.home', 'home', 'button')),
    // a Landroid
    'sensor.m_state': st('4', io('worx.0.123.mower.status', 'Landroid Status', 'value')),
    'sensor.m_bat': st('34', io('worx.0.123.mower.batteryState', 'Batterie', 'value.battery', { unit_of_measurement: '%' })),
    'switch.m_start': st('off', io('worx.0.123.mower.state', 'Mähen starten', 'switch')),
    // a coffee machine
    'switch.c_power': st('on', io('jura.0.power', 'Kaffeemaschine', 'switch.power')),
    'sensor.c_w': st('1200', io('jura.0.watt', 'Kaffeemaschine Leistung', 'value.power', { unit_of_measurement: 'W' })),
    'binary_sensor.c_water': st('on', io('jura.0.water_empty', 'Wassertank leer', 'indicator')),
    'sensor.c_beans': st('60', io('jura.0.beans', 'Bohnen', 'value', { unit_of_measurement: '%' })),
    'sensor.c_cups': st('1234', io('jura.0.counter', 'Bezüge gesamt', 'value')),
    'switch.c_esp': st('off', io('jura.0.espresso', 'Espresso', 'button')),
    'switch.c_cap': st('off', io('jura.0.cappuccino', 'Cappuccino', 'button')),
    'sensor.room': st('21', io('hm.0.temp', 'Wohnzimmer Temperatur', 'value.temperature')),
};
const hass = { states };

const vacuum: DeviceItem = { id: 'v', type: 'robot_vacuum', entity: 'sensor.v_state' };
const mower: DeviceItem = { id: 'm', type: 'robot_mower', entity: 'sensor.m_state' };
const coffee: DeviceItem = { id: 'c', type: 'coffee_machine' };

test('the kinds and the states of robots', () => {
    assert.equal(deviceKind('robot_vacuum'), 'vacuum');
    assert.equal(deviceKind('robot_mower'), 'mower');
    assert.equal(deviceKind('coffee_machine'), 'coffee');
    assert.equal(deviceKind('sofa'), null);
    assert.equal(vacuumPhase('5'), 'cleaning');
    assert.equal(vacuumPhase(8), 'docked');
    assert.equal(vacuumPhase('returning'), 'returning');
    assert.equal(vacuumPhase('Fährt zurück zur Station'), 'returning');
    assert.equal(vacuumPhase('Reinigung pausiert'), 'paused');
    assert.equal(vacuumPhase('Charging error'), 'error');
    assert.equal(vacuumPhase('docked'), 'docked');
    // the 3D robot drives by the words it knows
    assert.equal(robotState('5'), 'cleaning');
    assert.equal(robotState('10'), 'idle');
    assert.equal(robotState(undefined), undefined);
});

test('a Dreame counts by its own numbers, not those of a Roborock', () => {
    const dreame = (state: string, id = 'dreame.0.722544921.status.state'): St => st(state, { iobroker_id: id });
    // its robot state (2-1): 13 "charging completed" is docked, for a Roborock it would be idle
    assert.equal(vacuumWord(dreame('13')), 'docked');
    assert.equal(vacuumPhase(vacuumWord(dreame('1'))), 'cleaning');
    assert.equal(vacuumPhase(vacuumWord(dreame('2'))), 'idle');
    assert.equal(vacuumPhase(vacuumWord(dreame('5'))), 'returning');
    assert.equal(vacuumPhase(vacuumWord(dreame('6'))), 'docked');
    assert.equal(vacuumPhase(vacuumWord(dreame('21'))), 'paused');
    // its station at work: the robot stands docked
    assert.equal(vacuumPhase(vacuumWord(dreame('9'))), 'docked');
    assert.equal(vacuumPhase(vacuumWord(dreame('22'))), 'docked');
    assert.equal(robotState(vacuumWord(dreame('13'))), 'docked');
    assert.equal(robotState(vacuumWord(dreame('3'))), 'idle');
    // a code it does not know, empty, not a number
    assert.equal(vacuumPhase(vacuumWord(dreame('999'))), 'unknown');
    assert.equal(vacuumWord(dreame('')), '');
    assert.equal(vacuumWord(dreame('Reinigung')), 'Reinigung');
    // its cleaning status (4-1) has numbers of its own
    const status = (state: string): St => dreame(state, 'dreame.0.605941440.status.status');
    assert.equal(vacuumPhase(vacuumWord(status('2'))), 'cleaning');
    assert.equal(vacuumPhase(vacuumWord(status('3'))), 'returning');
    assert.equal(vacuumPhase(vacuumWord(status('6'))), 'docked');
    assert.equal(vacuumPhase(vacuumWord(status('12'))), 'error');
    assert.equal(vacuumPhase(vacuumWord(status('0'))), 'idle');
    // everything else as it is: a Roborock, another datapoint of the Dreame
    assert.equal(vacuumWord(st('13', { iobroker_id: 'roborock.0.Devices.x.deviceStatus.state' })), '13');
    assert.equal(vacuumWord(dreame('13', 'dreame.0.722544921.status.charging-status')), '13');
    assert.equal(vacuumWord(st('5')), '5');
    assert.equal(vacuumWord(undefined), undefined);
});

test('the datapoints are found below the same device, a chosen one wins, "none" switches one off', () => {
    assert.equal(autoRole(hass, vacuum, 'battery'), 'sensor.v_bat');
    assert.equal(autoRole(hass, vacuum, 'start'), 'switch.v_start');
    assert.equal(autoRole(hass, vacuum, 'pause'), 'switch.v_pause');
    assert.equal(autoRole(hass, vacuum, 'home'), 'switch.v_home');
    assert.equal(autoRole(hass, mower, 'battery'), 'sensor.m_bat');
    assert.equal(autoRole(hass, mower, 'start'), 'switch.m_start');
    // the coffee machine's switch by its name, its parts below it
    assert.equal(mainEntity(hass, coffee), 'switch.c_power');
    assert.equal(autoRole(hass, coffee, 'power'), 'sensor.c_w');
    assert.equal(autoRole(hass, coffee, 'water'), 'binary_sensor.c_water');
    assert.equal(autoRole(hass, coffee, 'cups'), 'sensor.c_cups');
    assert.deepEqual([autoRole(hass, coffee, 'drink1'), autoRole(hass, coffee, 'drink2'), autoRole(hass, coffee, 'drink3')], ['switch.c_cap', 'switch.c_esp', null]);
    const chosen: DeviceItem = { ...vacuum, device_links: { battery: 'sensor.room', pause: 'none' } };
    assert.equal(deviceLink(hass, chosen, 'battery'), 'sensor.room');
    assert.equal(deviceLink(hass, chosen, 'pause'), null);
});

test('the cards: state, battery, warnings, buttons that switch only through the mappings', async () => {
    const calls: string[] = [];
    let saved: unknown = null;
    const b = { floors: [{ id: 'eg', furniture: [vacuum, mower, coffee, { id: 's', type: 'sofa' }] }] };
    const host: DeviceHost = {
        hass: () => hass,
        building: () => b,
        language: () => 'de',
        callService: (d, s, data) => {
            calls.push(`${d}.${s}:${String(data?.entity_id)}`);
            return Promise.resolve();
        },
        updateBuilding: m => {
            const next = structuredClone(b);
            m(next);
            saved = next;
        },
    };
    type Card = {
        id: string;
        live: string;
        rows: { label: string; value: string; at?: number }[];
        hint?: { text: string };
        main?: { text: string };
        chips?: { items: { label: string; onTap(): void }[] }[];
        buttons: { label: string; title: string; on: boolean; onTap(): void }[];
    };
    const cards = deviceCards(host) as Card[];
    assert.deepEqual(cards.map(c => c.id), ['devices:v', 'devices:m', 'devices:c']);
    const [v, m, c] = cards;
    assert.equal(v.live, 'saugt');
    assert.deepEqual(v.rows[0], { label: 'Akku', value: '82 %', at: 82, fill: true, color: '#4cd97b' });
    assert.deepEqual(v.buttons.map(x => [x.label, x.title, x.on]), [
        ['▶', 'Start', true],
        ['⏸', 'Pause', false],
        ['⌂', 'Zur Station', false],
    ]);
    v.buttons[2].onTap();
    // Landroid 4 = returning home; without its own pause and dock datapoints only "Start"
    assert.equal(m.live, 'fährt zur Station');
    assert.equal(m.buttons.length, 1);
    assert.equal(c.live, 'heizt');
    assert.equal(c.main?.text, '1.234');
    assert.match(c.hint?.text ?? '', /Wassertank auffüllen/);
    assert.deepEqual(c.rows.find(r => r.label === 'Bohnen'), { label: 'Bohnen', value: '60 %', at: 60, fill: true });
    assert.deepEqual(c.chips?.[0].items.map(i => i.label), ['Cappuccino', 'Espresso']);
    c.chips?.[0].items[1].onTap();
    c.buttons[0].onTap();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(calls, ['switch.turn_on:switch.v_home', 'switch.turn_on:switch.c_esp', 'switch.toggle:switch.c_power']);
    assert.ok(deviceWatched(host).includes('binary_sensor.c_water'));
    // the form: switching the card off, choosing a datapoint
    const fields = deviceFields(host, vacuum) as { kind: string; label?: string; auto?: string; set?: (v: unknown) => void }[];
    assert.equal(fields.find(f => f.label === 'Akku')?.auto, 'sensor.v_bat');
    fields.find(f => f.label === 'Pause')?.set?.('switch.v_home');
    assert.equal((saved as typeof b).floors[0].furniture[0].device_links?.pause, 'switch.v_home');
    fields.find(f => f.kind === 'check')?.set?.(false);
    assert.equal((saved as typeof b).floors[0].furniture[0].device_card, false);
    assert.equal(deviceModule.id, 'home3d.devices');
});

test('the wallbox: its status, the car, full at, charging on and off, current and mode', async () => {
    const wb: Record<string, St> = {
        'sensor.w_state': st('2', io('go-e.0.car', 'go-e Status', 'value')),
        'sensor.w_power': st('11000', io('go-e.0.power', 'Wallbox Leistung', 'value.power', { unit_of_measurement: 'W' })),
        'switch.w_allow': st('on', io('go-e.0.allow_charging', 'Laden erlauben', 'switch')),
        'sensor.w_amp': st('16', io('go-e.0.amp', 'Ladestrom', 'level', { unit_of_measurement: 'A', iobroker_write: true })),
        'sensor.w_energy': st('12400', io('go-e.0.energy_session', 'Geladen Sitzung', 'value', { unit_of_measurement: 'Wh' })),
        'sensor.car_soc': st('40', io('evcc.0.loadpoint.1.status.vehicleSoc', 'Auto Ladestand', 'value', { unit_of_measurement: '%' })),
        'sensor.car_target': st('80', io('evcc.0.loadpoint.1.status.targetSoc', 'Ladeziel', 'value', { unit_of_measurement: '%' })),
        'sensor.car_mode': st('pv', io('evcc.0.loadpoint.1.control.mode', 'Lademodus', 'text', { iobroker_write: true })),
        'sensor.car_range': st('180', io('evcc.0.loadpoint.1.status.vehicleRange', 'Reichweite', 'value', { unit_of_measurement: 'km' })),
    };
    const wbHass = { states: wb };
    const box: DeviceItem = {
        id: 'w',
        type: 'wallbox',
        status: 'sensor.w_state',
        power: 'sensor.w_power',
        device_capacity: 60,
        device_links: { soc: 'sensor.car_soc', target: 'sensor.car_target', mode: 'sensor.car_mode', range: 'sensor.car_range' },
    };
    assert.equal(wallboxPhase(st('3'), 'sensor.x', null), 'plugged');
    assert.equal(wallboxPhase(st('Laden beendet'), 'sensor.x', 0), 'full');
    assert.equal(wallboxPhase(st('disconnected'), 'sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('off', { friendly_name: 'Auto angesteckt' }), 'binary_sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('A'), 'sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('C2'), 'sensor.x', null), 'charging');
    // the forms of "Kabel eingesteckt": a text, a writable flag or a number named after the cable
    assert.equal(wallboxPhase(st('Kabel eingesteckt'), 'sensor.x', null), 'plugged');
    assert.equal(wallboxPhase(st('Kabel nicht eingesteckt'), 'sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('ausgesteckt'), 'sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('on', { friendly_name: 'Kabel eingesteckt' }), 'switch.x', null), 'plugged');
    assert.equal(wallboxPhase(st('off', { friendly_name: 'Kabel eingesteckt' }), 'switch.x', null), 'free');
    assert.equal(wallboxPhase(st('1', { friendly_name: 'Stecker verbunden' }), 'sensor.x', null), 'plugged');
    assert.equal(wallboxPhase(st('true', { friendly_name: 'plugged' }), 'sensor.x', null), 'plugged');
    // go-e's 1 is still "no car"; a switch "Laden erlauben" says nothing of a car
    assert.equal(wallboxPhase(st('1', { friendly_name: 'go-e Status' }), 'sensor.x', null), 'free');
    assert.equal(wallboxPhase(st('on', { friendly_name: 'Laden erlauben' }), 'switch.x', null), 'unknown');
    assert.equal(wallboxPhase(st('on', { friendly_name: 'Charging cable' }), 'binary_sensor.x', null), 'plugged');
    assert.equal(wallboxPhase(st('on', { friendly_name: 'Lädt' }), 'binary_sensor.x', null), 'charging');
    // a car's own datapoints
    assert.equal(carPlugPhase(st('on'), 'switch.p', st('0', { unit_of_measurement: 'W' }), 'sensor.c'), 'plugged');
    assert.equal(carPlugPhase(st('off'), 'binary_sensor.p', undefined, null), 'free');
    assert.equal(carPlugPhase(st('1'), 'sensor.p', st('11', { unit_of_measurement: 'kW' }), 'sensor.c'), 'charging');
    assert.equal(carPlugPhase(undefined, null, st('Charging'), 'sensor.c'), 'charging');
    assert.equal(carPlugPhase(st('on'), 'binary_sensor.p', st('Complete'), 'sensor.c'), 'full');
    assert.equal(carPlugPhase(undefined, null, st('Disconnected'), 'sensor.c'), 'free');
    assert.equal(carPlugPhase(st('unavailable'), 'binary_sensor.p', st('off'), 'switch.c'), 'unknown');
    assert.equal(chargePhase('unknown', 'plugged'), 'plugged');
    assert.equal(chargePhase('free', 'plugged'), 'free');
    assert.equal(chargePhase('plugged', 'charging'), 'charging');
    assert.equal(chargePhase('error', 'charging'), 'error');
    // 60 kWh, 40 → 80 % at 11 kW: 24 kWh, a little over two hours
    assert.equal(fullAt(40, 80, 60, 11000, 0)?.getTime(), Math.round((24 / 11) * 3600000));
    assert.equal(fullAt(40, 80, null, 11000), null);
    assert.equal(autoRole(wbHass, box, 'charge'), 'switch.w_allow');
    assert.equal(autoRole(wbHass, box, 'current'), 'sensor.w_amp');
    assert.equal(autoRole(wbHass, box, 'energy'), 'sensor.w_energy');
    assert.equal(deviceLink(wbHass, box, 'power'), 'sensor.w_power');
    const calls: string[] = [];
    const host: DeviceHost = {
        hass: () => wbHass,
        building: () => ({ floors: [{ id: 'eg', furniture: [box] }] }),
        language: () => 'de',
        callService: (d, s, data) => {
            calls.push(`${d}.${s}:${String(data?.entity_id)}=${String(data?.value ?? '')}`);
            return Promise.resolve();
        },
    };
    const [card] = deviceCards(host) as {
        live: string;
        main: { text: string; side: { text: string } };
        rows: { value: string }[];
        cells: { label: string; value: string }[];
        chips: { title: string; items: { label: string; on: boolean; onTap(): void }[] }[];
        buttons: { title: string; on: boolean; onTap(): void }[];
    }[];
    assert.equal(card.live, 'lädt · 11,0 kW');
    assert.equal(card.main.text, '40 %');
    assert.equal(card.main.side.text, '11,0 kW');
    assert.equal(card.rows[0].value, '40 → 80 %');
    assert.deepEqual(card.cells.map(c => c.label), ['Reichweite', 'Geladen', 'Ladestrom', 'Voll um']);
    assert.equal(card.cells[1].value, '12,4 kWh');
    assert.deepEqual(card.chips.map(c => c.title), ['Ladestrom', 'Lademodus']);
    assert.equal(card.chips[0].items.find(i => i.on)?.label, '16 A');
    assert.equal(card.chips[1].items.find(i => i.on)?.label, 'PV');
    assert.equal(card.buttons[0].title, 'Laden stoppen');
    card.chips[0].items[0].onTap();
    card.chips[1].items[1].onTap();
    card.buttons[0].onTap();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(calls, ['sensor.set_value:sensor.w_amp=6', 'sensor.set_value:sensor.car_mode=now', 'switch.turn_off:switch.w_allow=']);
});

test('heating and air conditioning: room and target, valve, window, −/+, boost, modes', async () => {
    const cl: Record<string, St> = {
        'sensor.t_set': st('21', io('hm-rpc.0.ABC.1.SET_POINT_TEMPERATURE', 'Sollwert', 'level.temperature', { unit_of_measurement: '°C', iobroker_write: true, iobroker_min: 4.5, iobroker_max: 30.5, iobroker_type: 'number' })),
        'sensor.t_act': st('19.4', io('hm-rpc.0.ABC.1.ACTUAL_TEMPERATURE', 'Isttemperatur', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.t_hum': st('48', io('hm-rpc.0.ABC.1.HUMIDITY', 'Luftfeuchte', 'value.humidity', { unit_of_measurement: '%' })),
        'sensor.t_valve': st('35', io('hm-rpc.0.ABC.1.LEVEL_VALVE', 'Ventil', 'value', { unit_of_measurement: '%' })),
        'switch.t_boost': st('off', io('hm-rpc.0.ABC.1.BOOST_MODE', 'Boost', 'switch')),
        'sensor.t_mode': st('0', io('hm-rpc.0.ABC.1.SET_POINT_MODE', 'Modus', 'level.mode', { iobroker_write: true, iobroker_type: 'number', iobroker_states: { 0: 'AUTOMATIC', 1: 'MANUAL', 2: 'PARTY' } })),
        'sensor.t_win': st('1', io('hm-rpc.0.ABC.1.WINDOW_STATE', 'Fenster', 'value.window')),
        'climate.ac': st('cool', { friendly_name: 'Klima', current_temperature: 27, temperature: 23, hvac_action: 'cooling', hvac_modes: ['off', 'cool', 'heat', 'auto'], min_temp: 16, max_temp: 30 }),
        'sensor.lawn': st('5', io('worx.0.1.mower.status', 'Landroid', 'value')),
    };
    const clHass = { states: cl };
    const radiator: DeviceItem = { id: 'r', type: 'radiator', entity: 'sensor.t_set' };
    const acUnit: DeviceItem = { id: 'a', type: 'ac_unit', entity: 'climate.ac' };
    const bare: DeviceItem = { id: 'b', type: 'radiator' };
    assert.equal(deviceKind('ac_unit'), 'climate');
    assert.equal(mainEntity(clHass, bare), null);
    assert.equal(autoRole(clHass, radiator, 'actual'), 'sensor.t_act');
    assert.equal(autoRole(clHass, radiator, 'valve'), 'sensor.t_valve');
    assert.equal(autoRole(clHass, radiator, 'mode'), 'sensor.t_mode');
    assert.equal(autoRole(clHass, radiator, 'window'), 'sensor.t_win');
    assert.equal(autoRole(clHass, radiator, 'boost'), 'switch.t_boost');
    const calls: string[] = [];
    const host: DeviceHost = {
        hass: () => clHass,
        building: () => ({ floors: [{ id: 'eg', furniture: [radiator, acUnit, bare] }] }),
        language: () => 'de',
        callService: (d, s, data) => {
            calls.push(`${d}.${s}:${String(data?.entity_id)}=${String(data?.value ?? data?.temperature ?? data?.hvac_mode ?? '')}`);
            return Promise.resolve();
        },
    };
    type Card = {
        title: string;
        live: string;
        main: { text: string; side?: { text: string } };
        rows?: { label: string; value: string }[];
        hint?: { text: string };
        chips?: { title: string; items: { label: string; on: boolean; onTap(): void }[] }[];
        buttons: { label: string; on?: boolean; onTap(): void }[];
    };
    const cards = deviceCards(host) as Card[];
    assert.equal(cards.length, 2);
    const [r, a] = cards;
    assert.equal(r.title, 'Heizung / Klima');
    assert.equal(r.live, 'heizt · 21,0 °C');
    assert.equal(r.main.text, '19,4 °C');
    assert.equal(r.main.side?.text, '21,0 °C');
    assert.deepEqual(r.rows?.map(x => x.value), ['35 %', '48 %']);
    assert.equal(r.hint?.text, 'Fenster offen');
    assert.deepEqual(r.buttons.map(b => b.label), ['−', '+', '🔥']);
    assert.deepEqual(r.chips?.[0].items.map(i => [i.label, i.on]), [
        ['Automatic', true],
        ['Manual', false],
        ['Party', false],
    ]);
    assert.equal(r.chips?.[0].title, 'Betriebsart');
    r.buttons[1].onTap();
    r.buttons[2].onTap();
    r.chips?.[0].items[1].onTap();
    assert.equal(a.live, 'kühlt · 23,0 °C');
    assert.deepEqual(a.chips?.[0].items.map(i => i.label), ['Aus', 'Kühlen', 'Heizen', 'Auto']);
    a.buttons[0].onTap();
    a.chips?.[0].items[0].onTap();
    await new Promise(res => setTimeout(res, 0));
    assert.deepEqual(calls, [
        'sensor.set_value:sensor.t_set=21.5',
        'switch.turn_on:switch.t_boost=',
        'sensor.set_value:sensor.t_mode=1',
        'climate.set_temperature:climate.ac=22.5',
        'climate.set_hvac_mode:climate.ac=off',
    ]);
});

test('clean a room: a chip per room of the floor, found below the robot by the room name or chosen by hand', async () => {
    const rs: Record<string, St> = {
        'sensor.v_state': st('5', io('mihome-vacuum.0.info.state', 'Saugroboter Status', 'value.state')),
        'switch.r_kueche': st('off', io('mihome-vacuum.0.rooms.Küche.roomClean', 'roomClean', 'button')),
        'switch.r_bad': st('off', io('mihome-vacuum.0.rooms.Badezimmer.roomClean', 'roomClean', 'button')),
        'switch.r_16': st('off', io('mihome-vacuum.0.rooms.16.roomClean', 'roomClean', 'button')),
        'switch.other': st('off', io('hm-rpc.0.X.Kueche', 'Küche Licht', 'switch')),
        'sensor.v_room': st('Küche', io('mihome-vacuum.0.info.room', 'Raum', 'value')),
    };
    const rHass = { states: rs };
    const rooms = [
        { id: 'k', name: 'Küche' },
        { id: 'b', name: 'Bad' },
        { id: 'w', name: 'Wohnzimmer' },
        { id: 'f', name: 'Flur' },
    ];
    const robot: DeviceItem & { room_sensor: string } = { id: 'v', type: 'robot_vacuum', entity: 'sensor.v_state', room_sensor: 'sensor.v_room', device_rooms: { w: 'switch.r_16', f: 'none' } };
    // "Küche" in the datapoint's path, "Bad" in "Badezimmer"; the living room chosen by hand, the hall switched off
    assert.equal(autoRoomCleaner(rHass, robot, rooms[0]), 'switch.r_kueche');
    assert.equal(autoRoomCleaner(rHass, robot, rooms[1]), 'switch.r_bad');
    assert.deepEqual(roomCleaners(rHass, robot, rooms).map(c => [c.room.id, c.id]), [
        ['k', 'switch.r_kueche'],
        ['b', 'switch.r_bad'],
        ['w', 'switch.r_16'],
    ]);
    const calls: string[] = [];
    let saved: unknown = null;
    const b = { floors: [{ id: 'eg', rooms, furniture: [robot] }] };
    const host: DeviceHost = {
        hass: () => rHass,
        building: () => b,
        language: () => 'de',
        callService: (d, s, data) => {
            calls.push(`${d}.${s}:${String(data?.entity_id)}`);
            return Promise.resolve();
        },
        updateBuilding: m => {
            const next = structuredClone(b);
            m(next);
            saved = next;
        },
    };
    const [card] = deviceCards(host) as { chips: { title: string; items: { label: string; on: boolean; onTap(): void }[] }[] }[];
    assert.equal(card.chips[0].title, 'Raum saugen');
    assert.deepEqual(card.chips[0].items.map(i => [i.label, i.on]), [
        ['Küche', true],
        ['Bad', false],
        ['Wohnzimmer', false],
    ]);
    card.chips[0].items[1].onTap();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(calls, ['switch.turn_on:switch.r_bad']);
    // the form: a field per room
    const fields = deviceFields(host, robot) as { label?: string; auto?: string | null; set?: (v: string | null) => void }[];
    const bad = fields.find(f => f.label === 'Raum saugen: Bad');
    assert.equal(bad?.auto, 'switch.r_bad');
    bad?.set?.('switch.r_16');
    assert.equal((saved as typeof b).floors[0].furniture[0].device_rooms?.b, 'switch.r_16');
});

test('an electric heater on a switched socket: on/off, its power, the room temperature of its room', () => {
    const hs: Record<string, St> = {
        'switch.heat': st('on', io('alias.0.Salon.Heizung.SET', 'SET', 'switch')),
        'sensor.heat_w': st('1480', io('alias.0.Salon.Heizung.ELECTRIC_POWER', 'Salon Heizung ELECTRIC POWER', 'value.power', { unit_of_measurement: 'W' })),
        'sensor.heat_kwh': st('12.3', io('alias.0.Salon.Heizung.CONSUMPTION', 'Salon Heizung CONSUMPTION', 'value.power.consumption', { unit_of_measurement: 'Wh' })),
        'sensor.salon_t': st('17.2', io('alias.0.Salon.Temperatur.ACTUAL', 'Salontemperatur', 'value.temperature', { unit_of_measurement: '°C' })),
    };
    const hHass = { states: hs };
    const heater: DeviceItem = { id: 'h', type: 'radiator', entity: 'switch.heat' };
    assert.equal(autoRole(hHass, heater, 'power'), 'sensor.heat_w');
    assert.equal(autoRole(hHass, heater, 'actual'), 'sensor.salon_t');
    const calls: string[] = [];
    const host: DeviceHost = {
        hass: () => hHass,
        building: () => ({ floors: [{ id: 'ud', furniture: [heater] }] }),
        language: () => 'de',
        callService: (d, s, data) => {
            calls.push(`${d}.${s}:${String(data?.entity_id)}`);
            return Promise.resolve();
        },
    };
    type Card = { live: string; main: { text: string }; cells?: { value: string }[]; buttons: { label: string; on?: boolean; onTap(): void }[] };
    let [card] = deviceCards(host) as Card[];
    assert.equal(card.live, 'heizt');
    assert.equal(card.main.text, '17,2 °C');
    assert.equal(card.cells?.[0].value, '1.480 W');
    const power = card.buttons.find(b => b.label === '⏻')!;
    assert.equal(power.on, true);
    power.onTap();
    assert.deepEqual(calls, ['switch.turn_off:switch.heat']);
    // on, but its thermostat holds: no power drawn
    hs['sensor.heat_w'] = st('0', hs['sensor.heat_w'].attributes);
    [card] = deviceCards(host) as Card[];
    assert.equal(card.live, 'hält');
    hs['switch.heat'] = st('off', hs['switch.heat'].attributes);
    [card] = deviceCards(host) as Card[];
    assert.equal(card.live, 'aus');
    assert.equal(card.cells, undefined);
});

test('fridge: fridge and freezer found by name, warnings when too warm, a door open', () => {
    const fs: Record<string, St> = {
        'sensor.fr': st('4.2', io('alias.0.Kueche.Kühlschrank.ACTUAL', 'Kühlschrank', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.fz': st('-19.5', io('alias.0.Kueche.Tiefkühlschrank.ACTUAL', 'Tiefkühlschrank', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.frh': st('61', io('alias.0.Kueche.Kühlschrank.SECOND', 'Kühlschrank Feuchte', 'value.humidity', { unit_of_measurement: '%' })),
        'sensor.out': st('21', io('alias.0.Weather.Temperatur.ACTUAL', 'Außentemperatur', 'value.temperature', { unit_of_measurement: '°C' })),
        'binary_sensor.door': st('off', io('zigbee.0.door.opened', 'Kühlschranktür', 'sensor.door')),
    };
    const fHass = { states: fs };
    const fridge: DeviceItem & { door_right: string } = { id: 'k', type: 'fridge', name: 'Kühlschrank', door_right: 'binary_sensor.door' };
    assert.equal(deviceKind('fridge'), 'fridge');
    assert.equal(autoRole(fHass, fridge, 'actual'), 'sensor.fr');
    assert.equal(autoRole(fHass, fridge, 'freezer'), 'sensor.fz');
    assert.equal(autoRole(fHass, fridge, 'humidity'), 'sensor.frh');
    assert.equal(coolLevel('fridge', 8), 'warm');
    assert.equal(coolLevel('freezer', -10), 'hot');
    const host: DeviceHost = { hass: () => fHass, building: () => ({ floors: [{ id: 'ud', furniture: [fridge] }] }), language: () => 'de' };
    type Card = { live: string; status: { text: string }; main: { text: string; side?: { text: string } }; rows: { label: string; value: string }[]; hint?: { text: string } };
    let [card] = deviceCards(host) as Card[];
    assert.equal(card.status.text, 'kühlt');
    assert.equal(card.main.text, '4,2 °C');
    assert.equal(card.main.side?.text, '-19,5 °C');
    assert.deepEqual(card.rows.map(r => [r.label, r.value]), [
        ['Kühlfach', '4,2 °C'],
        ['Tiefkühlen', '-19,5 °C'],
        ['Luftfeuchte', '61 %'],
    ]);
    assert.equal(card.hint, undefined);
    fs['sensor.fz'] = st('-10', fs['sensor.fz'].attributes);
    [card] = deviceCards(host) as Card[];
    assert.equal(card.status.text, 'viel zu warm');
    assert.match(card.hint!.text, /Lebensmittel/);
    fs['binary_sensor.door'] = st('on', fs['binary_sensor.door'].attributes);
    [card] = deviceCards(host) as Card[];
    assert.equal(card.status.text, 'Tür offen');
    // nothing found: no card
    const bare: DeviceItem = { id: 'x', type: 'fridge', device_links: { actual: 'none', freezer: 'none' } };
    assert.equal(deviceCards({ ...host, building: () => ({ floors: [{ id: 'ud', furniture: [bare] }] }) }).length, 0);
});

test('district heating station: the parts are looked for at the device and in the room of a linked datapoint (#6)', () => {
    const states: Record<string, St> = {
        'sensor.vl_a': st('79.0', io('mqtt.0.Heat.vorlauf_c', 'Fernwärme Vorlauf', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.vl_b': st('78.0', io('mqtt.0.Heat2.vorlauf_c', 'Fernwärme Vorlauf', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.rl_b': st('60.0', io('mqtt.0.Heat2.ruecklauf_c', 'Fernwärme Rücklauf', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.kw': st('3.5', io('mqtt.0.Zaehler.leistung', 'Fernwärme Wärmeleistung', 'value.power', { unit_of_measurement: 'kW' })),
    };
    const hass = {
        states,
        entities: {
            'sensor.vl_a': { area_id: 'keller' },
            'sensor.vl_b': { area_id: 'garage' },
            'sensor.rl_b': { area_id: 'garage' },
            'sensor.kw': { area_id: 'keller' },
        },
    };
    const station: DeviceItem = { id: 's', type: 'heat_transfer' };
    // two flows in the house and nothing linked: nothing is guessed
    assert.equal(autoRole(hass, station, 'heat_flow'), null);
    // the return linked by hand: the flow of the same device comes first
    station.device_links = { heat_return: 'sensor.rl_b' };
    assert.equal(autoRole(hass, station, 'heat_flow'), 'sensor.vl_b');
    // a datapoint of another device linked: its room decides
    station.device_links = { heat_power: 'sensor.kw' };
    assert.equal(autoRole(hass, station, 'heat_flow'), 'sensor.vl_a');
    // "none" is no anchor
    station.device_links = { heat_power: 'none' };
    assert.equal(autoRole(hass, station, 'heat_flow'), null);
});

test('district heating station: a pipe laid by hand keeps its drop under the station and belongs to its floor', () => {
    const states: Record<string, St> = {
        'sensor.fl': st('0.5', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
    };
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 1, z: 3, device_links: { heat_rate: 'sensor.fl' } };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    const building = (cables: { id: string; floor_id: string; points: [number, number][] }[]) =>
        ({ floors: [{ id: 'eg', rooms, furniture: [station] }], settings: { roof: { cables } } }) as never;
    type Line = { kind: string; points: [number, number, number][] };
    const lines = (cables: { id: string; floor_id: string; points: [number, number][] }[]): Line[] =>
        (districtScene({ hass: () => ({ states }), building: () => building(cables), language: () => 'de', look: () => 'light' }) as Line[]).filter(
            p => p.kind === 'line',
        );
    // worked out by itself: four points each, one above the floor at the station
    const auto = lines([]);
    assert.equal(auto.length, 2);
    assert.ok(auto.every(l => l.points.length === 4 && l.points.filter(q => q[1] > 0).length === 1));
    // laid by hand on its floor: the way replaces the middle, the drop under the station stays
    const laid = lines([{ id: 'heat:s:return', floor_id: 'eg', points: [[1, 5], [-2, 5]] }]);
    const back = laid[1];
    assert.equal(back.points.length, 5);
    assert.ok(back.points[0][1] > 0, 'starts at the foot of the station');
    assert.deepEqual(back.points[1].map(v => Math.round(v * 100) / 100), [back.points[0][0], -DISTRICT_DEPTH, back.points[0][2]].map(v => Math.round(v * 100) / 100));
    assert.deepEqual(back.points.slice(2, 4), [[1, -DISTRICT_DEPTH, 5], [-2, -DISTRICT_DEPTH, 5]]);
    // the flow laid by hand runs the other way round: the drop is at its end
    const flow = lines([{ id: 'heat:s:flow', floor_id: 'eg', points: [[1, 5], [-2, 5]] }])[0];
    assert.equal(flow.points.length, 5);
    assert.ok(flow.points[4][1] > 0 && flow.points[3][1] === -DISTRICT_DEPTH);
    assert.deepEqual(flow.points.slice(1, 3), [[-2, -DISTRICT_DEPTH, 5], [1, -DISTRICT_DEPTH, 5]]);
    // a way of another floor is not this station's
    assert.ok(lines([{ id: 'heat:s:return', floor_id: 'og', points: [[1, 5], [-2, 5]] }]).every(l => l.points.length === 4));
});

test('a part found beyond the own device only in the main datapoint\'s room (#6)', () => {
    // HmIP: the wall thermostat is the radiator's datapoint, the valve comes from the radiator thermostat, another device;
    // hmip.0.devices holds every device of the house, and the entity IDs sort by chance
    const hmip = {
        states: {
            'sensor.a_valve': st('20.5', io('hmip.0.devices.3014A.channels.1.valvePosition', 'Ventil', 'value', { unit_of_measurement: '%' })),
            'sensor.b_valve': st('43.5', io('hmip.0.devices.3014B.channels.1.valvePosition', 'Ventil', 'value', { unit_of_measurement: '%' })),
            'sensor.wall': st('21', io('hmip.0.devices.3014W.channels.1.actualTemperature', 'Wandthermostat', 'value.temperature')),
        },
        entities: {
            'sensor.a_valve': { area_id: 'wohnzimmer' },
            'sensor.b_valve': { area_id: 'josi' },
            'sensor.wall': { area_id: 'josi' },
        },
    };
    const radiator: DeviceItem = { id: 'r', type: 'radiator', entity: 'sensor.wall' };
    assert.equal(autoRole(hmip, radiator, 'valve'), 'sensor.b_valve');
    // without a room nothing is guessed among several devices
    assert.equal(autoRole({ states: hmip.states }, radiator, 'valve'), null);
    // one candidate there is still taken
    const one = { states: { 'sensor.b_valve': hmip.states['sensor.b_valve'], 'sensor.wall': hmip.states['sensor.wall'] } };
    assert.equal(autoRole(one, radiator, 'valve'), 'sensor.b_valve');
});

test('district heating station: the network side found by name, the house side only by hand', () => {
    const ds: Record<string, St> = {
        'sensor.vl': st('79.0', io('mqtt.0.Heat.vorlauf_c', 'Fernwärme Vorlauf', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.rl': st('67.6', io('mqtt.0.Heat.ruecklauf_c', 'Fernwärme Rücklauf', 'value.temperature', { unit_of_measurement: '°C' })),
        'sensor.fl': st('0.108', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
        'sensor.kw': st('3.5', io('mqtt.0.Heat.leistung_kw', 'Fernwärme Wärmeleistung', 'value.power', { unit_of_measurement: 'kW' })),
        'sensor.mwh': st('3.309', io('mqtt.0.Heat.zaehlerstand_mwh', 'Fernwärme Zählerstand', 'value', { unit_of_measurement: 'MWh' })),
        'sensor.hz': st('41.2', io('mqtt.0.Haus.vorlauf', 'Heizkreis Vorlauf', 'value.temperature', { unit_of_measurement: '°C' })),
    };
    const dHass = { states: ds };
    const station: DeviceItem = { id: 's', type: 'heat_transfer', name: 'Fernwärme' };
    assert.equal(deviceKind('heat_transfer'), 'district');
    assert.equal(autoRole(dHass, station, 'heat_flow'), 'sensor.vl');
    assert.equal(autoRole(dHass, station, 'heat_return'), 'sensor.rl');
    assert.equal(autoRole(dHass, station, 'heat_rate'), 'sensor.fl');
    assert.equal(autoRole(dHass, station, 'heat_power'), 'sensor.kw');
    assert.equal(autoRole(dHass, station, 'heat_energy'), 'sensor.mwh');
    // the house side is never guessed: its sensors look just like the network's
    assert.equal(autoRole(dHass, station, 'house_flow'), null);
    const host: DeviceHost = { hass: () => dHass, building: () => ({ floors: [{ id: 'ud', furniture: [station] }] }), language: () => 'de' };
    type Card = { live?: string; status: { text: string }; main?: { text: string }; rows: { label: string; value: string }[]; cells?: { label: string; value: string }[] };
    let [card] = deviceCards(host) as Card[];
    assert.equal(card.live, '3,5 kW');
    assert.equal(card.status.text, 'liefert Wärme');
    // the heat is in the header already, so the card has no second big number
    assert.equal(card.main, undefined);
    // the two ends of the network stand under each other
    assert.deepEqual(card.rows.map(r => [r.label, r.value]), [
        ['Netz Vorlauf', '79,0 °C'],
        ['Netz Rücklauf', '67,6 °C'],
        ['Spreizung', '11,4 K'],
        ['Durchfluss', '0,108 m³/h'],
    ]);
    assert.deepEqual(card.cells?.map(c => [c.label, c.value]), [['Zählerstand', '3,309 MWh']]);
    // a meter whose datapoint carries no unit at all: still every digit it sent
    ds['sensor.mwh'] = st('3.309', io('mqtt.0.Heat.zaehlerstand_mwh', 'Fernwärme Zählerstand', 'value', { unit_of_measurement: 'kWh' }));
    [card] = deviceCards(host) as Card[];
    assert.deepEqual(card.cells?.map(c => c.value), ['3,309 kWh']);
    ds['sensor.mwh'] = st('3.309', io('mqtt.0.Heat.zaehlerstand_mwh', 'Fernwärme Zählerstand', 'value', { unit_of_measurement: 'MWh' }));
    // the house flow linked by hand shows up as a row of its own
    station.device_links = { house_flow: 'sensor.hz' };
    [card] = deviceCards(host) as Card[];
    assert.ok(card.rows.some(r => r.label === 'Haus Vorlauf' && r.value === '41,2 °C'));
    assert.ok(deviceWatched(host).includes('sensor.hz'));
    // no heat taken: the card stays, its live value says so
    ds['sensor.kw'] = st('0', ds['sensor.kw'].attributes);
    [card] = deviceCards(host) as Card[];
    assert.equal(card.status.text, 'keine Abnahme');
    // the badge over it carries the heat it takes and opens the card
    type Piece = { kind: string; furnitureId?: string; text?: string; active?: boolean; full?: boolean; entity?: string; card?: string; points?: number[][] };
    const scene = districtScene(host) as Piece[];
    const badge = scene.find(q => q.kind === 'marker')!;
    assert.equal(badge.furnitureId, 's');
    assert.equal(badge.card, 'devices:s');
    assert.equal(badge.text, '0,0 kW');
    assert.equal(badge.active, undefined);
    // it shows its state in its room and while it works, like the house's own badges
    assert.equal(badge.full, false);
    // a tap shows the datapoint behind the value: the heat it takes
    assert.equal(badge.entity, 'sensor.kw');
    ds['sensor.kw'] = st('3.5', ds['sensor.kw'].attributes);
    const hot = districtScene(host) as Piece[];
    assert.equal((hot.find(q => q.kind === 'marker') as Piece).text, '3,5 kW');
    assert.equal((hot.find(q => q.kind === 'marker') as Piece).active, true);
    // without the room corners there are no pipes, but the badge stays
    assert.equal(hot.filter(q => q.kind === 'line').length, 0);

    // with a floor the plan knows and a place in it, the pipes are worked out; a way laid by hand
    // replaces their middle
    station.x = 3.6;
    station.z = 5.6;
    const withRooms: DeviceHost = {
        ...host,
        building: () => ({
            floors: [{ id: 'ud', furniture: [station], rooms: [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] }] }],
        }),
    };
    const auto = (districtScene(withRooms) as Piece[]).filter(q => q.kind === 'line');
    assert.equal(auto.length, 2);
    assert.equal(auto[0].points!.length, 4);
    const laid: DeviceHost = {
        ...withRooms,
        building: () => ({
            floors: [{ id: 'ud', furniture: [station], rooms: [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] }] }],
            settings: { roof: { cables: [{ id: 'heat:s:flow', floor_id: 'ud', points: [[2, 2], [2, 4], [1, 5]] }] } },
        }) as never,
    };
    const drawn = (districtScene(laid) as Piece[]).filter(q => q.kind === 'line');
    // the flow now runs over the three points laid by hand - turned round, because the editor lays every way
    // from the station outwards while the flow runs into the house; the drop under the station stays, so six points
    assert.equal(drawn[0].points!.length, 6);
    assert.deepEqual(drawn[0].points!.slice(1, 4).map(q => [q[0], q[2]]), [[1, 5], [2, 4], [2, 2]]);
    assert.equal(drawn[1].points!.length, 4);
    // the return keeps its own way and its own order
    const back: DeviceHost = {
        ...laid,
        building: () => ({
            floors: [{ id: 'ud', furniture: [station], rooms: [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] }] }],
            settings: { roof: { cables: [{ id: 'heat:s:return', floor_id: 'ud', points: [[2, 2], [2, 4]] }] } },
        }) as never,
    };
    const two = (districtScene(back) as Piece[]).filter(q => q.kind === 'line');
    // behind the foot and the drop under the station
    assert.deepEqual(two[1].points!.slice(2, 4).map(q => [q[0], q[2]]), [[2, 2], [2, 4]]);
    // and the ends stay where they belong: at the house and at the station
    assert.deepEqual(drawn[0].points![0], auto[0].points![0]);
    assert.deepEqual(drawn[0].points!.at(-1), auto[0].points!.at(-1));

    // nothing linked at all: no card
    const bare: DeviceItem = { id: 'x', type: 'heat_transfer', device_links: { heat_flow: 'none', heat_return: 'none', heat_rate: 'none', heat_power: 'none', heat_energy: 'none' } };
    assert.equal(deviceCards({ ...host, building: () => ({ floors: [{ id: 'ud', furniture: [bare] }] }) }).length, 0);
});

test('district heating station: a branch to every radiator of the house, shown with its floor, laid by hand per radiator', () => {
    const states: Record<string, St> = {
        'sensor.fl': st('0.5', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
    };
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 3.6, z: 5.6, device_links: { heat_rate: 'sensor.fl' } };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    const radEg: DeviceItem = { id: 'r1', type: 'radiator', x: 0.5, z: 4.7, mount_y: 0.12 };
    const radOg: DeviceItem = { id: 'r2', type: 'radiator', x: 8.7, z: 5.9 };
    const radOg2: DeviceItem = { id: 'r3', type: 'radiator', x: 9.8, z: 2.1 };
    const building = (cables: { id: string; floor_id: string; points: [number, number][] }[]) =>
        ({
            floors: [
                { id: 'eg', rooms, furniture: [station, radEg] },
                { id: 'og', rooms, furniture: [radOg, radOg2] },
            ],
            settings: { roof: { cables } },
        }) as never;
    type Line = { kind: string; floorId: string; points: [number, number, number][]; views?: string; width?: number };
    const lines = (cables: { id: string; floor_id: string; points: [number, number][] }[]): Line[] =>
        (districtScene({ hass: () => ({ states }), building: () => building(cables), language: () => 'de', look: () => 'light' }) as Line[]).filter(
            p => p.kind === 'line',
        );
    const all = lines([]);
    // two pipes to the street, two per radiator, and the riser: two on the ground floor, two upstairs
    assert.equal(all.length, 2 + 3 * 2 + 2 * 2);
    const house = all.filter(l => l.views === 'floor');
    assert.equal(house.length, 10);
    assert.deepEqual(
        house.map(l => l.floorId),
        ['eg', 'eg', 'og', 'og', 'og', 'og', 'eg', 'eg', 'og', 'og'],
    );
    // the riser: up to the ceiling where the station stands (2.6 m without a height), out of the slab upstairs
    assert.equal(house[6].points[1][1], 2.6);
    assert.ok(house[8].points[0][1] < 0 && house[8].points[1][1] > 0);
    // the street's pipes are not bound to a floor view, the house's are thinner
    assert.ok(all.filter(l => !l.views).every(l => l.width === 2));
    assert.ok(house.every(l => l.width === 1.5));
    // every branch starts where the station stands, just over the floor of its own floor
    assert.ok(house.slice(0, 6).every(l => l.points[0][1] > 0 && l.points.at(-1)![1] > 0));
    assert.ok(Math.abs(house[2].points[0][0] - 3.6) < 0.07 && Math.abs(house[2].points[0][2] - 5.6) < 0.07);
    // laid by hand for one radiator: only its branch changes, and only on its floor
    const laid = lines([{ id: 'heat:s:rad:r2', floor_id: 'og', points: [[3.6, 7], [8.7, 7]] }]);
    const h2 = laid.filter(l => l.views === 'floor');
    assert.equal(h2[2].points.length, 5);
    assert.equal(h2[4].points.length, 3);
    assert.equal(lines([{ id: 'heat:s:rad:r2', floor_id: 'eg', points: [[3.6, 7], [8.7, 7]] }]).filter(l => l.views === 'floor')[2].points.length, 3);
});

test('district heating station: a riser shaft moves the riser, the trunk runs from the station to it', () => {
    const states: Record<string, St> = {
        'sensor.fl': st('0.5', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
    };
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 3.6, z: 5.6, device_links: { heat_rate: 'sensor.fl' } };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    const shaftEg: DeviceItem = { id: 'k1', type: 'media_shaft', x: 1.9, z: 0.5 };
    const shaftOg: DeviceItem = { id: 'k2', type: 'media_shaft', x: 2.5, z: 1.0 };
    const radEg: DeviceItem = { id: 'r1', type: 'radiator', x: 0.5, z: 4.7 };
    const radOg: DeviceItem = { id: 'r2', type: 'radiator', x: 8.7, z: 5.9 };
    const radDg: DeviceItem = { id: 'r3', type: 'radiator', x: 5.1, z: 5.9 };
    type Line = { kind: string; floorId: string; points: [number, number, number][]; views?: string };
    const lines = (floors: unknown[], cables: unknown[] = []): Line[] =>
        (districtScene({ hass: () => ({ states }), building: () => ({ floors, settings: { roof: { cables } } }) as never, language: () => 'de', look: () => 'light' }) as Line[]).filter(
            p => p.kind === 'line' && p.views === 'floor',
        );
    const near = (p: [number, number, number], x: number, z: number): boolean => Math.abs(p[0] - x) < 0.07 && Math.abs(p[2] - z) < 0.07;
    const house = lines([
        { id: 'eg', rooms, furniture: [station, shaftEg, radEg] },
        { id: 'og', rooms, furniture: [shaftOg, radOg] },
        { id: 'dg', rooms, furniture: [radDg] },
    ]);
    // three branches (6), the riser: ground floor (2), first floor up to its branches and past them (4), attic (2), the trunk (2)
    assert.equal(house.length, 16);
    // the ground floor's radiator still hangs on the station; upstairs the branch starts at that floor's shaft
    assert.ok(near(house[0].points[0], 3.6, 5.6));
    assert.ok(near(house[2].points[0], 2.5, 1.0));
    // the attic has no shaft of its own: the pipes come up over the lower shaft
    assert.ok(near(house[4].points[0], 2.5, 1.0));
    // the trunk runs from the station to the ground floor's shaft, just over the floor
    const trunk = house.filter(l => l.floorId === 'eg' && l.points.length === 3 && near(l.points[0], 3.6, 5.6) && near(l.points[2], 1.9, 0.5));
    assert.equal(trunk.length, 1);
    assert.equal(trunk[0].points[1][1], trunk[0].points[2][1]);
    // the riser's pieces stand at the shafts, the ground floor's up to the ceiling
    const risers = house.filter(l => l.points.length === 2);
    assert.equal(risers.length, 8);
    assert.ok(risers.filter(l => l.floorId === 'eg').every(l => near(l.points[0], 1.9, 0.5) && Math.max(l.points[0][1], l.points[1][1]) === 2.6));
    assert.ok(risers.filter(l => l.floorId === 'og').every(l => near(l.points[0], 2.5, 1.0)));
    // the attic is served beyond the first floor: there the riser runs on, in two pieces - up to the branches, and past them to the ceiling
    const og = risers.filter(l => l.floorId === 'og').map(l => Math.max(l.points[0][1], l.points[1][1]));
    assert.deepEqual([...new Set(og)].sort(), [0.03, 2.6]);
    assert.ok(risers.filter(l => l.floorId === 'dg').every(l => Math.max(l.points[0][1], l.points[1][1]) < 0.1));
    // a floor without a radiator between two served ones gets the riser running through as well
    const through = lines([
        { id: 'eg', rooms, furniture: [station, radEg] },
        { id: 'og', rooms, furniture: [] },
        { id: 'dg', rooms, furniture: [radDg] },
    ]);
    assert.equal(through.filter(l => l.floorId === 'og').length, 4);
    assert.ok(through.filter(l => l.floorId === 'og').every(l => l.points.length === 2));
    assert.equal(through.filter(l => l.floorId === 'og' && Math.max(l.points[0][1], l.points[1][1]) === 2.6).length, 2);
    // the trunk laid by hand: its points in the middle, only on the station's floor
    const laid = lines(
        [
            { id: 'eg', rooms, furniture: [station, shaftEg, radEg] },
            { id: 'og', rooms, furniture: [radOg] },
        ],
        [{ id: 'heat:s:riser', floor_id: 'eg', points: [[3.6, 0.5]] }],
    );
    assert.ok(laid.some(l => l.points.length === 4 && near(l.points[2], 3.6, 0.5)));
    // without a shaft nothing changes: no trunk, the riser where the station stands
    const plain = lines([
        { id: 'eg', rooms, furniture: [station, radEg] },
        { id: 'og', rooms, furniture: [radOg] },
    ]);
    assert.equal(plain.length, 8);
    assert.ok(plain.filter(l => l.points.length === 2).every(l => near(l.points[0], 3.6, 5.6)));
});

test('a service shaft: its media as checks in the editor, the heating the default, the plan keeps the rest', () => {
    const shaft: DeviceItem = { id: 'k', type: 'media_shaft', x: 1.9, z: 0.5 };
    const building = { floors: [{ id: 'eg', furniture: [shaft] }] };
    const host: DeviceHost = {
        hass: () => ({ states: {} }),
        building: () => building as never,
        language: () => 'de',
        updateBuilding: mutate => mutate(building as never),
    };
    type Field = { kind: string; label?: string; text?: string; value?: boolean; set?: (v: boolean) => void };
    let fields = shaftFields(host, shaft) as Field[];
    assert.deepEqual(
        fields.map(f => f.kind),
        ['heading', 'check', 'check', 'check', 'check', 'text'],
    );
    assert.deepEqual(
        fields.filter(f => f.kind === 'check').map(f => [f.label, f.value]),
        [
            ['Heizung (Vorlauf und Rücklauf)', true],
            ['Strom', false],
            ['Wasser', false],
            ['Daten / Netzwerk', false],
        ],
    );
    assert.ok(fields[5].text!.startsWith('Heute führt nur die Heizung'));
    // electricity on: kept in the plan; the heating off: the shaft carries electricity alone
    fields[2].set!(true);
    assert.deepEqual(shaft.shaft_media, ['heat', 'power']);
    fields = shaftFields(host, shaft) as Field[];
    fields[1].set!(false);
    assert.deepEqual(shaft.shaft_media, ['power']);
    // back to the heating alone: the field goes, the default says it
    fields = shaftFields(host, shaft) as Field[];
    fields[2].set!(false);
    fields = shaftFields(host, shaft) as Field[];
    fields[1].set!(true);
    assert.equal(shaft.shaft_media, undefined);
    // a shaft without the heating is no riser: the pipes go up where the station stands
    const states: Record<string, St> = {};
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 3.6, z: 5.6 };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    const rad: DeviceItem = { id: 'r2', type: 'radiator', x: 8.7, z: 5.9 };
    const scene = (media: string[]): { kind: string; points: [number, number, number][]; views?: string }[] =>
        (districtScene({
            hass: () => ({ states }),
            building: () => ({ floors: [{ id: 'eg', rooms, furniture: [station, { ...shaft, shaft_media: media }] }, { id: 'og', rooms, furniture: [rad] }], settings: { roof: { cables: [] } } }) as never,
            language: () => 'de',
            look: () => 'light',
        }) as { kind: string; points: [number, number, number][]; views?: string }[]).filter(p => p.kind === 'line' && p.views === 'floor');
    const risersOf = (media: string[]) => scene(media).filter(l => l.points.length === 2);
    assert.ok(risersOf(['power']).every(l => Math.abs(l.points[0][0] - 3.6) < 0.07));
    assert.ok(risersOf(['power', 'heat']).every(l => Math.abs(l.points[0][0] - 1.9) < 0.07));
});

test('the pipes to a radiator that does not heat rest; the riser runs only towards floors where one heats', () => {
    const states: Record<string, St> = {
        'sensor.fl': st('0.5', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
        // a wall thermostat as the radiator's datapoint, its valve a datapoint of its own
        'sensor.wall_a': st('21', io('hmip.0.devices.A.channels.1.actualTemperature', 'Wandthermostat', 'value.temperature')),
        'sensor.valve_a': st('0', io('hmip.0.devices.A.channels.1.valvePosition', 'Ventil', 'value', { unit_of_measurement: '%' })),
        'sensor.wall_b': st('19', io('hmip.0.devices.B.channels.1.actualTemperature', 'Wandthermostat', 'value.temperature')),
        // a valve barely open: water runs, even where the card would not yet say "heating"
        'sensor.valve_b': st('3', io('hmip.0.devices.B.channels.1.valvePosition', 'Ventil', 'value', { unit_of_measurement: '%' })),
        // a climate entity that says it heats, and one switched off
        'climate.c': { state: 'heat', attributes: { hvac_action: 'heating', temperature: 22, current_temperature: 20 } },
        'climate.d': { state: 'off', attributes: { temperature: 22, current_temperature: 20 } },
    };
    const hass = { states };
    const radA: DeviceItem = { id: 'ra', type: 'radiator', x: 0.5, z: 4.7, entity: 'sensor.wall_a', device_links: { valve: 'sensor.valve_a' } };
    const radB: DeviceItem = { id: 'rb', type: 'radiator', x: 8.7, z: 5.9, entity: 'sensor.wall_b', device_links: { valve: 'sensor.valve_b' } };
    const radC: DeviceItem = { id: 'rc', type: 'radiator', x: 5.1, z: 5.9, entity: 'climate.c' };
    const radD: DeviceItem = { id: 'rd', type: 'radiator', x: 2.1, z: 2.0, entity: 'climate.d' };
    const radNone: DeviceItem = { id: 'rn', type: 'radiator', x: 1.0, z: 1.0 };
    assert.equal(radiatorHeats(hass, radA), false, 'valve shut');
    assert.equal(radiatorHeats(hass, radB), true, 'valve open, if only a little');
    assert.equal(radiatorHeats(hass, radC), true, 'hvac action');
    assert.equal(radiatorHeats(hass, radD), false, 'switched off');
    assert.equal(radiatorHeats(hass, radNone), null, 'nothing to tell');
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 3.6, z: 5.6, device_links: { heat_rate: 'sensor.fl' } };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    type Line = { kind: string; floorId: string; points: [number, number, number][]; flow: number; views?: string };
    const lines = (floors: unknown[]): Line[] =>
        (districtScene({ hass: () => hass, building: () => ({ floors, settings: { roof: { cables: [] } } }) as never, language: () => 'de', look: () => 'light' }) as Line[]).filter(
            l => l.kind === 'line' && l.views === 'floor',
        );
    // ground floor: A shut, D off; first floor: B open; attic: C heating
    const house = lines([
        { id: 'eg', rooms, furniture: [station, radA, radD] },
        { id: 'og', rooms, furniture: [radB] },
        { id: 'dg', rooms, furniture: [radC] },
    ]);
    const branches = house.filter(l => l.points.length === 3);
    assert.equal(branches.length, 8);
    assert.ok(branches.filter(l => l.floorId === 'eg').every(l => l.flow === 0), 'nothing runs to A and D');
    assert.ok(branches.filter(l => l.floorId !== 'eg').every(l => l.flow > 0), 'B and C are fed');
    // the riser runs on every floor: upstairs someone heats
    const risers = house.filter(l => l.points.length === 2);
    assert.ok(risers.every(l => l.flow > 0));
    // the attic's radiator off: the first floor's piece up to its branches still runs (B heats), the one past them rests
    const atticOffFloors = [
        { id: 'eg', rooms, furniture: [station, radA, radD] },
        { id: 'og', rooms, furniture: [radB] },
        { id: 'dg', rooms, furniture: [{ ...radC, entity: 'climate.d' }] },
    ];
    const atticOff = lines(atticOffFloors).filter(l => l.points.length === 2 && l.floorId === 'og');
    assert.equal(atticOff.length, 4);
    assert.ok(atticOff.filter(l => Math.max(l.points[0][1], l.points[1][1]) < 0.1).every(l => l.flow > 0));
    assert.ok(atticOff.filter(l => Math.max(l.points[0][1], l.points[1][1]) > 1).every(l => l.flow === 0));
    assert.ok(lines(atticOffFloors).filter(l => l.floorId === 'dg').every(l => l.flow === 0));
    // only the ground floor's radiators, none of them heating: the riser rests too
    const cold = lines([
        { id: 'eg', rooms, furniture: [station, radA, radD] },
        { id: 'og', rooms, furniture: [{ ...radB, device_links: { valve: 'sensor.valve_a' } }] },
    ]);
    assert.ok(cold.every(l => l.flow === 0));
    // a radiator without a datapoint to tell is fed as before
    const unknown = lines([{ id: 'eg', rooms, furniture: [station, radNone] }]);
    assert.ok(unknown.filter(l => l.points.length === 3).every(l => l.flow > 0));
});

test('a service shaft shows its pipes before a radiator hangs upstairs: trunk and riser stand, nothing flows yet', () => {
    const states: Record<string, St> = {
        'sensor.fl': st('0.5', io('mqtt.0.Heat.durchfluss_m3h', 'Fernwärme Durchfluss', 'value', { unit_of_measurement: 'm³/h' })),
    };
    const station: DeviceItem = { id: 's', type: 'heat_transfer', x: 3.6, z: 5.6, device_links: { heat_rate: 'sensor.fl' } };
    const rooms = [{ id: 'r', points: [[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][] }];
    type Line = { kind: string; floorId: string; points: [number, number, number][]; flow: number; views?: string };
    const lines = (floors: unknown[]): Line[] =>
        (districtScene({ hass: () => ({ states }), building: () => ({ floors, settings: { roof: { cables: [] } } }) as never, language: () => 'de', look: () => 'light' }) as Line[]).filter(
            l => l.kind === 'line' && l.views === 'floor',
        );
    // a shaft on the ground floor, one upstairs, no radiator anywhere
    const house = lines([
        { id: 'eg', rooms, furniture: [station, { id: 'k1', type: 'media_shaft', x: 1.9, z: 0.5 }] },
        { id: 'og', rooms, furniture: [{ id: 'k2', type: 'media_shaft', x: 2.5, z: 1.0 }] },
    ]);
    // the trunk (2), the riser on the ground floor (2) and upstairs out of the slab (2)
    assert.equal(house.length, 6);
    assert.ok(house.every(l => l.flow === 0), 'nothing heats, nothing flows');
    assert.equal(house.filter(l => l.floorId === 'og').length, 2);
    // a shaft on the ground floor alone: the trunk and the riser up to the ceiling
    const alone = lines([{ id: 'eg', rooms, furniture: [station, { id: 'k1', type: 'media_shaft', x: 1.9, z: 0.5 }] }]);
    assert.equal(alone.length, 4);
    // a shaft without the heating draws nothing of this
    assert.equal(lines([{ id: 'eg', rooms, furniture: [station, { id: 'k1', type: 'media_shaft', x: 1.9, z: 0.5, shaft_media: ['power'] }] }]).length, 0);
});
