// The hem on the floor along the walls (frontend/vendor-ext/wall-shade.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { drawHems, type HemEdge, type HemPart, type Vec2 } from '../frontend/vendor-ext/wall-shade';

const W = 0.42;
const draw = (parts: HemPart[], edges: HemEdge[] = parts): Vec2[] => {
    const out: Vec2[] = [];
    drawHems(parts, edges, W, p => out.push(...p));
    return out;
};
const same = (p: Vec2, q: Vec2): boolean => p[0] === q[0] && p[1] === q[1];
const part = (a: Vec2, b: Vec2, cutA = false, cutB = false): HemPart => ({ a, b, cutA, cutB });

test('along a wall the hem keeps its width, beside an opening it runs out in a curve', () => {
    assert.equal(draw([part([0, 0], [3, 0])]).length, 6);
    const end = draw([part([0, 0], [3, 0], false, true)]);
    assert.ok(end.some(p => p[0] > 3.4) && end.some(p => Math.abs(p[1] + W) < 1e-9));
    assert.ok(end.filter(p => p[0] > 3).every(p => Math.hypot(p[0] - 3, p[1]) <= W + 1e-9));
});

test('a short piece between a corner and a door casts no bar into the room', () => {
    // a long wall, its outer corner at (3, 0), 10 cm of wall around the corner, then a door
    const long = part([0, 0], [3, 0]);
    const stub = part([3, 0], [3, 0.1], false, true);
    const all = draw([long, stub], [long, { a: [3, 0], b: [3, 2] }]);
    assert.ok(all.every(p => p[0] <= 3 + 0.1 + 1e-9));
    assert.ok(all.some(p => Math.abs(p[1] + W) < 1e-9));
});

test('an outer corner between two long walls is filled once', () => {
    const one = part([0, 0], [3, 0]);
    const two = part([3, 0], [3, 3]);
    assert.equal(draw([one, two]).length, 2 * 6 + 5 * 3);
});

/** How dark a spot is (1 at a wall … 0), all hems over it multiplied as the shadow layer does. */
function darkness(parts: HemPart[], at: Vec2): { light: number; layers: number } {
    let light = 1;
    let layers = 0;
    drawHems(parts, parts, W, ([p, q, r], dark) => {
        const area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const v = ((at[0] - p[0]) * (r[1] - p[1]) - (at[1] - p[1]) * (r[0] - p[0])) / area;
        const u = ((q[0] - p[0]) * (at[1] - p[1]) - (q[1] - p[1]) * (at[0] - p[0])) / area;
        if (v > 1e-6 && u > 1e-6 && u + v < 1 - 1e-6) {
            light *= 1 - (dark[0] * (1 - u - v) + dark[1] * v + dark[2] * u);
            layers++;
        }
    });
    return { light, layers };
}
const deg = (a: number): number => (a * Math.PI) / 180;
/** Two long walls with a corner in (0, 0); the outline turns there by `bend` degrees (negative: into the room). */
const corner = (bend: number): HemPart[] => [
    part([-3, 0], [0, 0]),
    part([0, 0], [3 * Math.cos(deg(bend)), 3 * Math.sin(deg(bend))]),
];

test('at a slanting inner corner the hems meet halfway: no spot lies under both, none is left out', () => {
    for (const bend of [-20, -45, -63, -80]) {
        const walls = corner(bend);
        // the room lies between the second wall and the first one, seen from the corner
        for (let k = 1; k < 20; k++) {
            const a = deg(bend) - deg(((180 + bend) * (k + 0.03)) / 20);
            const at: Vec2 = [Math.cos(a) * 0.1, Math.sin(a) * 0.1];
            assert.equal(darkness(walls, at).layers, 1, `${bend}: ${k}`);
        }
        const mid = deg(bend) - deg(180 + bend) / 2;
        const spot = (off: number): Vec2 => [Math.cos(mid + off) * 0.15, Math.sin(mid + off) * 0.15];
        assert.ok(
            Math.abs(darkness(walls, spot(0.01)).light - darkness(walls, spot(-0.01)).light) < 0.02,
            `${bend}: edge`,
        );
        assert.ok(darkness(walls, spot(0.01)).light < 1);
    }
});

test('a right inner corner stays as it was: both hems whole', () => {
    assert.equal(draw(corner(-90)).length, 2 * 6);
    assert.equal(darkness(corner(-90), [-0.1, -0.12]).layers, 2);
});

test('round a slanting outer corner the shadow turns only as far as the wall does', () => {
    for (const bend of [15, 45, 70, 130]) {
        for (let k = 1; k < 40; k++) {
            const a = deg(-180 + ((180 + bend) * (k + 0.03)) / 40);
            const at: Vec2 = [Math.cos(a) * 0.2, Math.sin(a) * 0.2];
            assert.equal(darkness(corner(bend), at).layers, 1, `${bend}: ${k}`);
        }
    }
});

test('a short piece between two slanting inner corners leaves no overlap', () => {
    const walls = [part([-3, 0], [0, 0]), part([0, 0], [0.05, -0.05]), part([0.05, -0.05], [0.05, -3])];
    for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 12; j++) {
            const at: Vec2 = [0.03 - i * 0.031, -0.083 - j * 0.033];
            // the first and the last wall stand at a right angle: only those two may lie over each other
            assert.ok(darkness(walls, at).layers <= 2);
        }
    }
});

test('a slight bend does not count as the end of a short piece of wall', () => {
    const bent = [part([-3, 0], [0, 0]), part([0, 0], [0.1, 0.02]), part([0.1, 0.02], [3, 1.2])];
    assert.ok(draw(bent).some(p => p[0] > 0 && p[0] < 0.2 && p[1] < -0.38));
});

