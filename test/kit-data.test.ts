import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    buildKitItem,
    cleanRecipe,
    freeKitId,
    keepPlace,
    worktopsFirst,
    kitAppliance,
    kitHob,
    kitTop,
    rowsUsed,
    kitIdOf,
    kitPack,
    kitType,
    newRecipe,
    readKit,
    rowHeights,
    sameRecipe,
    switchKind,
    switchLight,
    switchUnit,
    KIT_INSETS,
    KIT_KINDS,
    KIT_LIGHTS,
    KIT_ROWS,
    KIT_UNITS,
    type KitItem,
    type KitPart,
    type KitKitchen,
    type KitRecipe,
    type KitRow,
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

const kitchen = (change: Partial<KitKitchen>, over: Partial<KitRecipe> = {}): KitRecipe => {
    const r = newRecipe('kitchen');
    return { ...r, front: '#ffffff', ...over, kitchen: { ...r.kitchen!, ...change } };
};
const row = (kind: KitRow['kind'], h = 0, n = 1): KitRow => ({ kind, h, n });
/** The fronts of a piece from top to bottom, as [bottom, top] in cm. */
const fronts = (item: KitItem): number[][] =>
    item.parts
        .filter(p => p.color === '#ffffff')
        .map(p => [p.y, p.y + p.h].map(v => Math.round(v * item.size[2] * 1000) / 10))
        .sort((a, b) => b[1] - a[1]);

test('a kitchen unit: every unit, row, inset and handle inside the piece, also at its limits', () => {
    for (const unit of KIT_UNITS) {
        const r = switchUnit(newRecipe('kitchen'), unit);
        inside(buildKitItem('k', r));
        for (const kind of KIT_ROWS) {
            for (const inset of KIT_INSETS) {
                for (const [w, d, h] of [
                    [5, 2, 2],
                    [60, 60, 88.3],
                    [400, 200, 300],
                ]) {
                    for (const handle of ['bar', 'knob', 'none'] as const) {
                        const rows = [row(kind), row('drawer', 12.5), row(kind, 57, 4)];
                        const k = { ...r.kitchen!, rows, inset, fillL: 5, fillR: 60 };
                        inside(buildKitItem('k', { ...r, w, d, h, handle, kitchen: k }));
                    }
                }
            }
        }
        inside(buildKitItem('k', { ...r, kitchen: { ...r.kitchen!, rows: [] } }));
    }
});

test('a kitchen unit: a drawer of 12.5 cm over a door of 57 cm, to the millimetre', () => {
    const r = kitchen(
        { rows: [row('drawer', 12.5), row('door', 57)], plinth: 14, worktop: 4, overhang: 1.5, topColor: '#80100f' },
        { h: 88.3 },
    );
    const item = buildKitItem('k', r);
    // the handles stand out 3 cm in front of the fronts, 1.5 cm of them under the worktop's overhang
    assert.deepEqual(item.size, [0.6, 0.615, 0.883]);
    // 3 mm of joint between them; 8 mm nobody takes stay free under the worktop
    const at = fronts(item);
    const want = [
        [71.15, 83.35],
        [14.15, 70.85],
    ];
    assert.equal(at.length, 2);
    assert.ok(
        at.every((f, i) => f.every((v, j) => Math.abs(v - want[i][j]) <= 0.1)),
        JSON.stringify(at),
    );
    const top = item.parts.filter(p => p.color === '#80100f');
    assert.equal(top.length, 1);
    assert.ok(Math.abs(top[0].d * item.size[1] - 0.6) < 1e-3);
    assert.ok(Math.abs((top[0].y + top[0].h) * item.size[2] - 0.883) < 1e-3);
    // without handles the cabinet's own depth
    assert.deepEqual(buildKitItem('k', { ...r, handle: 'none' }).size, [0.6, 0.6, 0.883]);
});

