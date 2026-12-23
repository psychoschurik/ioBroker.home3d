import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    blocked,
    compassOf,
    daySteps,
    inLeaf,
    openRoom,
    prism,
    samplePoints,
    sunDay,
    sunDirection,
    sunHours,
    sunScene,
    type Face,
    type SunFloorIn,
    type SunStep,
    type V3,
    type Vec2,
} from '../frontend/vendor-ext/sun-hours';
import { dayStart, dayValue, duration, sunRows } from '../frontend/vendor-ext/sun-form';
import { sunPosition } from '../src-www/src/sun-path';

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];
const step = (azimuth: number, elevation: number, t = 0): SunStep => ({
    t,
    azimuth,
    elevation,
    d: sunDirection(azimuth, elevation, 0),
});
/** A window in the south wall of a room 0..w × 0..d (the plan's z grows to the south). */
const southWindow = (id: string, room: string, x0: number, x1: number, d: number): SunFloorIn['openings'][number] => ({
    id,
    type: 'window',
    p0: [x0, d],
    p1: [x1, d],
    n: [0, -1],
    across: [0.1, 0.25],
    room,
    sill: 0.9,
    height: 1.3,
    exterior: true,
});
const floor = (rooms: SunFloorIn['rooms'], openings: SunFloorIn['openings'], outdoor: SunFloorIn['outdoor'] = []): SunFloorIn => ({
    id: 'eg',
    elevation: 0,
    height: 2.6,
    rooms,
    outdoor,
    walls: [],
    openings,
});
const scene = (floors: SunFloorIn[], faces: Face[] = []) =>
    sunScene({ floors, north: 0, faces, roofWindows: [], ground: () => 0 });

test('the sun in the plan: south is down, the plan turned by its north', () => {
    const s = sunDirection(180, 0, 0);
    assert.ok(Math.abs(s[0]) < 1e-9 && Math.abs(s[1]) < 1e-9 && Math.abs(s[2] - 1) < 1e-9, String(s));
    // north turned by 90°: the sun of the south comes from the plan's left
    const w = sunDirection(180, 0, 90);
    assert.ok(Math.abs(w[0] + 1) < 1e-9 && Math.abs(w[2]) < 1e-9, String(w));
    assert.equal(compassOf([0, 1], 0), 's');
    assert.equal(compassOf([1, 0], 0), 'e');
    assert.equal(compassOf([0, 1], 90), 'e');
});

test('a south window has the midday sun, a north window not', () => {
    const north: SunFloorIn['openings'][number] = { ...southWindow('n', 'r', 3, 5, 0), p0: [5, 0], p1: [3, 0], n: [0, 1] };
    const sc = scene([floor([{ id: 'r', points: rect(0, 0, 8, 6) }], [southWindow('s', 'r', 3, 5, 6), north])]);
    const steps = [step(180, 40, 1), step(90, 20, 2)];
    const r = sunHours(sc, steps, true);
    assert.deepEqual(r.windows.get('s')!.slots, [1, 0]);
    assert.deepEqual(r.windows.get('n')!.slots, [0, 0]);
    assert.deepEqual(r.rooms.get('eg:r'), { slots: [1, 0], minutes: 10, first: 1, last: 1 });
});

test('a wing of the house shades the window in the inner corner', () => {
    // an L: the living room's south window, the wing stands south-east of it and reaches 4 m further south
    const sc = scene([
        floor(
            [
                { id: 'live', points: rect(0, 0, 6, 6) },
                { id: 'wing', points: rect(6, 0, 10, 10) },
            ],
            [southWindow('w', 'live', 4, 5.5, 6)],
        ),
    ]);
    // the morning sun from the south-east, low: behind the wing; at midday from the south: free
    const r = sunHours(sc, [step(120, 15, 1), step(180, 40, 2)], true);
    assert.deepEqual(r.windows.get('w')!.slots, [0, 1]);
});

