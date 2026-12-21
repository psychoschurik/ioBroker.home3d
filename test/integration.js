'use strict';
// The adapter's process in a real js-controller (`npm run test:integration`, after a build): it starts, reads a
// project written while it runs, counts, follows the datapoints and the project file, tells which notes are due, and
// removes only its own objects.
const assert = require('node:assert/strict');
const path = require('node:path');
const { tests } = require('@iobroker/testing');

const NS = 'home3d.0';
const square = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
];
const floor = (id, name, contact, lamp) => ({
    id,
    name,
    elevation: 0,
    height: 2.6,
    rooms: [{ id: `room_${id}`, name: `Raum ${name}`, area_id: null, points: square }],
    openings: [
        { id: `w_${id}`, room_id: `room_${id}`, edge: 0, offset: 1, width: 1, height: 1.2, sill: 0.9, type: 'window', contact },
    ],
    furniture: [{ id: `f_${id}`, type: 'lamp_ceiling', x: 1, z: 1, rotation: 0, w: 0.4, d: 0.4, h: 0.2, entity: lamp }],
    placements: [],
});
const project = floors =>
    JSON.stringify({
        version: 2,
        locate_plan: 'main',
        images: {},
        plans: {
            main: { id: 'main', name: null, revision: 1, building: { version: 1, presence: [], settings: {}, floors } },
        },
        mappings: [
            { entity_id: 'binary_sensor.eg', state: '0_userdata.0.window_eg', name: 'Fenster', attributes: { device_class: 'window' } },
            { entity_id: 'binary_sensor.og', state: '0_userdata.0.window_og', name: 'Fenster', attributes: { device_class: 'window' } },
            { entity_id: 'light.eg', state: '0_userdata.0.light_eg', name: 'Lampe' },
            { entity_id: 'switch.og', state: '0_userdata.0.relay_og', name: 'Relais' },
        ],
    });
const EG = floor('eg', 'EG', 'binary_sensor.eg', 'light.eg');
const OG = floor('og', 'OG', 'binary_sensor.og', 'switch.og');

tests.integration(path.join(__dirname, '..'), {
    allowedExitCodes: [11],
    defineAdditionalTests({ suite }) {
        suite('counts', getHarness => {
            let harness;
            const value = async id => (await harness.states.getStateAsync(`${NS}.${id}`))?.val;
            const object = id => harness.objects.getObjectAsync(`${NS}.${id}`);
            /** Waits until the check holds; its last error otherwise. */
            const until = async check => {
                const end = Date.now() + 15000;
                for (;;) {
                    try {
                        return await check();
                    } catch (e) {
                        if (Date.now() > end) {
                            throw e;
                        }
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            };
            const set = (id, val) => harness.states.setStateAsync(`0_userdata.0.${id}`, { val, ack: true });
            const write = text => harness.objects.writeFileAsync(NS, 'default/data.json', text);

            before(async function () {
                this.timeout(60000);
                harness = getHarness();
                for (const id of ['window_eg', 'window_og', 'light_eg', 'relay_og']) {
                    await harness.objects.setObjectAsync(`0_userdata.0.${id}`, {
                        type: 'state',
                        common: { name: id, type: 'boolean', role: 'state', read: true, write: true },
                        native: {},
                    });
                    await set(id, false);
                }
                // no project yet: the process waits for the page to write one
                await harness.startAdapterAndWait();
            });

            it('counts a project written while it runs', async function () {
                this.timeout(30000);
                await set('window_eg', true);
                await write(project([EG, OG]));
                await until(async () => {
                    assert.equal(await value('counts.default.open'), 1);
                    assert.equal(await value('counts.default.main.eg.open'), 1);
                    assert.equal(await value('counts.default.main.eg.openNames'), 'Raum EG Fenster');
                    assert.equal(await value('counts.default.main.og.open'), 0);
                    assert.equal(await value('counts.default.main.og.lightsOn'), 0);
                });
                assert.equal((await object('counts')).type, 'folder');
                assert.equal((await object('counts.default.main.eg')).common.name, 'EG');
                assert.equal((await object('counts.default.open')).common.write, false);
            });

            it('follows the datapoints', async function () {
                this.timeout(30000);
                await set('window_eg', false);
                await set('light_eg', true);
                await set('relay_og', true);
                await until(async () => {
                    assert.equal(await value('counts.default.open'), 0);
                    assert.equal(await value('counts.default.openNames'), '');
                    assert.equal(await value('counts.default.lightsOn'), 2);
                    assert.equal(await value('counts.default.main.og.lightsOnNames'), 'Raum OG Relais');
                });
            });

            it('keeps everything when the file is broken, and history settings when it is saved', async function () {
                this.timeout(30000);
                const id = `${NS}.counts.default.open`;
                const obj = await harness.objects.getObjectAsync(id);
                obj.common.custom = { 'history.0': { enabled: true } };
                await harness.objects.setObjectAsync(id, obj);
                await write('{"version": 2, "plans":');
                await new Promise(resolve => setTimeout(resolve, 2500));
                assert.equal(await value('counts.default.lightsOn'), 2);
                assert.ok(await object('counts.default.main.og'));
                await write(project([{ ...EG, name: 'Erdgeschoss' }, OG]));
                await until(async () =>
                    assert.equal((await object('counts.default.main.eg')).common.name, 'Erdgeschoss'),
                );
                assert.deepEqual((await object('counts.default.open')).common.custom, { 'history.0': { enabled: true } });
            });

            it('tells which notes are due, and forgets them once they are done', async function () {
                this.timeout(30000);
                const note = (id, data) => ({ id, type: 'note', x: 1, z: 1, rotation: 0, w: 0.3, d: 0.3, h: 0.03, note: data });
                assert.equal(await value('notes.default.due'), 0);
                const later = note('n2', { text: 'Anode', due: '2999-01-01' });
                await write(
                    project([{ ...EG, furniture: [...EG.furniture, note('n1', { text: 'Filter', due: '2020-01-01' }), later] }, OG]),
                );
                await until(async () => {
                    assert.equal(await value('notes.default.due'), 1);
                    assert.equal(await value('notes.default.dueNames'), 'Filter (Raum EG)');
                    assert.equal(await value('notes.default.nextDate'), '2999-01-01');
                    assert.equal(await value('notes.default.nextName'), 'Anode (Raum EG)');
                });
                assert.equal((await object('notes.default.due')).common.write, false);
                await write(
                    project([{ ...EG, furniture: [...EG.furniture, note('n1', { text: 'Filter', due: null }), later] }, OG]),
                );
                await until(async () => {
                    assert.equal(await value('notes.default.due'), 0);
                    assert.equal(await value('notes.default.dueNames'), '');
                });
            });

            it('removes a floor that is gone, and nothing outside of its folders', async function () {
                this.timeout(30000);
                await write(project([EG]));
                await until(async () => {
                    assert.equal(await object('counts.default.main.og'), null);
                    assert.equal(await object('counts.default.main.og.open'), null);
                    assert.equal(await value('counts.default.lightsOn'), 1);
                });
                assert.ok(await object('counts.default.main.eg.open'));
                assert.ok(await object('show'));
                assert.ok(await object('announce'));
                assert.equal(harness.isAdapterRunning(), true);
            });
        });
    },
});
