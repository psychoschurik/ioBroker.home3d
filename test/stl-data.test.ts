import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    STL_DEFAULTS,
    STL_SLAB,
    layoutStl,
    stlBinary,
    stlFileName,
    stlParts,
    stlWarnings,
    wallMm,
    type StlFloorIn,
    type StlOptions,
    type StlTools,
} from '../frontend/vendor-ext/stl-data';

/** A box as triangles in three's axes (y up), each face turned outwards. */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
    const p = (x: number, y: number, z: number): number[] => [x, y, z];
    const quad = (a: number[], b: number[], c: number[], d: number[]): number[] => [...a, ...b, ...c, ...a, ...c, ...d];
    const [a, b, c, d] = [p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)];
    const [e, f, g, h] = [p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1)];
    return [
        ...quad(a, b, c, d),
        ...quad(e, h, g, f),
        ...quad(a, e, f, b),
        ...quad(d, c, g, h),
        ...quad(a, d, h, e),
        ...quad(b, f, g, c),
    ];
}

/** A room top at y 0: two triangles facing up (counter-clockwise seen from above in three: x, then −z). */
const top = (x0: number, z0: number, x1: number, z1: number): number[] => [
    ...[x0, 0, z0, x0, 0, z1, x1, 0, z1],
    ...[x0, 0, z0, x1, 0, z1, x1, 0, z0],
];

const floors: (StlFloorIn & { height: number })[] = [
    { id: 'og', name: 'OG', elevation: 2.7, height: 2.5, rooms: [1] },
    { id: 'eg', name: 'EG', elevation: 0, height: 2.5, rooms: [1] },
    { id: 'dg', name: 'Dach', elevation: 5.4, height: 2.5, rooms: [] },
];

function tools(seen: { keep?: (t: string) => boolean; outdoor?: boolean } = {}): StlTools {
    return {
        floor: (_f, outdoor, keep) => {
            seen.keep = keep;
            seen.outdoor = outdoor;
            // the room top 10 × 8 m and a wall 10 m long, 0.2 m thick, 2.5 m high
            return { floor: top(0, 0, 10, 8), tops: [[0, 2]], walls: box(0, 0, 0, 10, 2.5, 0.2) };
        },
        roof: () => [
            { floor: 'og', tris: box(-0.5, 5.2, -0.5, 10.5, 7, 8.5) },
            { floor: 'eg', tris: box(10, 2.5, 0, 12, 2.7, 4) },
            { floor: 'gone', tris: box(0, 0, 0, 1, 1, 1) },
        ],
    };
}

const opts = (o: Partial<StlOptions> = {}): StlOptions => ({ ...STL_DEFAULTS, ...o });

test('the pieces: floors lowest first with their slab underneath, the roof on its own', () => {
    const seen: { keep?: (t: string) => boolean; outdoor?: boolean } = {};
    const parts = stlParts(floors, opts(), tools(seen));
    // the attic without rooms is left out; the roof parts of floors left out too
    assert.deepEqual(
        parts.map(p => p.id),
        ['eg', 'og', 'roof'],
    );
    // 2 top + 2 underside + 12 wall triangles
    assert.equal(parts[1].tris.length / 9, 16);
    const ys = new Set<number>();
    for (let i = 1; i < parts[1].tris.length; i += 3) {
        ys.add(Math.round(parts[1].tris[i] * 100) / 100);
    }
    assert.deepEqual([...ys].sort((a, b) => a - b), [2.5, 2.7, 5.2]);
    assert.equal(Math.round((2.7 - STL_SLAB) * 100) / 100, 2.5);
    // the underside faces down: its normal's y is negative
    const t = parts[1].tris.slice(18, 27);
    const u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
    const w = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
    assert.ok(u[2] * w[0] - u[0] * w[2] < 0);
    // the roof: the two parts of the kept floors in one piece
    assert.equal(parts[2].tris.length / 9, 24);
    // stairs and railings stay without the furniture, notes never
    assert.equal(seen.outdoor, false);
    assert.equal(seen.keep!('stairs'), true);
    assert.equal(seen.keep!('railing'), true);
    assert.equal(seen.keep!('sofa'), false);
    stlParts(floors, opts({ furniture: true, outdoor: true }), tools(seen));
    assert.equal(seen.keep!('sofa'), true);
    assert.equal(seen.keep!('note'), false);
    assert.equal(seen.outdoor, true);
    // a floor left out, no roof
    assert.deepEqual(
        stlParts(floors, opts({ skip: ['eg'], roof: false }), tools()).map(p => p.id),
        ['og'],
    );
});