test('the eaves shade a window in summer, not in winter', () => {
    // a flat face 0.8 m out over the south wall, 0.3 m above the window's top
    const face: Face = { o: [0, 2.5, 5.2], eu: [1, 0, 0], es: [0, 0, 1], n: [0, -1, 0], ls: 0.8, span: () => [0, 8] };
    const sc = scene([floor([{ id: 'r', points: rect(0, 0, 8, 6) }], [southWindow('s', 'r', 3, 5, 6)])], [face]);
    // the face lies at z 5.2..6.0 over a window at z 6.28: it does not reach out over it, let it reach 1.5 m
    const deep: Face = { ...face, ls: 1.5 };
    const sc2 = scene([floor([{ id: 'r', points: rect(0, 0, 8, 6) }], [southWindow('s', 'r', 3, 5, 6)])], [deep]);
    const summer = step(180, 63, 1);
    const winter = step(180, 16, 2);
    assert.deepEqual(sunHours(sc, [summer, winter], true).windows.get('s')!.slots, [1, 1]);
    // high sun: the lower points look under the eaves at no angle that misses them, the top ones are hidden
    const r = sunHours(sc2, [summer, winter], true).windows.get('s')!.slots;
    assert.equal(r[1], 1);
    const top: V3 = [4, 2.04, 6.28];
    assert.equal(blocked(top, summer.d, sc2.shade, true), true);
    assert.equal(blocked(top, winter.d, sc2.shade, true), false);
});

test('a broadleaf tree shades only with its leaves, a conifer always', () => {
    const p: V3 = [0, 1, 0];
    const d = sunDirection(180, 20, 0);
    // 10 m south, its crown at the height the ray has there
    const y = 1 + 10 * Math.tan((20 * Math.PI) / 180);
    const leafy = { prisms: [], faces: [], balls: [{ c: [0, y, 10] as V3, r: 2, leaf: true }] };
    assert.equal(blocked(p, d, leafy, true), true);
    assert.equal(blocked(p, d, leafy, false), false);
    assert.equal(blocked(p, d, { ...leafy, balls: [{ ...leafy.balls[0], leaf: false }] }, false), true);
    assert.equal(inLeaf(7, 50), true);
    assert.equal(inLeaf(12, 50), false);
    assert.equal(inLeaf(12, -33), true);
});

test('a house of the surroundings shades, the map\'s building on the plan is the house itself', () => {
    const rooms = [{ id: 'r', points: rect(0, 0, 8, 6) }];
    const base = { floors: [floor(rooms, [southWindow('s', 'r', 3, 5, 6)])], north: 0, faces: [], roofWindows: [], ground: () => 0 };
    // the map: east, north; the plan's z grows to the south, so a house 12 m south lies at n = -12 below the window
    const sur = {
        lat: 0,
        lon: 0,
        radius: 150,
        source: 'osm' as const,
        date: '',
        roads: [],
        areas: [],
        trees: [],
        buildings: [
            { id: 'own', p: [0, 0, 8, 0, 8, -6, 0, -6], h: 6 },
            { id: 'next', p: [-5, -14, 13, -14, 13, -22, -5, -22], h: 9 },
        ],
    };
    const sc = sunScene({ ...base, surroundings: sur });
    // the own house is left out: one prism from the room, one from the neighbour
    assert.equal(sc.shade.prisms.length, 2);
    const low = step(180, 15, 1);
    const high = step(180, 45, 2);
    assert.deepEqual(sunHours(sc, [low, high], true).windows.get('s')!.slots, [0, 1]);
});

test('an area outside: the share of its points in the sun', () => {
    // a terrace south of the house, the house 6 m high: a low sun from the north does not reach the terrace's
    // strip along the house, a high one from the north shades three of its four rows
    const sc = sunScene({
        floors: [
            {
                ...floor([{ id: 'r', points: rect(0, 0, 8, 6) }], [], [{ id: 't', type: 'terrace', points: rect(0, 6, 8, 10) }]),
                height: 6,
            },
        ],
        north: 0,
        faces: [],
        roofWindows: [],
        ground: () => 0,
    });
    assert.equal(sc.areas.length, 1);
    assert.equal(sc.areas[0].points.length, 32);
    const r = sunHours(sc, [step(180, 30, 1), step(0, 65, 2)], true).areas.get('t')!;
    assert.equal(r.slots[0], 1);
    assert.equal(r.slots[1], 0.25);
});

