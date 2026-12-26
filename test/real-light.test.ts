// The light of the style "Homely real" (frontend/vendor-ext/real-light.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import {
    lampPower,
    LEAST,
    lightObject,
    realDay,
    realGrid,
    realLight,
    RealMap,
    unlight,
    zoneDaylight,
    type RealIn,
    type V3,
} from '../frontend/vendor-ext/real-light';

const sum = (c: ArrayLike<number>): number => c[0] + c[1] + c[2];
const box = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

/** Two rooms of 4 × 4 m with a door between them at x = 4; the window is in the first one at z = 0. */
const plan = (more: Partial<RealIn> = {}): RealIn => ({
    rooms: [
        { points: box(0, 0, 4, 4), zone: 0 },
        { points: box(4.1, 0, 8.1, 4), zone: 1 },
    ],
    windows: [{ x: 2, z: 0.1, area: 1.6, zone: 0 }],
    doors: [{ x: 4.05, z: 2, a: 0, b: 1, open: 0, axis: [0, 1], width: 0.9 }],
    lamps: [],
    out: [1, 1, 1],
    cell: 0.1,
    ...more,
});

function at(input: RealIn, x: number, z: number): V3 {
    const g = realGrid(input.rooms, input.cell)!;
    const l = realLight(g, input);
    const n = (Math.floor((z - g.z0) / g.cell) * g.w + Math.floor((x - g.x0) / g.cell)) * 3;
    return [l[n], l[n + 1], l[n + 2]];
}