test('a door up to the end of its wall: the hem of the piece that goes on runs out softly there', () => {
    // the wall goes straight on after the corner point, but all of that stretch is a door
    const piece = part([0, 0], [1, 0]);
    const door: HemEdge = { a: [-0.9, 0], b: [0, 0] };
    assert.ok(draw([piece], [door, piece]).some(p => p[0] < -0.4));
    assert.ok(draw([piece], [piece]).every(p => p[0] >= 0));
    // also when the door stands at a slant, but not at a right inner corner: there the other wall stops it
    const slant = draw([piece], [{ a: [-0.6, -0.6], b: [0, 0] }, piece]);
    assert.ok(slant.some(p => p[0] < -0.25));
    // only in front of the door, not beyond its line
    assert.ok(slant.every(p => p[1] - p[0] <= 1e-9));
    assert.ok(draw([piece], [{ a: [0, -0.9], b: [0, 0] }, piece]).every(p => p[0] >= 0));
});

test('at a sharp inner corner no hem reaches through the other wall', () => {
    for (const bend of [-110, -140]) {
        const e: Vec2 = [Math.cos(deg(bend)), Math.sin(deg(bend))];
        const n: Vec2 = [e[1], -e[0]];
        const [one, two] = corner(bend);
        drawHems([one, two], [one, two], W, p =>
            p.forEach(v => assert.ok(v[1] <= 1e-9 && v[0] * n[0] + v[1] * n[1] >= -1e-9, `${bend}: ${v.join()}`)),
        );
    }
});

test('walls meet halfway also across a piece of a few centimetres that has no hem of its own', () => {
    const one = part([-3, 0], [0, 0]);
    const small: HemEdge = { a: [0, 0], b: [0.04, 0] };
    const two = part([0.04, 0], [2, -1.96]);
    /** How far the first wall's hem goes at its full depth: to its end, or only to the line between the walls. */
    const reach = (edges: HemEdge[]): number => {
        let most = -Infinity;
        drawHems([one, two], edges, W, p => {
            if (p.some(v => same(v, one.a))) {
                p.forEach(v => (most = Math.abs(v[1] + W) < 1e-6 ? Math.max(most, v[0]) : most));
            }
        });
        return most;
    };
    assert.ok(reach([one, two]) > -0.01);
    assert.ok(reach([one, small, two]) < -0.1);
});

test('a stub between a wide inner corner and a door cuts no wedge out of the hem beside it', () => {
    const wall = part([-3, 0], [0, 0]);
    const stub = part([0, 0], [0.05, -0.05], false, true);
    /** How far a point lies beyond the door's line, away from the room. */
    const beyond = (p: Vec2): number => (p[0] + p[1]) / Math.SQRT2;
    // only the wall is left, running out in a curve at the door
    const drawn = draw([wall, stub]);
    assert.equal(drawn.filter(p => same(p, [-3, 0])).length, 2);
    assert.ok(drawn.some(p => p[0] > 0.25 && p[1] < -0.25));
    // without a wall behind the door the curve ends at the door's line
    assert.ok(drawn.every(p => beyond(p) <= 1e-9));
    // the wall is 12 cm thick: the curve lies on the sill, not on the floor of the next room
    const face: HemEdge = { a: [2.17, -2], b: [0.17, 0] };
    const sill = draw([wall, stub], [wall, stub, face]);
    assert.ok(sill.some(p => beyond(p) > 0.05));
    assert.ok(sill.every(p => beyond(p) <= 0.17 / Math.SQRT2 + 1e-9));
    // the same with the door before the wall
    const mirrored = draw([part([-0.05, -0.05], [0, 0], true, false), part([0, 0], [3, 0])]);
    assert.ok(mirrored.every(p => (p[1] - p[0]) / Math.SQRT2 <= 1e-9));
    assert.ok(mirrored.some(p => p[0] < -0.25 && p[1] < -0.25));
});

test('beside a door the hem goes on over the sill up to the middle of the wall', () => {
    // a wall with the room below it (y < 0), a door from x = 3 on; the other face of the wall 12 cm above
    const wall = part([0, 0], [3, 0], false, true);
    const face: HemEdge = { a: [5, 0.12], b: [0, 0.12] };
    assert.ok(draw([wall]).every(p => p[1] <= 1e-9));
    const drawn = draw([wall], [wall, face]);
    assert.ok(drawn.some(p => p[0] > 3.05 && p[1] > 0.05));
    assert.ok(drawn.every(p => p[1] <= 0.06 + 1e-9));
    // never back over the wall itself
    assert.ok(drawn.filter(p => p[1] > 1e-9).every(p => p[0] >= 3 - 1e-9));
});

test('a door that begins in a slanted inner corner: the hem before it ends at the door\'s line', () => {
    // the wall runs to (0, 0), the room below it; from there the wall with the door turns 45 degrees into the room
    const wall = part([-3, 0], [0, 0]);
    const door: HemEdge = { a: [0, 0], b: [2, -2] };
    const drawn = draw([wall], [wall, door]);
    assert.ok(drawn.some(p => p[0] > 0.2 && p[1] < -0.2));
    assert.ok(drawn.every(p => p[0] + p[1] <= 1e-9));
});

test('at a sharp inner corner the hem does not reach through a wall that begins with a door', () => {
    // the room below the wall; at (0, 0) the next wall turns back sharply into the room and begins with a door
    const wall = part([-3, 0], [0, 0]);
    const next: HemEdge = { a: [0, 0], b: [-2, -2] };
    const drawn = draw([wall], [wall, next]);
    assert.ok(drawn.length > 0);
    assert.ok(drawn.every(p => p[0] - p[1] <= 1e-9));
    // without that wall the hem is square at its end
    assert.ok(draw([wall]).some(p => p[0] - p[1] > 0.4));
});
