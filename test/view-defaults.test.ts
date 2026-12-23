import assert from 'node:assert/strict';
import test from 'node:test';
import type { FileAccess, IoAccess } from '../frontend/model';
import { Store } from '../frontend/store';
import {
    VIEW_KEYS,
    appliedKey,
    applyViewDefaults,
    currentPrefs,
    readViewDefaults,
    type PrefStorage,
} from '../frontend/vendor-ext/view-defaults';

function storage(values: Record<string, string> = {}): PrefStorage & { map: Map<string, string> } {
    const map = new Map(Object.entries(values));
    return {
        map,
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => void map.set(key, value),
        removeItem: key => void map.delete(key),
    };
}

test('the display of a browser: every key, null where it set nothing', () => {
    const prefs = currentPrefs(storage({ 'home3d.roombar': 'all', 'home3d.walls': 'cut', 'home3d.plan': 'main' }));
    assert.deepEqual(Object.keys(prefs), [...VIEW_KEYS]);
    assert.equal(prefs.roombar, 'all');
    assert.equal(prefs.walls, 'cut');
    assert.equal(prefs.theme, null);
    // the plan last shown is no part of the display
    assert.ok(!('plan' in prefs));
});

test('a saved display is read with known keys only', () => {
    assert.equal(readViewDefaults(null), undefined);
    assert.equal(readViewDefaults({ stamp: 'x', prefs: { roombar: 'all' } }), undefined);
    assert.equal(readViewDefaults({ stamp: 1, prefs: { plan: 'main' } }), undefined);
    assert.deepEqual(readViewDefaults({ stamp: 5.4, prefs: { roombar: 'all', theme: null, plan: 'x', walls: 3, heat: 'y'.repeat(41) } }), {
        stamp: 5,
        prefs: { roombar: 'all', theme: null },
    });
});

test('every browser takes a saved display over once, per project; again only when forced or saved anew', () => {
    const defaults = { stamp: 100, prefs: { roombar: 'all', walls: null, theme: 'cozy' } };
    const s = storage({ 'home3d.walls': 'cut', 'home3d.roombar': 'off', 'home3d.quality': 'low' });
    assert.equal(applyViewDefaults(defaults, 'default', s), true);
    assert.equal(s.map.get('home3d.roombar'), 'all');
    assert.equal(s.map.get('home3d.theme'), 'cozy');
    assert.ok(!s.map.has('home3d.walls'));
    // a key the display does not name stays as this browser set it
    assert.equal(s.map.get('home3d.quality'), 'low');
    assert.equal(s.map.get(appliedKey('default')), '100');
    // changed here afterwards: kept on the next start
    s.setItem('home3d.roombar', 'rooms');
    assert.equal(applyViewDefaults(defaults, 'default', s), false);
    assert.equal(s.map.get('home3d.roombar'), 'rooms');
    // "Standard des Hauses", or saved anew
    assert.equal(applyViewDefaults(defaults, 'default', s, true), true);
    assert.equal(s.map.get('home3d.roombar'), 'all');
    s.setItem('home3d.roombar', 'rooms');
    assert.equal(applyViewDefaults({ ...defaults, stamp: 200 }, 'default', s), true);
    assert.equal(s.map.get('home3d.roombar'), 'all');
    // another project notes its own
    assert.equal(applyViewDefaults(defaults, 'boat', s), true);
    assert.equal(applyViewDefaults(undefined, 'default', s), false);
    // storage that refuses: nothing happens
    const broken: PrefStorage = {
        getItem: () => {
            throw new Error('blocked');
        },
        setItem: () => undefined,
        removeItem: () => undefined,
    };
    assert.equal(applyViewDefaults(defaults, 'default', broken), false);
});

function memoryFiles(): FileAccess {
    const files = new Map<string, string>();
    return {
        readText: async name => files.get(name) ?? null,
        writeText: async (name, text) => void files.set(name, text),
        readDataUrl: async () => null,
        writeBinary: async () => undefined,
        remove: async name => void files.delete(name),
    };
}
async function store(): Promise<Store> {
    const io: IoAccess = {
        getObjects: async () => ({}),
        stateObjects: async () => ({}),
        rooms: async () => ({}),
        getState: async () => null,
        setState: async () => undefined,
    };
    const s = new Store(io, memoryFiles());
    await s.load();
    return s;
}

test('the store keeps the display for every browser, in a backup too; read-only refuses it', async () => {
    const s = await store();
    assert.deepEqual(await s.call({ type: 'home3d/view/defaults' }), { defaults: null });
    const r = (await s.call({ type: 'home3d/view/defaults/save', prefs: { roombar: 'all', theme: null, plan: 'x' } })) as {
        defaults: { stamp: number; prefs: Record<string, string | null> };
    };
    assert.deepEqual(r.defaults.prefs, { roombar: 'all', theme: null });
    assert.ok(r.defaults.stamp > 0);
    assert.deepEqual(s.data.view_defaults, r.defaults);
    assert.deepEqual(await s.call({ type: 'home3d/view/defaults' }), { defaults: r.defaults });
    // a backup carries it in its settings; imported as a project, it is taken over
    const backup = (await s.call({ type: 'home3d/backup/export' })) as { settings: { view_defaults: unknown } };
    assert.deepEqual(backup.settings.view_defaults, r.defaults);
    const other = await store();
    await other.call({ type: 'home3d/backup/import', ...backup });
    assert.deepEqual(other.data.view_defaults, r.defaults);
    s.readOnly = true;
    await assert.rejects(s.call({ type: 'home3d/view/defaults/save', prefs: { roombar: 'off' } }), /Nur ansehen/);
});