test('the day: minutes, first and last sun; points of an area', () => {
    const steps = [step(90, 10, 100), step(135, 20, 200), step(180, 30, 300), step(225, 20, 400)];
    assert.deepEqual(sunDay([0, 1, 0.5, 0], steps), { slots: [0, 1, 0.5, 0], minutes: 15, first: 200, last: 300 });
    assert.deepEqual(sunDay([0, 0, 0, 0], steps), { slots: [0, 0, 0, 0], minutes: 0, first: null, last: null });
    assert.equal(samplePoints(rect(0, 0, 3, 2), () => 0).length, 6);
    assert.ok(samplePoints(rect(0, 0, 30, 20), () => 0).length <= 36);
    assert.deepEqual(samplePoints(rect(0, 0, 0.4, 0.4), () => 1), [[0.2, 1, 0.2]]);
});

test('a real day: the sun over Frankfurt in June and in December, every 10 minutes', () => {
    const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) - 60 * 60_000;
    const pos = (t: number) => sunPosition(t, 50.1, 8.7);
    const june = daySteps(at(2026, 6, 21), pos, 0);
    const dec = daySteps(at(2026, 12, 21), pos, 0);
    // above 2°: about 15 h in June, about 7 h in December
    assert.ok(june.length * 10 > 14.5 * 60 && june.length * 10 < 16 * 60, String(june.length));
    assert.ok(dec.length * 10 > 6.5 * 60 && dec.length * 10 < 7.8 * 60, String(dec.length));
    // a free south window: in December it has the sun as long as the sun is up
    const sc = scene([floor([{ id: 'r', points: rect(0, 0, 8, 6) }], [southWindow('s', 'r', 3, 5, 6)])]);
    const r = sunHours(sc, dec, false).rooms.get('eg:r')!;
    assert.equal(r.minutes, dec.length * 10);
    // in June the sun rises in the north-east and sets in the north-west: a south window has it for about 8.5 hours of 15.5
    const rj = sunHours(sc, june, true).rooms.get('eg:r')!;
    assert.ok(rj.minutes > 8 * 60 && rj.minutes < 10 * 60, String(rj.minutes));
    assert.equal(prism(rect(0, 0, 1, 1), 0, 1).box.join(), '0,0,1,1');
});

