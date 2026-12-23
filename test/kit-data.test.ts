import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    buildKitItem,
    cleanRecipe,
    freeKitId,
    kitIdOf,
    kitPack,
    kitType,
    newRecipe,
    readKit,
    sameRecipe,
    switchKind,
    switchLight,
    KIT_KINDS,
    KIT_LIGHTS,
    type KitItem,
} from '../frontend/vendor-ext/kit-data';
import type { FileAccess, IoAccess } from '../frontend/model';
import { Store, empty } from '../frontend/store';

const root = join(__dirname, '..');

/** The fields the 3D view's pack format knows (src-www/src/packs.ts). */
function fields(name: string): Set<string> {
    const src = readFileSync(join(root, 'src-www/src/packs.ts'), 'utf8');
    const from = src.slice(src.indexOf(`export interface ${name} {`));
    return new Set([...from.slice(0, from.indexOf('\n}')).matchAll(/^ {2}(\w+)\??:/gm)].map(m => m[1]));
}

/** Every part inside the piece's box, in the fields the 3D view draws. */
function inside(item: KitItem): void {
    const part = fields('PackPart');
    const own = fields('PackItem');
    for (const k of Object.keys(item)) {
        assert.ok(own.has(k) || k === 'recipe', `item field ${k}`);
    }
    assert.ok(item.parts.length > 0, item.id);
    for (const p of item.parts) {
        for (const k of Object.keys(p)) {
            assert.ok(part.has(k), `part field ${k}`);
        }
        const e = 1e-3;
        assert.ok(Math.abs(p.x) + p.w / 2 <= 0.5 + e, `${item.id} x ${JSON.stringify(p)}`);
        assert.ok(Math.abs(p.z) + p.d / 2 <= 0.5 + e, `${item.id} z ${JSON.stringify(p)}`);
        assert.ok(p.y >= 0 && p.y + p.h <= 1 + e, `${item.id} y ${JSON.stringify(p)}`);
        assert.ok(p.w > 0 && p.d > 0 && p.h > 0, `${item.id} size ${JSON.stringify(p)}`);
    }
}

test('every kind and every choice builds parts inside the piece', () => {
    for (const kind of KIT_KINDS) {
        const r = newRecipe(kind);
        inside(buildKitItem(kind, r));
        for (const w of [5, 400]) {
            for (const h of [2, 300]) {
                inside(buildKitItem(kind, { ...r, w, d: w / 2, h, doors: 6, drawers: 6, boards: 12 }));
            }
        }
    }
    for (const light of KIT_LIGHTS) {
        inside(buildKitItem('l', switchLight(newRecipe('lamp'), light)));
    }
    for (const base of ['none', 'plinth', 'legs'] as const) {
        for (const handle of ['bar', 'knob', 'none'] as const) {
            inside(buildKitItem('c', { ...newRecipe('cabinet'), base, handle }));
            inside(buildKitItem('s', { ...newRecipe('shelf'), base, back: handle === 'bar' }));
        }
    }
    for (const top of ['rect', 'round'] as const) {
        for (const stand of ['legs', 'column'] as const) {
            inside(buildKitItem('t', { ...newRecipe('table'), top, stand }));
        }
    }
});

test('a cabinet: its doors over its drawers, a handle each, metres from centimetres', () => {
    const item = buildKitItem('sideboard', {
        ...newRecipe('cabinet', 'Sideboard'),
        w: 180,
        d: 45,
        h: 85,
        doors: 3,
        drawers: 2,
        handle: 'knob',
        base: 'legs',
        front: '#7a4b2a',
    });
    assert.deepEqual(item.size, [1.8, 0.45, 0.85]);
    assert.deepEqual(item.name, { de: 'Sideboard', en: 'Sideboard' });
    assert.equal(item.surface, true);
    assert.equal(item.parts.filter(p => p.color === '#7a4b2a').length, 5);
    const knobs = item.parts.filter(p => p.shape === 'cyl' && p.axis === 'z');
    assert.equal(knobs.length, 5);
    // the knobs reach the front, the fronts stand behind them
    assert.ok(knobs.every(k => Math.abs(k.z + k.d / 2 - 0.5) < 1e-3));
    assert.equal(item.parts.filter(p => p.color === 'metal' && p.shape === 'box').length, 4);
    // the drawers below the doors
    const fronts = item.parts.filter(p => p.color === '#7a4b2a');
    const drawers = fronts.filter(p => p.w > 0.9);
    const doors = fronts.filter(p => p.w < 0.5);
    assert.equal(drawers.length, 2);
    assert.equal(doors.length, 3);
    assert.ok(Math.max(...drawers.map(p => p.y + p.h)) <= Math.min(...doors.map(p => p.y)) + 1e-3);
    // without fronts: no handles
    const open = buildKitItem('o', { ...newRecipe('cabinet'), doors: 0, drawers: 0 });
    assert.ok(open.parts.every(p => p.color !== 'metal' || p.h < 0.3));
});