test('laid out in millimetres, z up, the lowest corner at 0', () => {
    const parts = stlParts(floors, opts({ roof: false }), tools());
    const m = layoutStl(parts, 100, 'house');
    // 10 m × 8 m × (5.2 − (−0.2)) m at 1:100
    assert.deepEqual(m.size, [100, 80, 54]);
    assert.deepEqual(m.largest, m.size);
    assert.equal(m.parts, 2);
    assert.equal(m.count, 32);
    let min = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < m.tris.length; i++) {
        min = Math.min(min, m.tris[i]);
        if (i % 3 === 2) {
            maxZ = Math.max(maxZ, m.tris[i]);
        }
    }
    assert.equal(Math.round(min * 1000), 0);
    assert.equal(Math.round(maxZ * 10) / 10, 54);
    // the plan's south (z 8 m) lies at the front (y 0), its north at the back
    const wall = layoutStl([{ id: 'w', name: 'w', tris: new Float32Array(box(0, 0, 7.8, 1, 1, 8)) }], 100, 'house');
    assert.deepEqual(wall.size, [10, 2, 10]);
    // a triangle without area is dropped
    const flat = new Float32Array([...box(0, 0, 0, 1, 1, 1), 0, 0, 0, 1, 0, 0, 2, 0, 0]);
    assert.equal(layoutStl([{ id: 'f', name: 'f', tris: flat }], 50, 'house').count, 12);
    assert.equal(layoutStl([], 100, 'house').count, 0);
});

test('the floors side by side, each on the bed, 10 mm apart', () => {
    const parts = stlParts(floors, opts(), tools());
    const m = layoutStl(parts, 100, 'floors');
    assert.equal(m.parts, 3);
    // EG 100 mm + 10 + OG 100 + 10 + roof (−0.5 … 12 m: 125 mm)
    assert.deepEqual(m.size[0], 100 + 10 + 100 + 10 + 125);
    // every piece stands on z 0: the floors 27 mm high (−0.2 … 2.5 m), the roof (2.5 … 7 m) 45 mm
    assert.equal(m.size[2], 45);
    assert.deepEqual(m.largest, [125, 90, 45]);
    // at 1:200 the gap stays 10 mm
    assert.equal(layoutStl(parts, 200, 'floors').size[0], 50 + 10 + 50 + 10 + 62.5);
});

test('the binary file: header, count, 50 bytes a triangle, normals', () => {
    const tris = layoutStl([{ id: 'b', name: 'b', tris: new Float32Array(box(0, 0, 0, 1, 1, 1)) }], 100, 'house').tris;
    const buf = stlBinary(tris, 'Haus Müller');
    assert.equal(buf.byteLength, 84 + 12 * 50);
    const v = new DataView(buf);
    const head = String.fromCharCode(...new Uint8Array(buf, 0, 11));
    assert.equal(head, 'Haus M?ller');
    assert.notEqual(head.slice(0, 5), 'solid');
    assert.equal(v.getUint32(80, true), 12);
    // each normal has length 1 and points away from the box's middle (5, 5, 5 mm)
    for (let t = 0; t < 12; t++) {
        const o = 84 + t * 50;
        const n = [0, 1, 2].map(i => v.getFloat32(o + i * 4, true));
        assert.equal(Math.round(Math.hypot(...n) * 1000), 1000);
        const c = [0, 1, 2].map(i => (v.getFloat32(o + 12 + i * 4, true) + v.getFloat32(o + 24 + i * 4, true) + v.getFloat32(o + 36 + i * 4, true)) / 3);
        assert.ok(n[0] * (c[0] - 5) + n[1] * (c[1] - 5) + n[2] * (c[2] - 5) > 0, `triangle ${t}`);
        assert.equal(v.getUint16(o + 48, true), 0);
    }
});

test('file name, wall thickness, hints', () => {
    assert.equal(stlFileName('Haus Müller', 100), 'Haus Müller-1-100.stl');
    assert.equal(stlFileName('a/b:c', 87), 'a b c-1-87.stl');
    assert.equal(stlFileName('', 50), 'home3d-1-50.stl');
    assert.equal(stlFileName(null, 160), 'home3d-1-160.stl');
    assert.equal(wallMm(0.12, 100), 1.2);
    assert.equal(wallMm(0.12, 200), 0.6);
    const model = { tris: new Float32Array(9), size: [300, 100, 50] as [number, number, number], count: 1, parts: 2, largest: [200, 100, 50] as [number, number, number] };
    assert.deepEqual(stlWarnings(model, 0.12, 100), { big: false, thin: null });
    assert.deepEqual(stlWarnings(model, 0.12, 200), { big: false, thin: 0.6 });
    assert.deepEqual(stlWarnings({ ...model, largest: [260, 100, 50] }, 0.2, 100), { big: true, thin: null });
});

test('the 3D print\'s texts are there in every language of the 3D view, with their placeholders', () => {
    const tasks = readFileSync(join(__dirname, '..', 'tasks.ts'), 'utf8');
    const block = /const STL_TEXTS[^{]*\{([\s\S]*?)\n\};/.exec(tasks)![1];
    const texts = new Map<string, string[]>();
    for (const m of block.matchAll(/^ {4}(stl_[a-z_]+): \[([\s\S]*?)\],?$/gm)) {
        texts.set(m[1], [...new Set(m[2].match(/\{[a-z]+\}/g) ?? [])]);
    }
    assert.equal(texts.size, 17);
    const form = readFileSync(join(__dirname, '..', 'frontend/vendor-ext/stl-form.ts'), 'utf8');
    for (const [, key] of form.matchAll(/t\('(stl_[a-z_]+)'/g)) {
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
