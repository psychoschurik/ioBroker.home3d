import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { bowlOutline, isWallToilet, LID, PLATE, wallToilet, type ToiletDraw } from '../frontend/vendor-ext/wall-toilet';

type P = [number, number];
interface Solid {
    kind: 'box' | 'prism' | 'hull';
    lo: P[];
    hi: P[];
    y0: number;
    y1: number;
}

function draw(w: number, d: number, h: number, base = 0): Solid[] {
    const out: Solid[] = [];
    const b: ToiletDraw = {
        box: (x0, x1, y0, y1, z0, z1) => {
            const r: P[] = [
                [x0, z0],
                [x0, z1],
                [x1, z1],
                [x1, z0],
            ];
            assert.ok(x1 > x0 && z1 > z0, 'a box with a size');
            out.push({ kind: 'box', lo: r, hi: r, y0, y1 });
        },
        prism: (pts, y0, y1) => out.push({ kind: 'prism', lo: pts, hi: pts, y0, y1 }),
        hull: (lo, hi, y0, y1) => out.push({ kind: 'hull', lo, hi, y0, y1 }),
    };
    wallToilet(b, { white: 1, whiteTop: 2, metal: 3, dark: 4 }, w, d, h, base);
    return out;
}

const pack = JSON.parse(readFileSync(join(__dirname, '../frontend/public/packs/furniture.json'), 'utf8')) as {
    packs: { id: string; items: { id: string; size: [number, number, number] }[] }[];
};
const sizes = pack.packs.flatMap(p => p.items.filter(i => isWallToilet(`pack:${p.id}:${i.id}`)).map(i => i.size));

test('wall-hung toilet: the two pieces of the bathroom pack, no other', () => {
    assert.equal(sizes.length, 2);
    for (const type of [
        'wc',
        'pack:home3d.bath:toilet_close',
        'pack:home3d.own:toilet_hung',
        'pack:home3d.bath:wc_wall_washdown',
    ]) {
        assert.ok(!isWallToilet(type), type);
    }
});

test('wall-hung toilet: inside its size, free of the floor, every solid upright', () => {
    for (const [w, d, h] of [...sizes, [0.3, 0.4, 0.7], [0.6, 0.8, 1.2]] as [number, number, number][]) {
        for (const s of draw(w, d, h)) {
            assert.ok(s.y1 > s.y0 && s.y0 > 0.05 && s.y1 <= h + 1e-9, `${s.kind} ${s.y0}–${s.y1}`);
            assert.equal(s.lo.length, s.hi.length);
            for (const [x, z] of [...s.lo, ...s.hi]) {
                assert.ok(Math.abs(x) <= w / 2 + 1e-9 && Math.abs(z) <= d / 2 + 1e-9, `${s.kind} ${x} ${z}`);
            }
        }
    }
});

test('wall-hung toilet: the bowl is closed from its underside to the rim and hangs at the wall', () => {
    const bowl = draw(0.4, 0.55, 1).filter(s => s.y1 <= 0.4 + 1e-9);
    bowl.slice(1).forEach((s, i) => {
        assert.ok(Math.abs(s.y0 - bowl[i].y1) < 1e-9);
        assert.deepEqual(s.lo, bowl[i].hi);
    });
    for (const s of bowl) {
        assert.equal(Math.min(...s.lo.map(p => p[1])), -0.275);
    }
});

test('wall-hung toilet: seat height and flush plate keep their measures', () => {
    for (const h of [0.9, 1, 1.2]) {
        const all = draw(0.4, 0.55, h);
        assert.ok(all.some(s => s.kind === 'hull' && s.y1 === LID[1]));
        const plate = all.filter(s => s.y1 === h);
        assert.equal(plate.length, 1);
        assert.ok(Math.abs(plate[0].y1 - plate[0].y0 - PLATE.h) < 1e-9);
    }
    // too low for a flush plate: only the bowl
    assert.ok(draw(0.4, 0.55, 0.5).every(s => s.y1 <= LID[1]));
    // on a pedestal everything goes up with it
    assert.ok(
        Math.abs(
            Math.min(...draw(0.4, 0.55, 1, 0.2).map(s => s.y0)) - Math.min(...draw(0.4, 0.55, 1).map(s => s.y0)) - 0.2,
        ) < 1e-9,
    );
});

test('wall-hung toilet: the outline is convex, straight at the wall and round at the front', () => {
    const o = bowlOutline(0.36, 0.55, 0, 0.55);
    assert.deepEqual(
        [o[0], o.at(-1)],
        [
            [-0.18, -0.275],
            [0.18, -0.275],
        ],
    );
    assert.ok(Math.abs(Math.max(...o.map(p => p[1])) - 0.275) < 1e-9);
    const turn = o.map((p, i) => {
        const q = o[(i + 1) % o.length];
        const r = o[(i + 2) % o.length];
        return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    });
    assert.ok(turn.every(t => t <= 1e-9) || turn.every(t => t >= -1e-9));
});