test('the sun hours\' texts are there in every language of the 3D view, with their placeholders', () => {
    const tasks = readFileSync(join(__dirname, '..', 'tasks.ts'), 'utf8');
    const block = /const SUN_TEXTS[^{]*\{([\s\S]*?)\n\};/.exec(tasks)![1];
    const texts = new Map<string, string[]>();
    for (const m of block.matchAll(/^ {4}(sun_[a-z_]+): \[([\s\S]*?)\],?$/gm)) {
        texts.set(m[1], [...new Set(m[2].match(/\{[a-z]+\}/g) ?? [])]);
    }
    assert.equal(texts.size, 23);
    // every key the form asks for is there
    const form = readFileSync(join(__dirname, '..', 'frontend/vendor-ext/sun-form.ts'), 'utf8');
    for (const [, key] of form.matchAll(/t\('(sun_[a-z_]+)'/g)) {
        assert.ok(texts.has(key), key);
    }
    const dir = join(__dirname, '..', 'frontend/public/vendor/lang');
    for (const file of readdirSync(dir)) {
        const own = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
        for (const [key, places] of texts) {
            assert.ok(own[key], `${file}: ${key}`);
            assert.deepEqual([...new Set(own[key].match(/\{[a-z]+\}/g) ?? [])].sort(), [...places].sort(), `${file}: ${key}`);
        }
    }
});

test('the form: durations, the day, the rows in their order', () => {
    const t = (k: string, v?: Record<string, string | number>): string => k + JSON.stringify(v ?? {});
    assert.equal(duration(0, t), 'sun_none{}');
    assert.equal(duration(184, t), 'sun_h{"h":3}');
    assert.equal(duration(186, t), 'sun_hm{"h":3,"m":10}');
    assert.equal(duration(35, t), 'sun_m{"m":40}');
    assert.equal(duration(484, t, true), 'sun_hm{"h":8,"m":4}');
    assert.equal(dayValue(dayStart('2026-06-21')!), '2026-06-21');
    assert.equal(dayStart('21.6.'), null);
    // a room with windows to the west and the south, a room without a window, a terrace
    const sc = scene([
        floor(
            [
                { id: 'live', points: rect(0, 0, 6, 6) },
                { id: 'store', points: rect(6, 0, 8, 6) },
            ],
            [
                southWindow('s', 'live', 2, 4, 6),
                { ...southWindow('w', 'live', 2, 4, 6), p0: [0, 4], p1: [0, 2], n: [1, 0] },
            ],
            [{ id: 't', type: 'terrace', points: rect(0, 6.5, 6, 9) }],
        ),
    ]);
    const result = sunHours(sc, [step(180, 30, 1)], true);
    const rows = sunRows(
        [
            {
                id: 'eg',
                name: 'EG',
                rooms: [
                    { id: 'store', name: 'Abstellraum' },
                    { id: 'live', name: 'Wohnen' },
                ],
                outdoor: [{ id: 't', type: 'terrace', name: '' }],
            },
        ],
        sc.windows,
        result,
        0,
        a => a.name || a.type,
    );
    assert.deepEqual(
        rows[0].rows.map(r => [r.name, r.dirs.join(), r.day?.minutes ?? null]),
        [
            ['Wohnen', 's,w', 10],
            ['terrace', '', 10],
            ['Abstellraum', '', null],
        ],
    );
});

test('a boat: an open deck is lit like an area, a hatch lights the cabin below, a low wall stays low', () => {
    assert.equal(openRoom({ points: rect(0, 0, 4, 4), wall_heights: [[0, 0.4], 0.1, 0.45, 0] }), true);
    assert.equal(openRoom({ points: rect(0, 0, 4, 4), wall_heights: [0.1, null, 0.1, 0.1] }), false);
    assert.equal(openRoom({ points: rect(0, 0, 4, 4), wall_heights: [0.1, 0.1, 0.1] }), false);
    assert.equal(openRoom({ points: rect(0, 0, 4, 4) }), false);
    const boat = (deckWalls: SunFloorIn['rooms'][number]['wall_heights']): SunFloorIn[] => [
        { id: 'ud', elevation: -2, height: 2, rooms: [{ id: 'cabin', points: rect(0, 0, 4, 4) }], outdoor: [], walls: [], openings: [] },
        {
            id: 'dk',
            elevation: 0,
            height: 1.8,
            rooms: [{ id: 'deck', points: rect(0, 0, 4, 4), wall_heights: deckWalls }],
            outdoor: [],
            walls: [{ points: rect(0, -0.1, 4, 0), height: 0.1 }],
            openings: [],
            hatches: [{ id: 'h', x: 2, z: 2, w: 0.5, d: 0.5, rotation: 30 }],
        },
    ];
    const open = scene(boat([0.1, 0.1, 0.1, 0.1]));
    // the coaming as high as it is, not as the floor
    assert.ok(open.shade.prisms.some(p => p.y0 === 0 && Math.abs(p.y1 - 0.1) < 1e-9));
    assert.equal(open.windows.length, 1);
    assert.deepEqual([open.windows[0].floor, open.windows[0].room, open.windows[0].hatch], ['ud', 'cabin', true]);
    // the sun low in the north, over the coaming
    const r = sunHours(open, [step(0, 10, 1)], true);
    assert.ok(r.open.has('dk:deck'));
    assert.equal(r.rooms.get('dk:deck')?.minutes, 10);
    assert.equal(r.rooms.get('ud:cabin')?.minutes, 10);
    const rows = sunRows(
        [
            { id: 'ud', name: 'UD', rooms: [{ id: 'cabin', name: 'Kabine' }], outdoor: [] },
            { id: 'dk', name: 'DK', rooms: [{ id: 'deck', name: 'Deck' }], outdoor: [] },
        ],
        open.windows,
        r,
        0,
        a => a.type,
    );
    assert.deepEqual(
        rows.flatMap(f => f.rows.map(x => [x.name, x.open, x.hatch, x.roof])),
        [
            ['Kabine', false, true, false],
            ['Deck', true, false, false],
        ],
    );
    // a closed room on deck: no sun through the hatch, the deck is no area
    const closed = sunHours(scene(boat(null)), [step(0, 10, 1)], true);
    assert.equal(closed.open.size, 0);
    assert.equal(closed.rooms.get('ud:cabin')?.minutes, 0);
});
