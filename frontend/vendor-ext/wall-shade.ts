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
/** The thickest wall whose other face is looked for behind an opening. */
const THICK = 0.6;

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
    /**
     * Where the curve at the end of a hem stops: `depth` beyond the line through `at` whose normal `out` points away
     * from the room. The line of an opening and how much of its sill the hem covers: in a corner all of it up to the
     * wall's other face, beside a door in a straight wall half, the next room's hem the other half.
     */
    interface Stop {
        at: Vec2;
        out: Vec2;
        depth: number;
    }
    type Part = HemPart & { stopA?: Stop; stopB?: Stop };
    const parts: Part[] = stretches.map(p => ({
        ...p,
        cutA:
            p.cutA || (!stretches.some(o => same(o.b, p.a)) && edges.some(o => same(o.b, p.a) && gone(o, turn(o, p)))),
        cutB:
            p.cutB || (!stretches.some(o => same(o.a, p.b)) && edges.some(o => same(o.a, p.b) && gone(o, turn(p, o)))),
    }));
    /**
     * How thick the wall is behind the line through `at` along `along` (the room to its right), near `near`: the
     * distance to the other face, an edge running back there. 0: none, an outer wall.
     */
    const thick = (at: Vec2, along: Vec2, near: Vec2): number => {
        const out: Vec2 = [-along[1], along[0]];
        const faces = edges.flatMap(o => {
            const e = dir(o);
            const depth = (o.a[0] - at[0]) * out[0] + (o.a[1] - at[1]) * out[1];
            const t = (near[0] - o.a[0]) * e[0] + (near[1] - o.a[1]) * e[1];
            const back = e[0] * along[0] + e[1] * along[1] < -0.9;
            return back && depth > 0.01 && depth <= THICK && t > -THICK && t < length(o) + THICK ? [depth] : [];
        });
        return faces.length ? Math.min(...faces) : 0;
    };
    // an opening that begins right in an inner corner: the hem of the wall before it stops at the opening's line (and
    // its sill), it does not run on along its own direction into the doorway and the next room
    parts.forEach((p, i) => {
        const left = (o: HemEdge): Vec2 => [-dir(o)[1], dir(o)[0]];
        if (p.cutB && !stretches[i].cutB) {
            const o = edges.find(e => same(e.a, p.b) && gone(e, turn(p, e)) && turn(p, e) < -1e-3);
            if (o) {
                p.stopB = { at: o.a, out: left(o), depth: thick(o.a, dir(o), p.b) };
            }
        }
        if (p.cutA && !stretches[i].cutA) {
            const o = edges.find(e => same(e.b, p.a) && gone(e, turn(e, p)) && turn(e, p) < -1e-3);
            if (o) {
                p.stopA = { at: o.a, out: left(o), depth: thick(o.a, dir(o), p.a) };
            }
        }
    });
    // a stub of wall between a wide inner corner and an opening goes under in the hem of the wall beside it, which then
    // ends at the opening itself: a hem of its own would only cut a wedge out of the other one. Its curve goes on over
    // the sill of the opening, so no light strip is left there beside the corner; it stops at the other face of the
    // wall, where the next room begins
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
            const stop: Stop = {
                at: p.a,
                out: [-along[1], along[0]],
                depth: thick(p.a, along, p.cutB ? p.a : p.b),
            };
            if (p.cutB) {
                beside.cutB = true;
                beside.stopB = stop;
            } else {
                beside.cutA = true;
                beside.stopA = stop;
            }
            parts.splice(parts.indexOf(p), 1);
        }
    }
    const ends = (p: HemEdge, q: HemEdge): boolean => turn(p, q) > BEND;
    const freeA = (p: HemPart): boolean => p.cutA || edges.some(o => same(o.b, p.a) && ends(o, p));
    const freeB = (p: HemPart): boolean => p.cutB || edges.some(o => same(o.a, p.b) && ends(p, o));
    // a stretch with two free ends is no wider than long; so is one that ends at an opening: a few centimetres of wall
    // between a corner and a door darken the corner, not the floor in front of the door
    const widths = parts.map(p => ((freeA(p) && freeB(p)) || p.cutA || p.cutB ? Math.min(width, length(p)) : width));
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
        // an inner corner whose other wall begins with an opening has no stretch to meet: the hem still ends at that
        // wall's line and its sill, it does not lie square across the opening and in the room behind it
        const through = (o: HemEdge, corner: Vec2): void => {
            const e = dir(o);
            const depth = thick(o.a, e, corner);
            poly = clip(poly, q => (q[0] - o.a[0]) * -e[1] + (q[1] - o.a[1]) * e[0] - depth);
        };
        if (!p.cutB && next[k] < 0) {
            edges.filter(o => same(o.a, b) && length(o) >= SMALL && turn(p, o) < -1e-3).forEach(o => through(o, b));
        }
        if (!p.cutA && before[k] < 0) {
            edges.filter(o => same(o.b, a) && length(o) >= SMALL && turn(o, p) < -1e-3).forEach(o => through(o, a));
        }
        // at an opening in an inner corner the hem itself ends at the opening's line too, not square to its wall
        for (const stop of [p.stopA, p.stopB]) {
            if (stop) {
                poly = clip(
                    poly,
                    q => (q[0] - stop.at[0]) * stop.out[0] + (q[1] - stop.at[1]) * stop.out[1] - stop.depth,
                );
            }
        }
        const dark = (q: Vec2): number => Math.min(1, Math.max(0, 1 - far(q)));
        for (let i = 1; i + 1 < poly.length; i++) {
            const [u, v, x] = [poly[0], poly[i], poly[i + 1]];
            if (Math.abs((v[0] - u[0]) * (x[1] - u[1]) - (v[1] - u[1]) * (x[0] - u[0])) > 1e-9) {
                tri([u, v, x], [dark(u), dark(v), dark(x)]);
            }
        }
        // round the end c: from this hem (or the direction `from`) over to the direction m (`reach` wide there),
        // `angle` further
        const fan = (c: Vec2, m: Vec2, reach: number, angle: number, stop?: Stop, from: Vec2 = n): void => {
            const at = (i: number): Vec2 => {
                const t = (i / STEPS) * angle;
                const x = (Math.sin(angle - t) / Math.sin(angle)) * w;
                const y = (Math.sin(t) / Math.sin(angle)) * reach;
                return [c[0] + from[0] * x + m[0] * y, c[1] + from[1] * x + m[1] * y];
            };
            for (let i = 0; i < STEPS; i++) {
                const [u, v] = [at(i), at(i + 1)];
                if (!stop) {
                    tri([c, u, v], [1, 0, 0]);
                    continue;
                }
                // only up to the line where it stops; as dark as the whole curve would be there
                const det = (u[0] - c[0]) * (v[1] - c[1]) - (u[1] - c[1]) * (v[0] - c[0]);
                const shade = (q: Vec2): number =>
                    1 -
                    ((q[0] - c[0]) * (v[1] - c[1]) -
                        (q[1] - c[1]) * (v[0] - c[0]) +
                        (u[0] - c[0]) * (q[1] - c[1]) -
                        (u[1] - c[1]) * (q[0] - c[0])) /
                        det;
                const left = clip(
                    [c, u, v],
                    q => (q[0] - stop.at[0]) * stop.out[0] + (q[1] - stop.at[1]) * stop.out[1] - stop.depth,
                );
                for (let j = 1; j + 1 < left.length; j++) {
                    const [x, y, z] = [left[0], left[j], left[j + 1]];
                    if (Math.abs((y[0] - x[0]) * (z[1] - x[1]) - (y[1] - x[1]) * (z[0] - x[0])) > 1e-9) {
                        tri([x, y, z], [shade(x), shade(y), shade(z)]);
                    }
                }
            }
        };
        // at an opening the curve goes on round the end of the wall onto the sill, up to the middle of the wall: the
        // hem of the room behind comes from the other side, and no light strip is left between them
        const sill = (c: Vec2, m: Vec2): void => {
            const depth = thick(c, d, c) / 2;
            if (depth > 0) {
                fan(c, [-n[0], -n[1]], w, Math.PI / 2, { at: c, out: [-n[0], -n[1]], depth }, m);
            }
        };
        if (p.cutA) {
            const back: Vec2 = [-d[0], -d[1]];
            fan(a, back, w, Math.PI / 2, p.stopA);
            if (!p.stopA) {
                sill(a, back);
            }
        }
        if (p.cutB) {
            fan(b, d, w, Math.PI / 2, p.stopB);
            if (!p.stopB) {
                sill(b, d);
            }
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
