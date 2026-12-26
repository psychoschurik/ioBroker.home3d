// The soft dark hem on the floor along the walls: as wide as before along a wall, but a short piece of wall (between a
// door and a corner) casts a hem no wider than it is long, and at a free end the hem runs out in a curve instead of a
// hard edge. Pure functions without three.js (tasks.ts patches viewer/build.ts to use them).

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

/** Receives a triangle on the floor; dark: which of its corners are dark (the others are clear). */
export type HemTri = (p: [Vec2, Vec2, Vec2], dark: [boolean, boolean, boolean]) => void;

const STEPS = 5;

const same = (p: Vec2, q: Vec2): boolean => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3;
/** Does the outline turn away from the room from p to q (an outer corner)? */
const turns = (p: HemEdge, q: HemEdge): boolean =>
    (p.b[0] - p.a[0]) * (q.b[1] - q.a[1]) - (p.b[1] - p.a[1]) * (q.b[0] - q.a[0]) > 1e-6;

/** Draws the hem of all stretches; `edges`: the whole outline, to find its corners. */
export function drawHems(parts: readonly HemPart[], edges: readonly HemEdge[], width: number, tri: HemTri): void {
    const cornerA = (p: HemPart): boolean => !p.cutA && edges.some(o => same(o.b, p.a) && turns(o, p));
    const cornerB = (p: HemPart): boolean => !p.cutB && edges.some(o => same(o.a, p.b) && turns(p, o));
    // a stretch with two free ends is no wider than long
    const widths = parts.map(p =>
        (p.cutA || cornerA(p)) && (p.cutB || cornerB(p))
            ? Math.min(width, Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]))
            : width,
    );
    parts.forEach((p, k) => {
        const { a, b } = p;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 1e-6) {
            return;
        }
        const d: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const n: Vec2 = [d[1], -d[0]];
        const w = widths[k];
        const out = (q: Vec2): Vec2 => [q[0] + n[0] * w, q[1] + n[1] * w];
        tri([a, out(a), out(b)], [true, false, false]);
        tri([a, out(b), b], [true, false, true]);
        // a quarter of an ellipse past the end, `reach` wide along the wall
        const fan = (c: Vec2, reach: number): void => {
            const at = (i: number): Vec2 => {
                const t = ((i / STEPS) * Math.PI) / 2;
                const x = Math.cos(t) * w;
                const y = Math.sin(t) * reach;
                return [c[0] + n[0] * x + d[0] * y, c[1] + n[1] * x + d[1] * y];
            };
            for (let i = 0; i < STEPS; i++) {
                tri([c, at(i), at(i + 1)], [true, false, false]);
            }
        };
        if (p.cutA) {
            fan(a, -w);
        }
        if (p.cutB) {
            fan(b, w);
        } else if (cornerB(p)) {
            // the corner is filled once, from this hem over to the one around the corner
            const next = parts.findIndex(o => !o.cutA && same(o.a, b) && turns(p, o));
            if (next >= 0) {
                fan(b, widths[next]);
            }
        }
    });
}
