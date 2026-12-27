// The soft dark hem on the floor along the walls: as wide as before along a wall, but a short piece of wall (between a
// door and a corner) casts a hem no wider than it is long, and at a free end the hem runs out in a curve instead of a
// hard edge. Where two walls meet at any other angle than a right one, their hems meet in the line halfway between them.
// Pure functions without three.js (tasks.ts patches viewer/build.ts to use them).

export type Vec2 = [number, number];

/** An edge of the walls' outline; the room lies to its right (normal (dz, -dx)). */
export interface HemEdge {
    a: Vec2;
    b: Vec2;
}

/** A stretch of an edge that borders a room; cut: it ends there at an opening. */
export interface HemPart extends HemEdge {
    cutA: boolean;
    cutB: boolean;
}

/** Receives a triangle on the floor; dark: how dark its corners are (1 at the wall … 0 clear). */
export type HemTri = (p: [Vec2, Vec2, Vec2], dark: [number, number, number]) => void;

const STEPS = 5;
/** Shorter pieces of wall come without a stretch (build.ts). */
const SMALL = 0.05;
/** From a right angle on (less a little) the hems of an inner corner lie over each other, each up to the other wall. */
const RIGHT = Math.PI / 2 - 0.05;
/** An outer corner that turns less than this is a bend in the wall, not its end. */
const BEND = Math.PI / 4;

const same = (p: Vec2, q: Vec2): boolean => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3;
const dir = (e: HemEdge): Vec2 => {
    const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) || 1;
    return [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l];
};
/** How far the outline turns from p to q: positive away from the room (an outer corner), negative into it. */
const turn = (p: HemEdge, q: HemEdge): number => {
    const d = dir(p);
    const e = dir(q);
    return Math.atan2(d[0] * e[1] - d[1] * e[0], d[0] * e[0] + d[1] * e[1]);
};

/** The part of a convex polygon where f is not above 0 (f is linear). */
function clip(poly: Vec2[], f: (p: Vec2) => number): Vec2[] {
    const out: Vec2[] = [];
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length];
        const u = f(p);
        const v = f(q);
        if (u <= 0) {
            out.push(p);
        }
        if ((u < 0 && v > 0) || (u > 0 && v < 0)) {
            const t = u / (u - v);
            out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
    });
    return out;
}