test('the light outside: neutral at noon, warm when the sun is low, cold under clouds, dark blue at night', () => {
    const ratio = (c: V3): number => c[0] / c[2];
    const noon = realDay(16, 0);
    assert.ok(Math.abs(ratio(noon.light) - 1) < 0.1);
    assert.ok(ratio(realDay(2, 0).light) > 1.6);
    assert.ok(ratio(realDay(16, 1).light) < 0.9);
    assert.ok(sum(realDay(16, 1).light) < sum(noon.light) * 0.6);
    const night = realDay(-30, 0);
    assert.ok(ratio(night.light) < 0.7 && sum(night.light) < 0.25);
    assert.equal(night.night, 1);
    assert.equal(noon.night, 0);
    assert.match(night.bg[0], /^#[0-9a-f]{6}$/);
    // no sun entity: by day
    assert.equal(realDay(null, 0).night, 0);
});

test('the light grows without a jump from night to noon', () => {
    let last = 0;
    for (let el = -12; el <= 40; el += 0.5) {
        const now = sum(realDay(el, 0).light);
        assert.ok(now >= last - 0.02 && now - last < 0.25, `${el}: ${last} → ${now}`);
        last = now;
    }
});

test('a room is lighter at its window, a room without one gets light through an open door only', () => {
    assert.ok(sum(at(plan(), 2, 0.5)) > sum(at(plan(), 2, 3.7)) * 1.2);
    assert.ok(Math.abs(sum(at(plan(), 6, 2)) - sum(LEAST)) < 1e-6);
    const open = plan({ doors: [{ x: 4.05, z: 2, a: 0, b: 1, open: 1, axis: [0, 1], width: 0.9 }] });
    assert.ok(sum(at(open, 4.5, 2)) > sum(LEAST) * 2);
    assert.ok(sum(at(open, 6, 2)) < sum(at(open, 2, 2)));
});

test('a closed blind darkens the room, never below the least light', () => {
    const dark = plan({ windows: [{ x: 2, z: 0.1, area: 0, zone: 0 }] });
    at(dark, 2, 2).forEach((v, i) => assert.ok(Math.abs(v - LEAST[i]) < 1e-6));
});

test('a lamp lights its room in its colour, not the one behind a closed door', () => {
    const night = plan({
        out: realDay(-30, 0).light,
        lamps: [{ x: 2, z: 2, color: [1, 0.6, 0.3], level: 1, zone: 0 }],
    });
    const c = at(night, 2, 2);
    assert.ok(c[0] > c[1] && c[1] > c[2] && sum(c) > sum(at(night, 0.3, 0.3)));
    assert.ok(sum(at(night, 6, 2)) < 0.3);
});

test('a spot is weaker than a ceiling lamp and lights less of the room, three do not make it day', () => {
    const night = realDay(-30, 0).light;
    const lit = (kind: string, xs: number[]): RealIn =>
        plan({
            out: night,
            lamps: xs.map(x => ({
                x,
                z: 0.5,
                color: [1, 1, 1] as V3,
                level: lampPower(kind, 1),
                zone: 0,
                beam: kind === 'spot',
            })),
        });
    assert.ok(sum(at(lit('spot', [2]), 2, 0.5)) < sum(at(lit('ceiling', [2]), 2, 0.5)) * 0.5);
    const three = lit('spot', [1, 2, 3]);
    assert.ok(sum(at(three, 2, 3.7)) < sum(at(lit('ceiling', [2]), 2, 3.7)) * 0.8);
    assert.ok(sum(at(three, 2, 0.5)) > sum(at(three, 2, 3.7)) * 1.8);
});

test('light falls through an open door as a fan: no step at the sill, brighter before the door than beside it', () => {
    const door = { x: 4.05, z: 2, a: 0, b: 1, open: 1, axis: [0, 1] as [number, number], width: 0.9 };
    const open = plan({ doors: [door] });
    const before = sum(at(open, 3.7, 2));
    assert.ok(Math.abs(sum(at(open, 4.3, 2)) - before) < before * 0.12);
    assert.ok(sum(at(open, 4.5, 2)) > sum(at(open, 5.5, 2)) * 1.25);
    assert.ok(sum(at(open, 4.5, 2)) > sum(at(open, 4.5, 3.6)) * 1.5);
    // half open: less of it, and the bright room gets nothing back
    assert.ok(sum(at(plan({ doors: [{ ...door, open: 0.5 }] }), 4.5, 2)) < sum(at(open, 4.5, 2)));
    assert.deepEqual(at(open, 2, 2), at(plan(), 2, 2));
    // the wall over the door is lit from behind: it keeps only the light of its own room
    const grid = realGrid(open.rooms, open.cell)!;
    const wall = new Float32Array(grid.w * grid.h).fill(1);
    realLight(grid, open, wall);
    const keeps = (x: number, z: number): number =>
        wall[Math.floor((z - grid.z0) / grid.cell) * grid.w + Math.floor((x - grid.x0) / grid.cell)];
    assert.ok(keeps(4.25, 2) < 0.8 && keeps(6, 2) === 1 && keeps(2, 2) === 1);
});

test('light through doors does not add up: no spot is brighter than the brighter of both rooms', () => {
    const doors: RealIn['doors'] = [
        { x: 4.05, z: 1.6, a: 0, b: 1, open: 1, axis: [0, 1], width: 0.9 },
        { x: 4.05, z: 2.6, a: 0, b: 1, open: 1, axis: [0, 1], width: 0.9 },
    ];
    for (const level of [0, 0.3, 0.8]) {
        const lamps = [{ x: 4.6, z: 2.1, color: [1, 1, 1] as V3, level, zone: 1 }];
        const open = plan({ doors, lamps });
        const own = plan({ doors: doors.map(d => ({ ...d, width: 0 })), lamps });
        const there = Math.max(sum(at(open, 3.65, 1.6)), sum(at(open, 3.65, 2.6)));
        for (let x = 4.15; x < 8; x += 0.2) {
            for (let z = 0.1; z < 4; z += 0.2) {
                assert.ok(sum(at(open, x, z)) <= Math.max(there, sum(at(own, x, z))) + 1e-5, `${level}: ${x}, ${z}`);
            }
        }
    }
});

test('rooms do not light each other up through their doors', () => {
    const doors: RealIn['doors'] = [{ x: 4.05, z: 2, a: 0, b: 1, open: 1, axis: [0, 1], width: 0.9 }];
    const area = new Map([
        [0, 16],
        [1, 16],
    ]);
    const all = zoneDaylight({ windows: plan().windows, doors }, area);
    const alone = zoneDaylight({ windows: plan().windows, doors: [] }, area);
    assert.equal(all.get(0)!.level, alone.get(0)!.level);
});

test('the map is drawn anew only when something changed, and follows its floor', () => {
    const map = new RealMap();
    let drawn = 0;
    const input = (): RealIn => {
        drawn++;
        return plan();
    };
    assert.equal(map.update('a', input), true);
    assert.equal(map.update('a', input), false);
    assert.equal(drawn, 1);
    map.place(10, 0);
    assert.ok(Math.abs(map.uniforms.uFp3dRealBox.value.x - 9) < 1e-6);
    assert.equal(realGrid([], 0.1), null);
});

test('an own model takes the light of its room and gives its shared material back', () => {
    const shared = new MeshBasicMaterial({ color: 0xffffff });
    const [a, b] = [0, 1].map(() => new Group().add(new Mesh(new BoxGeometry(), shared)));
    lightObject(a, [0.5, 0.4, 0.3]);
    lightObject(a, [0.2, 0.1, 0.05]);
    lightObject(b, [1, 1, 1]);
    const color = (g: Group): number => ((g.children[0] as Mesh).material as MeshBasicMaterial).color.r;
    assert.ok(Math.abs(color(a) - 0.2) < 1e-6 && Math.abs(color(b) - 1) < 1e-6 && shared.color.r === 1);
    unlight(a);
    assert.equal((a.children[0] as Mesh).material, shared);
    const map = new RealMap();
    assert.equal(map.at(2, 2), null);
    map.update('a', plan);
    assert.ok(sum(map.at(2, 1)!) > sum(LEAST));
    assert.equal(map.at(99, 0), null);
});

test('the sky behind the house is one hue from top to bottom: never blue above and warm below', () => {
    const rgb = (c: string): number[] => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    for (let el = -12; el <= 30; el++) {
        for (const cloud of [0, 0.5, 1]) {
            for (const c of realDay(el, cloud).bg.map(rgb)) {
                assert.ok(c[2] >= c[0], `${el}° ${cloud}: ${c.join()}`);
            }
        }
    }
});