test('a kitchen unit: five drawers; a tall one with a flap, doors and a drawer', () => {
    const five = buildKitItem('k', kitchen({ rows: Array.from({ length: 5 }, () => row('drawer')) }));
    const f = fronts(five);
    assert.equal(f.length, 5);
    assert.ok(f.every(([a, b]) => Math.abs(b - a - (f[0][1] - f[0][0])) < 0.3));
    const tall = switchUnit({ ...newRecipe('kitchen'), front: '#ffffff' }, 'tall');
    assert.deepEqual(
        tall.kitchen!.rows.map(v => v.kind),
        ['flap', 'door', 'door', 'drawer'],
    );
    const t4 = fronts(buildKitItem('k', tall));
    assert.equal(t4.length, 4);
    // nothing overlaps, from the plinth to the top
    for (let i = 1; i < 4; i++) {
        assert.ok(t4[i][1] <= t4[i - 1][0]);
    }
    assert.ok(t4[3][0] >= 10 && t4[0][1] <= 210);
    // two doors side by side
    assert.equal(fronts(buildKitItem('k', kitchen({ rows: [row('door', 0, 2)] }))).length, 2);
});

test('a kitchen unit: the heights of its rows', () => {
    const near = (a: number[], b: number[]): void => {
        assert.equal(a.length, b.length);
        a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a.join()} / ${b.join()}`));
    };
    near(rowHeights([row('drawer', 15), row('door')], 0.76), [0.15, 0.61]);
    near(rowHeights([row('door'), row('oven', 60), row('door')], 2), [0.7, 0.6, 0.7]);
    // too little: the rest stays free at the top; too much: all smaller
    near(rowHeights([row('drawer', 12.5), row('door', 57)], 0.8), [0.125, 0.57]);
    near(rowHeights([row('door', 100), row('door', 100)], 1), [0.5, 0.5]);
    assert.ok(rowHeights([row('door', 100), row('door')], 1).every(v => v > 0));
    near(rowHeights([], 1), []);
});

test('a kitchen unit: a sink with its tap, a hob, a wall unit at its height, its appliance', () => {
    const sink = buildKitItem('k', kitchen({ inset: 'sink' }, { handle: 'none' }));
    assert.deepEqual(sink.size, [0.6, 0.6, 1.16]);
    assert.equal(sink.surface, false);
    // the worktop leaves the bowl free
    assert.ok(!sink.parts.some(p => p.color === 'dark' && p.w > 0.9 && p.d > 0.9 && p.y > 0.5));
    const hob = buildKitItem('k', kitchen({ inset: 'hob' }));
    assert.equal(hob.electric, true);
    assert.equal(kitAppliance(hob), null);
    const wall = buildKitItem('k', switchUnit(newRecipe('kitchen'), 'wall'));
    assert.equal(wall.mount, 'wall');
    assert.equal(wall.wall_y, 1.4);
    assert.equal(wall.electric, undefined);
    const oven = buildKitItem('k', kitchen({ rows: [row('oven', 60), row('drawer')] }));
    assert.equal(kitAppliance(oven), 'oven');
    assert.equal(oven.electric, true);
    assert.equal(kitAppliance(buildKitItem('k', kitchen({ rows: [row('dishwasher')] }))), 'dishwasher');
    assert.equal(kitAppliance(buildKitItem('oven', newRecipe('cabinet'))), null);
    assert.equal(kitAppliance(undefined), null);
});

test('a kitchen unit: its recipe is cleaned, other kinds stay as they were', () => {
    const r = cleanRecipe({
        kind: 'kitchen',
        w: 45.04,
        kitchen: {
            unit: 'x',
            rows: [{ kind: 'oven', n: 3 }, null, { kind: 'y', h: -4, n: 99 }],
            worktop: 99,
            plinth: 'a',
            fillL: 1.25,
        },
    });
    assert.equal(r.w, 45);
    assert.deepEqual(r.kitchen?.rows, [row('oven'), row('door', 0, 4)]);
    assert.equal(r.kitchen?.unit, 'base');
    assert.equal(r.kitchen?.worktop, 15);
    assert.equal(r.kitchen?.plinth, 10);
    assert.equal(r.kitchen?.fillL, 1.3);
    assert.equal(
        cleanRecipe({ kind: 'kitchen', kitchen: { rows: Array(20).fill(row('door')) } }).kitchen?.rows.length,
        8,
    );
    assert.deepEqual(cleanRecipe(r), r);
    // a wall unit has no plinth, worktop or sink
    const wall = cleanRecipe(kitchen({ unit: 'wall', inset: 'sink', worktop: 4 })).kitchen!;
    assert.deepEqual([wall.plinth, wall.worktop, wall.inset], [0, 0, 'none']);
    assert.ok(!('kitchen' in newRecipe('cabinet')) && !('kitchen' in switchKind(r, 'shelf')));
    assert.ok(!('kitchen' in cleanRecipe({ ...newRecipe('table'), kitchen: r.kitchen })));
    // a fresh recipe is its own copy
    newRecipe('kitchen').kitchen!.rows.pop();
    assert.equal(newRecipe('kitchen').kitchen!.rows.length, 2);
});

test('the builder has its texts in every language', () => {
    const src = readFileSync(join(root, 'tasks.ts'), 'utf8');
    const block = src.slice(src.indexOf('const KIT_TEXTS'));
    const keys = [...block.slice(0, block.indexOf('\n};')).matchAll(/^ {4}(kit_\w+):/gm)].map(m => m[1]);
    assert.ok(keys.includes('kit_row_flap') && keys.includes('kit_kind_kitchen'));
    const dir = join(root, 'frontend/public/vendor/lang');
    for (const file of readdirSync(dir)) {
        const texts = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
        assert.deepEqual(
            keys.filter(k => !texts[k]),
            [],
            file,
        );
    }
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
    const r = cleanRecipe({
        kind: 'x',
        w: 9999,
        d: -3,
        h: 'a',
        doors: 2.6,
        name: '  Mein   Schrank  ',
        body: 'red',
        front: '#ABCDEF',
    });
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
    assert.equal(
        kitPack({}, 'Eigene', k => k),
        null,
    );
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
globalThis.fetch = (async () => ({
    ok: true,
    json: async () => ({ format: 1, packs: [] }),
})) as unknown as typeof fetch;

test('the store keeps the pieces, serves them as a pack, refuses to delete one in a plan', async () => {
    const s = await store();
    const before = (await s.call({ type: 'home3d/packs/list' })) as { packs: { id: string }[] };
    assert.ok(!before.packs.some(p => p.id === 'home3d.own'));
    const r = (await s.call({
        type: 'home3d/kit/save',
        id: null,
        recipe: { ...newRecipe('shelf', 'Bücherwand'), w: 9999 },
    })) as {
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
    const again = (await s.call({
        type: 'home3d/kit/save',
        id: 'buecherwand',
        recipe: newRecipe('shelf', 'Andere'),
    })) as { id: string };
    assert.equal(again.id, 'buecherwand');
    assert.equal(s.data.kit?.buecherwand.name, 'Andere');
    // in a plan (or in the trash): kept
    const b = empty();
    b.floors = [
        {
            id: 'eg',
            name: 'EG',
            rooms: [],
            openings: [],
            placements: [],
            furniture: [{ id: 'f', type: r.type, x: 0, z: 0 }],
        },
    ] as never;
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
        {
            id: 'eg',
            name: 'EG',
            rooms: [],
            openings: [],
            placements: [],
            furniture: [{ id: 'f', type: kitType('esstisch'), x: 0, z: 0 }],
        },
    ] as never;
    await s.call({ type: 'home3d/building/save', base_revision: 0, building: b });
    const file = (await s.call({ type: 'home3d/project/export' })) as { iobroker: { kit?: Record<string, unknown> } };
    assert.deepEqual(Object.keys(file.iobroker.kit ?? {}), ['esstisch']);
    const other = await store();
    await other.call({ type: 'home3d/kit/save', recipe: { ...newRecipe('table', 'Esstisch'), w: 200 } });
    const res = (await other.call({ type: 'home3d/project/import', project: JSON.stringify(file) })) as {
        plan: string;
    };
    assert.deepEqual(Object.keys(other.data.kit ?? {}), ['esstisch', 'esstisch_2']);
    assert.equal(other.data.kit?.esstisch.w, 200);
    assert.equal(other.data.plans[res.plan].building.floors[0].furniture[0].type, kitType('esstisch_2'));
    // the same piece again: used as it is
    const second = (await other.call({ type: 'home3d/project/import', project: JSON.stringify(file) })) as {
        plan: string;
    };
    assert.equal(Object.keys(other.data.kit ?? {}).length, 2);
    assert.equal(other.data.plans[second.plan].building.floors[0].furniture[0].type, kitType('esstisch_2'));
    // a backup carries all of them, and gives them back
    const backup = (await s.call({ type: 'home3d/backup/export' })) as { kit: Record<string, unknown> };
    assert.deepEqual(Object.keys(backup.kit), ['esstisch', 'unbenutzt']);
    const third = await store();
    await third.call({ type: 'home3d/backup/import', ...backup });
    assert.deepEqual(Object.keys(third.data.kit ?? {}), ['esstisch', 'unbenutzt']);
});

test('a kitchen unit: choosing the unit or the kind it already has changes nothing', () => {
    const r = kitchen({ inset: 'sink', fillL: 3, rows: [row('panel', 10), row('door', 0, 2)] }, { w: 87.5, h: 88.3 });
    assert.equal(switchUnit(r, 'base'), r);
    assert.equal(switchKind(r, 'kitchen'), r);
    assert.equal(switchUnit(r, 'tall').kitchen!.unit, 'tall');
});

test('a kitchen unit: how much of its front the rows take', () => {
    const of = (...rows: KitRow[]): [number, number] => {
        const { used, room } = rowsUsed(kitchen({ rows, plinth: 10, worktop: 4 }, { h: 90 }));
        return [used, room];
    };
    assert.deepEqual(of(row('drawer', 15), row('door')), [76, 76]);
    assert.deepEqual(of(row('drawer', 15), row('oven', 60)), [75, 76]);
    assert.deepEqual(of(row('drawer', 15), row('oven', 60), row('door')), [80, 76]);
});

test('a kitchen unit: hob and worktop are known by its recipe, not by its name', () => {
    assert.equal(kitHob(buildKitItem('kitchen', kitchen({ inset: 'hob' }))), true);
    assert.equal(kitHob(buildKitItem('herd', kitchen({ inset: 'sink' }))), false);
    assert.equal(kitHob(undefined), false);
    const sink = buildKitItem('k', kitchen({ inset: 'sink' }, { h: 90 }));
    assert.ok(Math.abs(kitTop(sink) * sink.size[2] - 0.9) < 1e-6);
    assert.equal(kitTop(buildKitItem('k', newRecipe('cabinet'))), 1);
    assert.equal(kitTop(null), 1);
});

test('a kitchen unit: no body in the bowl of a sink over a low open compartment', () => {
    const item = buildKitItem('k', kitchen({ inset: 'sink', rows: [row('open', 10), row('door')] }, { h: 90 }));
    const [, , H] = item.size;
    // full-width body pieces end below the bowl (16 cm under the worktop's lower edge)
    const tops = item.parts.filter(p => p.color === 'white' && p.w > 0.9 && p.d > 0.5).map(p => (p.y + p.h) * H);
    assert.ok(tops.length && Math.max(...tops) <= 0.701, tops.join());
});

test('a placed piece that gets deeper keeps its back at the wall', () => {
    const back = (f: { x: number; z: number; d: number; rotation: number }): number[] => {
        const a = (f.rotation * Math.PI) / 180;
        return [f.x + (Math.sin(a) * f.d) / 2, f.z - (Math.cos(a) * f.d) / 2];
    };
    for (const rotation of [0, 90, 180, 270, 45]) {
        const f = { x: 2, z: 3, d: 0.35, rotation };
        const was = back(f);
        const now = back({ ...f, ...keepPlace(f, 0.38, null, newRecipe('kitchen')), d: 0.38 });
        was.forEach((v, i) => assert.ok(Math.abs(v - now[i]) < 2e-4));
    }
});

test('a kitchen unit: its worktop reaches over neighbours that have none of their own', () => {
    const o = { h: 88.3, d: 60, handle: 'none' as const };
    const over = kitchen({ worktop: 4, overL: 49, overR: 94, inset: 'sink', topColor: '#aa0000' }, o);
    const item = buildKitItem('k', over);
    const [W, D] = item.size;
    assert.ok(Math.abs(W - 2.03) < 1e-9);
    const spans = (c: string): [number, number][] =>
        item.parts.filter(p => p.color === c).map(p => [(p.x - p.w / 2) * W + W / 2, (p.x + p.w / 2) * W + W / 2]);
    // the worktop from end to end, the cabinet between 49 and 109 cm
    assert.ok(Math.abs(Math.min(...spans('#aa0000').map(s => s[0]))) < 1e-3);
    assert.ok(Math.abs(Math.max(...spans('#aa0000').map(s => s[1])) - 2.03) < 1e-3);
    for (const [a, b] of [...spans('white'), ...spans('#ffffff'), ...spans('metal')]) {
        assert.ok(a > 0.489 && b < 1.091, `${a} ${b}`);
    }
    assert.ok(D >= 0.6);
    const none = buildKitItem(
        'n',
        kitchen({ worktop: 4, ownTop: false, overL: 20, inset: 'sink', topColor: '#aa0000' }, o),
    );
    assert.ok(Math.abs(none.size[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(none.size[2] - 0.843) < 1e-9);
    assert.ok(!none.parts.some(p => p.color === '#aa0000'));
    assert.equal(none.recipe!.kitchen!.inset, 'none');
    assert.equal(none.surface, false);
    // its "Done!" shows on the neighbour's worktop
    assert.ok(Math.abs(kitTop(none) * none.size[2] - 0.883) < 1e-6);
    // the fronts of both are in line
    const face = (i: KitItem): number =>
        Math.max(...i.parts.filter(p => p.color === '#ffffff').map(p => (p.z + p.d / 2) * i.size[1] + i.size[1] / 2));
    assert.ok(Math.abs(face(item) - face(none)) < 1e-3);
});

test('a kitchen unit: its plinth goes on under neighbours that have none of their own', () => {
    const o = { h: 90, d: 60, handle: 'none' as const };
    const k = { plinth: 14, plinthColor: '#123456', worktop: 4, topColor: '#aa0000' };
    const item = buildKitItem('k', kitchen({ ...k, plinthL: 40, plinthR: 105, overL: 50, overR: 10 }, o));
    const W = item.size[0];
    assert.ok(Math.abs(W - (0.5 + 0.6 + 1.05)) < 1e-9);
    // each as far as it is set, whichever reaches further
    const span = (c: string): number[] => {
        const all = item.parts.filter(p => p.color === c);
        return [
            Math.min(...all.map(p => (p.x - p.w / 2 + 0.5) * W)),
            Math.max(...all.map(p => (p.x + p.w / 2 + 0.5) * W)),
        ].map(v => Math.round(v * 100));
    };
    assert.deepEqual(span('#123456'), [10, 215]);
    assert.deepEqual(span('#aa0000'), [0, 120]);
    assert.deepEqual(span('#ffffff'), [50, 110]);
    const none = buildKitItem('n', kitchen({ ...k, ownPlinth: false, plinthL: 40 }, o));
    assert.ok(Math.abs(none.size[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(Math.min(...none.parts.map(p => p.y)) * none.size[2] - 0.14) < 1e-3);
    // recipes from before have their own
    assert.equal(kitchen({}).kitchen!.ownPlinth, true);
});

test('a kitchen unit: a sink with a draining board over the neighbour, never past the worktop', () => {
    const steel = (k: Partial<KitKitchen>): number[] => {
        const item = buildKitItem('k', kitchen({ worktop: 4, inset: 'sink', ...k }, { h: 90, d: 60, handle: 'none' }));
        const [W, , H] = item.size;
        const on = item.parts.filter(p => p.color === 'metal' && Math.abs(p.y * H - 0.9) < 1e-3 && p.h * H < 0.006);
        return on.length
            ? [Math.min(...on.map(p => (p.x - p.w / 2 + 0.5) * W)), Math.max(...on.map(p => (p.x + p.w / 2 + 0.5) * W))]
            : [];
    };
    assert.deepEqual(steel({ overR: 94 }), []);
    // the bowl ends 6 cm inside the 60 cm unit
    const [a, b] = steel({ overR: 94, drainR: 51 });
    assert.ok(Math.abs(a - 0.04) < 1e-3 && Math.abs(b - 1.05) < 1e-3, `${a} ${b}`);
    assert.ok(steel({ overR: 10, drainR: 150 })[1] <= 0.68 + 1e-3);
    assert.ok(steel({ drainL: 150 })[0] >= 0.02 - 1e-3);
    assert.equal(kitchen({ drainR: 40 }).kitchen!.drainR, 40);
    assert.equal(cleanRecipe(kitchen({ inset: 'hob', drainR: 40 })).kitchen!.drainR, 0);
});

test('a kitchen unit: the worktop around a sink shows no joints', () => {
    const item = buildKitItem(
        'k',
        kitchen({ worktop: 4, inset: 'sink', overL: 49, overR: 94, topColor: '#aa0000' }, { h: 90, d: 60 }),
    );
    const W = item.size[0];
    for (const p of item.parts.filter(v => v.color === '#aa0000' && v.edges !== false)) {
        for (const x of [(p.x - p.w / 2 + 0.5) * W, (p.x + p.w / 2 + 0.5) * W]) {
            assert.ok(x < 0.002 || x > W - 0.002, `a line across the worktop at ${x}`);
        }
    }
});

test('a placed kitchen unit stays between its neighbours when its worktop grows', () => {
    const [was, now] = [kitchen({ overL: 10 }), kitchen({ overL: 30, overR: 100 })];
    const cabinet = (f: { x: number; z: number; rotation: number }, r: KitRecipe): number[] => {
        const a = (f.rotation * Math.PI) / 180;
        const off = (r.kitchen!.overL - r.kitchen!.overR) / 200;
        return [f.x + Math.cos(a) * off, f.z + Math.sin(a) * off];
    };
    for (const rotation of [0, 90, 180, 270]) {
        const f = { x: 2, z: 3, d: 0.6, rotation };
        const moved = cabinet({ ...f, ...keepPlace(f, 0.6, was, now) }, now);
        cabinet(f, was).forEach((v, i) => assert.ok(Math.abs(v - moved[i]) < 2e-4));
    }
});

test('a kitchen unit: the handles of its doors, the colour of its plinth', () => {
    const bars = (k: Partial<KitKitchen>): KitPart[] =>
        buildKitItem('k', kitchen({ rows: [row('door')], ...k }, { h: 90 })).parts.filter(
            p => p.color === 'metal' && (p.w > 0.15 || p.h > 0.15),
        );
    const [upright] = bars({});
    assert.ok(upright.h > upright.w && upright.x > 0.3);
    assert.ok(bars({ gripLeft: true })[0].x < -0.3);
    const [across] = bars({ gripAcross: true });
    assert.ok(across.w > across.h && Math.abs(across.x) < 1e-6);
    assert.ok(
        buildKitItem('k', kitchen({ plinthColor: '#123456' })).parts.some(p => p.color === '#123456' && p.y === 0),
    );
});

test('the plan draws a worktop that reaches over its neighbours below them', () => {
    const recipes: Record<string, KitRecipe> = { a: kitchen({}), b: kitchen({ overR: 40 }), c: newRecipe('cabinet') };
    const order = worktopsFirst(
        ['a', 'x', 'b', 'c', 'a'].map(type => ({ type })),
        type => recipes[type],
    );
    assert.equal(order.map(f => f.type).join(''), 'baxca');
});