test('lamps glow and hang or stand as they are, a device has its screen', () => {
    const floor = buildKitItem('f', newRecipe('lamp'));
    assert.equal(floor.light, 'floor');
    assert.equal(floor.mount, undefined);
    assert.ok(floor.parts.some(p => p.glow));
    assert.equal(buildKitItem('t', switchLight(newRecipe('lamp'), 'table')).mount, 'surface');
    const pendant = buildKitItem('p', switchLight(newRecipe('lamp'), 'pendant'));
    assert.equal(pendant.mount, 'ceiling');
    assert.deepEqual(pendant.size, [0.4, 0.4, 0.6]);
    const wall = buildKitItem('w', switchLight(newRecipe('lamp'), 'wall'));
    assert.equal(wall.mount, 'wall');
    assert.equal(wall.wall_y, 1.6);
    const tv = buildKitItem('tv', { ...newRecipe('device'), wall: true });
    assert.equal(tv.mount, 'wall');
    assert.equal(tv.electric, true);
    assert.equal(tv.group, 'media');
    assert.equal(tv.parts.filter(p => p.screen).length, 1);
    const box = buildKitItem('b', { ...newRecipe('device'), screen: false });
    assert.equal(box.group, 'appliance');
    assert.ok(box.parts.every(p => !p.screen));
});

test('recipes: anything is cleaned, a kind switched keeps name and colours, IDs from the name', () => {
    const r = cleanRecipe({ kind: 'x', w: 9999, d: -3, h: 'a', doors: 2.6, name: '  Mein   Schrank  ', body: 'red', front: '#ABCDEF' });
    assert.equal(r.kind, 'cabinet');
    assert.equal(r.w, 400);
    assert.equal(r.d, 2);
    assert.equal(r.h, 80);
    assert.equal(r.doors, 3);
    assert.equal(r.name, 'Mein Schrank');
    assert.equal(r.body, 'white');
    assert.equal(r.front, '#abcdef');
    assert.deepEqual(cleanRecipe(null), newRecipe('cabinet'));
    const s = switchKind({ ...newRecipe('cabinet', 'Eiche'), front: 'dark' }, 'shelf');
    assert.equal(s.kind, 'shelf');
    assert.equal(s.name, 'Eiche');
    assert.equal(s.front, 'dark');
    assert.equal(s.h, 180);
    assert.equal(freeKitId(newRecipe('table', 'Esstisch Küche'), []), 'esstisch_kueche');
    assert.equal(freeKitId(newRecipe('table', 'Esstisch Küche'), ['esstisch_kueche']), 'esstisch_kueche_2');
    assert.equal(freeKitId(newRecipe('lamp', '***'), ['lamp', 'lamp_2']), 'lamp_3');
    assert.equal(kitType('a'), 'pack:home3d.own:a');
    assert.equal(kitIdOf('pack:home3d.own:a'), 'a');
    assert.equal(kitIdOf('pack:home3d.living:a'), null);
    assert.deepEqual(Object.keys(readKit({ ok: newRecipe('shelf'), 'Bad Id': {}, __proto__x: 1, x: 'no' })), ['ok']);
    assert.deepEqual(readKit([1]), {});
    assert.ok(sameRecipe({ ...newRecipe('shelf'), w: 80.2 }, newRecipe('shelf')));
    assert.equal(kitPack({}, 'Eigene', k => k), null);
    const pack = kitPack({ a: newRecipe('lamp') }, 'Eigene Möbel', k => (k === 'lamp' ? 'Leuchte' : k));
    assert.equal(pack?.id, 'home3d.own');
    assert.deepEqual(pack?.items[0].name, { de: 'Leuchte', en: 'Leuchte' });
});

