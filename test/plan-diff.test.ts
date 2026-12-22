// The comparison of a plan version with the plan as it is now (plan-diff.ts): what it finds, how it names the change, the
// shapes it gives the editor to draw, the area before and now.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    diffPlans,
    livingArea,
    placeOf,
    type DiffFloor,
    type DiffPlan,
    type DiffTools,
    type Vec2,
} from '../frontend/vendor-ext/plan-diff';
import { detailText, thingText } from '../frontend/vendor-ext/plan-versions-form';

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];
const shoelace = (p: Vec2[]): number =>
    Math.abs(p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0)) / 2;
const tools: DiffTools = {
    area: r => shoelace(r.points),
    label: (kind, item, floor) => {
        if (kind === 'opening') {
            const o = item as { type: string; room_id: string };
            return `${o.type} (${floor.rooms.find(r => r.id === o.room_id)?.name ?? '?'})`;
        }
        const m = item as { name?: string | null; type: string };
        return m.name || m.type;
    },
    name: id => `Name of ${id}`,
    segment: (o, floor) => {
        const r = floor.rooms.find(x => x.id === o.room_id);
        if (!r) {
            return null;
        }
        const a = r.points[o.edge];
        const b = r.points[(o.edge + 1) % r.points.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const at = (s: number): Vec2 => [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len];
        return [at(o.offset - o.width / 2), at(o.offset + o.width / 2)];
    },
};

function house(): DiffPlan & { floors: DiffFloor[] } {
    return {
        floors: [
            {
                id: 'eg',
                name: 'Erdgeschoss',
                elevation: 0,
                height: 2.5,
                rooms: [
                    { id: 'k', name: 'Küche', points: rect(0, 0, 4, 3) },
                    { id: 'w', name: 'Wohnen', points: rect(4, 0, 9, 5) },
                    { id: 'a', name: 'Abstellraum', points: rect(0, 3, 2, 5) },
                    { id: 't', name: 'Terrasse', points: rect(9, 0, 12, 5), outdoor: true },
                ],
                openings: [
                    { id: 'd1', room_id: 'k', edge: 0, offset: 1, wall: null, width: 0.9, height: 2.1, sill: 0, type: 'door' },
                    { id: 'f1', room_id: 'w', edge: 0, offset: 2.5, wall: null, width: 1.2, height: 1.3, sill: 0.9, type: 'window' },
                ],
                furniture: [
                    { id: 's', type: 'sofa', x: 6, z: 3, rotation: 0, w: 2, d: 0.9, h: 0.8, name: null },
                    { id: 'b', type: 'table', x: 2, z: 1.5, rotation: 0, w: 1.2, d: 0.8, h: 0.75, name: 'Esstisch' },
                ],
                placements: [{ entity_id: 'light.kueche', x: 2, z: 1.5 }],
                outdoor: [{ id: 'g', type: 'lawn', points: rect(0, 6, 10, 12) }],
                walls: [{ id: 'fw', a: [5, 1], b: [5, 3] }],
            } as DiffFloor,
        ],
        settings: { north: 0, check_ok: null },
        energy: { meter: null },
    };
}

test('the same plan: no difference, the area of the rooms inside', () => {
    const d = diffPlans(house(), house(), tools);
    assert.deepEqual(d.list, []);
    // 12 + 25 + 4; the terrace is outside
    assert.deepEqual(d.area, [41, 41]);
    assert.equal(livingArea(house(), tools), 41);
});

test('rooms: new, gone, renamed, moved, reshaped, set otherwise', () => {
    const was = house();
    const now = house();
    const f = now.floors[0];
    f.rooms = f.rooms.filter(r => r.id !== 'a');
    f.rooms.push({ id: 'b', name: 'Büro', points: rect(0, 3, 3, 6) });
    f.rooms[0].name = 'Wohnküche';
    f.rooms[0].points = rect(0, 0, 4, 4);
    f.rooms[1].points = f.rooms[1].points.map(([x, z]) => [x + 0.5, z] as Vec2);
    (f.rooms[2] as unknown as Record<string, unknown>).floor_material = 'tiles';
    const d = diffPlans(was, now, tools);
    const kinds = d.list.map(x => `${x.thing}:${x.id}:${x.change}`);
    assert.deepEqual(kinds, [
        'room:k:renamed',
        'room:k:reshaped',
        'room:w:moved',
        'room:t:changed',
        'room:b:added',
        'room:a:removed',
    ]);
    const reshaped = d.list.find(x => x.key === 'room:k:reshaped')!;
    assert.equal(reshaped.before, 12);
    assert.equal(reshaped.after, 16);
    assert.equal(reshaped.old?.kind, 'poly');
    assert.equal(d.list.find(x => x.key === 'room:w:moved')!.by, 0.5);
    assert.equal(d.list.find(x => x.key === 'room:k:renamed')!.was, 'Küche');
    const gone = d.list.find(x => x.key === 'room:a:removed')!;
    assert.equal(gone.before, 4);
    assert.equal(gone.now, undefined);
    assert.deepEqual(placeOf(gone), [1, 4]);
    // 16 + 25 + 9 (the office) instead of 12 + 25 + 4
    assert.deepEqual(d.area, [41, 50]);
});

test('openings, furniture, devices, outdoor areas and free walls', () => {
    const was = house();
    const now = house();
    const f = now.floors[0];
    f.openings[0].offset = 2;
    f.openings[1].width = 1.6;
    f.openings.push({ id: 'd2', room_id: 'w', edge: 2, offset: 1, width: 0.8, height: 2, sill: 0, type: 'door' });
    f.furniture[0].x = 7;
    f.furniture[0].rotation = 90;
    f.furniture[1].name = 'Tisch';
    f.furniture[1].w = 1.6;
    f.furniture.push({ id: 'n', type: 'bed', x: 1, z: 4, rotation: 0, w: 1.4, d: 2, h: 0.5 });
    f.placements = [{ entity_id: 'light.kueche', x: 2.5, z: 1.5 }, { entity_id: 'sensor.temp', x: 1, z: 1 }];
    f.outdoor = [];
    f.walls = [{ id: 'fw', a: [5.5, 1], b: [5.5, 3] }];
    const d = diffPlans(was, now, tools);
    assert.deepEqual(
        d.list.map(x => x.key),
        [
            'opening:d1:moved',
            'opening:f1:reshaped',
            'opening:d2:added',
            'outdoor:g:removed',
            'wall:fw:moved',
            'furniture:s:moved',
            'furniture:s:turned',
            'furniture:b:renamed',
            'furniture:b:reshaped',
            'furniture:n:added',
            'device:light.kueche:moved',
            'device:sensor.temp:added',
        ],
    );
    const door = d.list.find(x => x.key === 'opening:d1:moved')!;
    assert.equal(door.label, 'door (Küche)');
    assert.equal(door.by, 1);
    assert.deepEqual(door.old, { kind: 'line', a: [0.55, 0], b: [1.45, 0] });
    const win = d.list.find(x => x.key === 'opening:f1:reshaped')!;
    assert.deepEqual([win.before, win.after], [
        [1.2, 1.3],
        [1.6, 1.3],
    ]);
    assert.equal(d.list.find(x => x.key === 'furniture:s:turned')!.by, 90);
    assert.equal(d.list.find(x => x.key === 'furniture:b:renamed')!.was, 'Esstisch');
    assert.equal(d.list.find(x => x.key === 'device:sensor.temp:added')!.label, 'Name of sensor.temp');
    // nothing is "moved" by less than 2 cm, or "turned" a full circle
    const small = house();
    small.floors[0].furniture[0].x += 0.01;
    small.floors[0].furniture[0].rotation = 360;
    assert.deepEqual(diffPlans(was, small, tools).list, []);
});

test('floors, the house settings and the energy; the check’s „leave it“ is no change of the house', () => {
    const was = house();
    const now = house();
    now.floors[0].name = 'EG';
    (now.floors[0] as unknown as Record<string, unknown>).height = 2.6;
    now.floors.push({ ...house().floors[0], id: 'og', name: 'Obergeschoss' });
    now.settings = { north: 0, check_ok: ['room:x'] };
    assert.deepEqual(
        diffPlans(was, now, tools).list.map(x => x.key),
        ['floor:eg:renamed', 'floor:eg:changed', 'floor:og:added'],
    );
    now.settings = { north: 15 };
    now.energy = { meter: 'sensor.meter' };
    const gone = { ...house(), floors: [] };
    assert.deepEqual(
        diffPlans(was, { ...now, floors: [] }, tools).list.map(x => x.key),
        ['floor:eg:removed', 'house:house:changed', 'energy:energy:changed'],
    );
    assert.deepEqual(diffPlans(gone, gone, tools).area, [0, 0]);
});

test('the texts of a difference', () => {
    const units: Record<string, string> = { pv_unit_m: 'm', pv_unit_m2: 'm²' };
    const t = (key: string, vars: Record<string, string | number> = {}): string =>
        units[key] ??
        `${key}${Object.entries(vars)
            .map(([k, v]) => ` ${k}=${v}`)
            .join('')}`;
    const was = house();
    const now = house();
    now.floors[0].rooms[0].points = rect(0, 0, 4.5, 3);
    now.floors[0].rooms[1].name = 'Salon';
    now.floors[0].furniture[0].x = 7.25;
    const d = diffPlans(was, now, tools).list;
    assert.equal(thingText(d[0], t), 'pv_room name=Küche');
    assert.equal(detailText(d[0], 'de', t), '12 → 13,5 m²');
    assert.equal(detailText(d[1], 'en', t), 'pv_was name=Wohnen');
    assert.equal(detailText(d[2], 'de', t), '1,25 m');
});