/** Draws the hem of all stretches; `edges`: the whole outline, to find its corners. */
export function drawHems(stretches: readonly HemPart[], edges: readonly HemEdge[], width: number, tri: HemTri): void {
    const length = (p: HemEdge): number => Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    // an opening that reaches to the end of its edge takes the whole rest of the wall: the stretch before it ends there too
    const gone = (missing: HemEdge, bend: number): boolean => length(missing) >= SMALL && bend < BEND && bend > -RIGHT;
    /** A stretch; endA, endB: its hem runs out there towards this direction, the line of an opening, not along itself. */
    type Part = HemPart & { endA?: Vec2; endB?: Vec2 };
    const parts: Part[] = stretches.map(p => ({
        ...p,
        cutA:
            p.cutA || (!stretches.some(o => same(o.b, p.a)) && edges.some(o => same(o.b, p.a) && gone(o, turn(o, p)))),
        cutB:
            p.cutB || (!stretches.some(o => same(o.a, p.b)) && edges.some(o => same(o.a, p.b) && gone(o, turn(p, o)))),
    }));
    // a stub of wall between a wide inner corner and an opening goes under in the hem of the wall beside it, which then
    // ends at the opening itself: a hem of its own would only cut a wedge out of the other one. That hem runs out
    // along the stub, so nothing of it lies beyond the opening's line, in the doorway or the next room
    for (const p of [...parts]) {
        if (p.cutA === p.cutB || length(p) > width / 3) {
            continue;
        }
        const beside = parts.find(o => {
            const wide = p.cutB ? turn(o, p) : turn(p, o);
            return (p.cutB ? same(o.b, p.a) : same(o.a, p.b)) && wide < -1e-3 && wide > -RIGHT;
        });
        if (beside) {
            const along = dir(p);
            if (p.cutB) {
                beside.cutB = true;
                beside.endB = along;
            } else {
                beside.cutA = true;
                beside.endA = [-along[0], -along[1]];
            }
            parts.splice(parts.indexOf(p), 1);
        }
    }
    const ends = (p: HemEdge, q: HemEdge): boolean => turn(p, q) > BEND;
    const freeA = (p: HemPart): boolean => p.cutA || edges.some(o => same(o.b, p.a) && ends(o, p));
    const freeB = (p: HemPart): boolean => p.cutB || edges.some(o => same(o.a, p.b) && ends(p, o));
    // a stretch with two free ends is no wider than long
    const widths = parts.map(p => (freeA(p) && freeB(p) ? Math.min(width, length(p)) : width));
    // the stretch that goes on at the end of another one (none across an opening)
    const next = parts.map(p => {
        let at = p.b;
        // pieces of a few centimetres in a corner cast no hem of their own: the walls beside them meet across them
        for (let hop = 0; hop < 3 && !p.cutB; hop++) {
            const found = parts.findIndex(o => o !== p && !o.cutA && same(o.a, at));
            const small = found < 0 ? edges.find(e => same(e.a, at) && length(e) < SMALL) : undefined;
            if (!small) {
                return found;
            }
            at = small.b;
        }
        return -1;
    });
    const before = parts.map((_, k) => next.indexOf(k));

    parts.forEach((p, k) => {
        const { a, b } = p;
        const l = length(p);
        if (l < 1e-6) {
            return;
        }
        const d = dir(p);
        const n: Vec2 = [d[1], -d[0]];
        const w = widths[k];
        const out = (q: Vec2): Vec2 => [q[0] + n[0] * w, q[1] + n[1] * w];
        /** Distance from the wall in widths of its hem. */
        const far = (q: Vec2): number => ((q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1]) / w;
        let poly: Vec2[] = [a, out(a), out(b), b];
        // inner corners: at a wide one every spot belongs to the nearer wall, also past a short piece between two corners
        for (const step of [next, before]) {
            let last = k;
            let way = 0;
            for (let j = step[k]; j >= 0 && j !== k && way < 2 * width; j = step[j]) {
                const o = parts[j];
                const bend = step === next ? turn(parts[last], o) : turn(o, parts[last]);
                if (bend > -1e-3) {
                    break;
                }
                const e = dir(o);
                const other = (q: Vec2): number => ((q[0] - o.a[0]) * e[1] - (q[1] - o.a[1]) * e[0]) / widths[j];
                if (-bend >= RIGHT) {
                    // a wall that ends soon hides nothing behind it: the room goes on there
                    if (length(o) >= width) {
                        poly = clip(poly, q => -other(q));
                    }
                    break;
                }
                poly = clip(poly, q => far(q) - other(q));
                way += length(o);
                last = j;
            }
        }
        const dark = (q: Vec2): number => Math.min(1, Math.max(0, 1 - far(q)));
        for (let i = 1; i + 1 < poly.length; i++) {
            const [u, v, x] = [poly[0], poly[i], poly[i + 1]];
            if (Math.abs((v[0] - u[0]) * (x[1] - u[1]) - (v[1] - u[1]) * (x[0] - u[0])) > 1e-9) {
                tri([u, v, x], [dark(u), dark(v), dark(x)]);
            }
        }
        // round the end c: from this hem over to the direction m (`reach` wide there), `angle` further
        const fan = (c: Vec2, m: Vec2, reach: number, angle: number): void => {
            const at = (i: number): Vec2 => {
                const t = (i / STEPS) * angle;
                const x = (Math.sin(angle - t) / Math.sin(angle)) * w;
                const y = (Math.sin(t) / Math.sin(angle)) * reach;
                return [c[0] + n[0] * x + m[0] * y, c[1] + n[1] * x + m[1] * y];
            };
            for (let i = 0; i < STEPS; i++) {
                tri([c, at(i), at(i + 1)], [1, 0, 0]);
            }
        };
        /** The angle from this hem's normal over to a direction on the floor. */
        const over = (m: Vec2): number => Math.acos(Math.min(1, Math.max(-1, n[0] * m[0] + n[1] * m[1])));
        if (p.cutA) {
            const m: Vec2 = p.endA ?? [-d[0], -d[1]];
            fan(a, m, w, over(m));
        }
        if (p.cutB) {
            const m = p.endB ?? d;
            fan(b, m, w, over(m));
        } else if (next[k] >= 0 && same(parts[next[k]].a, b)) {
            // an outer corner is filled once, from this hem over to the one around the corner
            const angle = turn(p, parts[next[k]]);
            if (angle > 1e-3 && angle < 3) {
                const e = dir(parts[next[k]]);
                fan(b, [e[1], -e[0]], widths[next[k]], angle);
            }
        }
    });
}