function memoryFiles(): FileAccess & { files: Map<string, Uint8Array> } {
    const files = new Map<string, Uint8Array>();
    return {
        files,
        readText: async name => (files.has(name) ? new TextDecoder().decode(files.get(name)) : null),
        writeText: async (name, text) => {
            files.set(name, new TextEncoder().encode(text));
        },
        readDataUrl: async () => null,
        writeBinary: async (name, bytes) => {
            files.set(name, bytes);
        },
        remove: async name => {
            files.delete(name);
        },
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
// the furniture that comes with the page is fetched; here there is none
globalThis.fetch = (async () => ({ ok: true, json: async () => ({ format: 1, packs: [] }) })) as unknown as typeof fetch;

test('the store keeps the pieces, serves them as a pack, refuses to delete one in a plan', async () => {
    const s = await store();
    const before = (await s.call({ type: 'home3d/packs/list' })) as { packs: { id: string }[] };
    assert.ok(!before.packs.some(p => p.id === 'home3d.own'));
    const r = (await s.call({ type: 'home3d/kit/save', id: null, recipe: { ...newRecipe('shelf', 'Bücherwand'), w: 9999 } })) as {
        id: string;
        type: string;
    };
    assert.deepEqual(r, { id: 'buecherwand', type: 'pack:home3d.own:buecherwand' });
    assert.equal(s.data.kit?.buecherwand.w, 400);
    const list = (await s.call({ type: 'home3d/packs/list' })) as { packs: { id: string; items: KitItem[] }[] };
    const own = list.packs.find(p => p.id === 'home3d.own');
    assert.equal(own?.items[0].id, 'buecherwand');
    assert.equal(own?.items[0].recipe.w, 400);
    // changed: the same ID
    const again = (await s.call({ type: 'home3d/kit/save', id: 'buecherwand', recipe: newRecipe('shelf', 'Andere') })) as { id: string };
    assert.equal(again.id, 'buecherwand');
    assert.equal(s.data.kit?.buecherwand.name, 'Andere');
    // in a plan (or in the trash): kept
    const b = empty();
    b.floors = [{ id: 'eg', name: 'EG', rooms: [], openings: [], placements: [], furniture: [{ id: 'f', type: r.type, x: 0, z: 0 }] }] as never;
    await s.call({ type: 'home3d/building/save', base_revision: 0, building: b });
    await assert.rejects(s.call({ type: 'home3d/kit/delete', id: 'buecherwand' }), /Grundriss/);
    await s.call({ type: 'home3d/building/save', base_revision: 1, building: empty() });
    await s.call({ type: 'home3d/kit/delete', id: 'buecherwand' });
    assert.deepEqual(s.data.kit, {});
    await assert.rejects(s.call({ type: 'home3d/kit/delete', id: 'buecherwand' }), /nicht vorhanden/);
    s.readOnly = true;
    await assert.rejects(s.call({ type: 'home3d/kit/save', recipe: newRecipe('lamp') }), /Nur ansehen/);
});

test('a plan file carries the pieces it uses; one of the same ID but another recipe is renamed', async () => {
    const s = await store();
    await s.call({ type: 'home3d/kit/save', recipe: newRecipe('table', 'Esstisch') });
    await s.call({ type: 'home3d/kit/save', recipe: newRecipe('lamp', 'Unbenutzt') });
    const b = empty();
    b.floors = [
        { id: 'eg', name: 'EG', rooms: [], openings: [], placements: [], furniture: [{ id: 'f', type: kitType('esstisch'), x: 0, z: 0 }] },
    ] as never;
    await s.call({ type: 'home3d/building/save', base_revision: 0, building: b });
    const file = (await s.call({ type: 'home3d/project/export' })) as { iobroker: { kit?: Record<string, unknown> } };
    assert.deepEqual(Object.keys(file.iobroker.kit ?? {}), ['esstisch']);
    const other = await store();
    await other.call({ type: 'home3d/kit/save', recipe: { ...newRecipe('table', 'Esstisch'), w: 200 } });
    const res = (await other.call({ type: 'home3d/project/import', project: JSON.stringify(file) })) as { plan: string };
    assert.deepEqual(Object.keys(other.data.kit ?? {}), ['esstisch', 'esstisch_2']);
    assert.equal(other.data.kit?.esstisch.w, 200);
    assert.equal(other.data.plans[res.plan].building.floors[0].furniture[0].type, kitType('esstisch_2'));
    // the same piece again: used as it is
    const second = (await other.call({ type: 'home3d/project/import', project: JSON.stringify(file) })) as { plan: string };
    assert.equal(Object.keys(other.data.kit ?? {}).length, 2);
    assert.equal(other.data.plans[second.plan].building.floors[0].furniture[0].type, kitType('esstisch_2'));
    // a backup carries all of them, and gives them back
    const backup = (await s.call({ type: 'home3d/backup/export' })) as { kit: Record<string, unknown> };
    assert.deepEqual(Object.keys(backup.kit), ['esstisch', 'unbenutzt']);
    const third = await store();
    await third.call({ type: 'home3d/backup/import', ...backup });
    assert.deepEqual(Object.keys(third.data.kit ?? {}), ['esstisch', 'unbenutzt']);
});
