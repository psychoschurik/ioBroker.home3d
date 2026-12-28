// Sunlight on the walls: what falls through a window or a roof window and meets a wall before the floor is drawn there
// (the floor part is drawn by the viewer itself). And how much of the sun comes through the clouds, from a light sensor
// outside. Pure functions without three.js (tasks.ts patches viewer3d.ts and view3d.ts to use them).

export type Vec2 = [number, number];
export type V3 = [number, number, number];

/** The glass the sun shines through, in floor coordinates (y = 0 on the floor). */
export interface SunPane {
    /** Lower left, lower right, upper right, upper left: a parallelogram, without what the blind covers. */
    corners: [V3, V3, V3, V3];
    /** The rooms the light may reach: the window's room and those joined to it without a wall. */
    rooms: readonly (readonly Vec2[])[];
    /** Rooms behind a door of these: the light through the door falls on their floor and walls. */
    beyond?: readonly (readonly Vec2[])[];
    /** The colour of the light through a point of the glass (u across, v up, both 0 … 1), faded at the edges. */
    color: (u: number, v: number) => V3;
    /** The same four corners just outside the glass, where the house's own shade is looked for (sun-shade.ts). */
    outer?: [V3, V3, V3, V3];
    /** A window in the roof: only other parts of the roof shade it. */
    roof?: boolean;
    /** Its light has an edge that is not along its sides: its patch on the floor is laid in cells half as large. */
    fine?: boolean;
}

/** What is needed of a wall (geometry/walls.ts). */
export interface SunWall {
    a: Vec2;
    b: Vec2;
    /** Distances of the faces from the line a-b: left = normal (-dz, dx), right = normal (dz, -dx). */
    left: number;
    right: number;
    footprint: readonly Vec2[];
    /** Its height above the floor, the highest of a wall under a slope. */
    height: number;
    /** A wall under a slope: its top above a plan point (`slopeTop` of geometry/walls.ts). */
    top?: (x: number, z: number) => number;
    /** Its fold bucket (build.ts); below 0: it never folds away. */
    bucket: number;
    /** A door leaf: it stands in the opening, so it lies in no room. */
    leaf?: boolean;
}

/** An opening in a wall: no light on it, but through it. */
export interface SunGap {
    start: Vec2;
    axis: Vec2;
    width: number;
    sill: number;
    top: number;
    /** No light through it (a closed garage door). */
    shut?: boolean;
}

export interface SunWallsIn {
    panes: readonly SunPane[];
    walls: readonly SunWall[];
    gaps: readonly SunGap[];
    /** Unit vector towards the sun (x, y up, z). */
    toSun: V3;
    /** The height at which walls are cut in the cut view. */
    cut: number;
    /** The underside of the roof above a plan point (null: no roof there). */
    roofUnder?: (x: number, z: number) => number | null;
    /** Largest cell on the floor (metres). */
    floorCell?: number;
    /** Openings in the floor (stairwells): no light on them. */
    holes?: readonly (readonly Vec2[])[];
}

/** Receives a triangle with a colour per corner; `upper`: the part above the cut height. */
export type SunTri = (p: [V3, V3, V3], c: [V3, V3, V3], bucket: number, upper: boolean) => void;

/** How far the light lies in front of the wall. */
const LIFT = 0.006;
/** Largest cell on a wall. */
const CELL = 0.1;
const EPS = 1e-6;

function inPoly(x: number, z: number, poly: readonly Vec2[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i];
        const [xj, zj] = poly[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const turn = (a: Vec2, b: Vec2, c: Vec2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const triangleCache = new WeakMap<readonly Vec2[], Vec2[][]>();

/** A room as triangles, all turning the same way (ear clipping; kept as long as the plan). */
function trianglesOf(poly: readonly Vec2[]): Vec2[][] {
    const known = triangleCache.get(poly);
    if (known) {
        return known;
    }
    const out: Vec2[][] = [];
    const area = poly.reduce((n, p, i) => {
        const q = poly[(i + 1) % poly.length];
        return n + p[0] * q[1] - q[0] * p[1];
    }, 0);
    const rest = area < 0 ? [...poly].reverse() : [...poly];
    while (rest.length >= 3) {
        const n = rest.length;
        const ear = rest.findIndex((b, i) => {
            const a = rest[(i + n - 1) % n];
            const c = rest[(i + 1) % n];
            if (turn(a, b, c) <= 1e-9) {
                return false;
            }
            return !rest.some(
                p => p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0,
            );
        });
        if (ear < 0) {
            // no ear left: drop a corner on a straight line, else give up on a crossing outline
            const flat = rest.findIndex((b, i) => Math.abs(turn(rest[(i + n - 1) % n], b, rest[(i + 1) % n])) <= 1e-9);
            if (flat < 0) {
                break;
            }
            rest.splice(flat, 1);
            continue;
        }
        out.push([rest[(ear + n - 1) % n], rest[ear], rest[(ear + 1) % n]]);
        rest.splice(ear, 1);
    }
    triangleCache.set(poly, out);
    return out;
}

/** The part of a convex polygon inside a triangle of trianglesOf. */
function clip(poly: Vec2[], tri: readonly Vec2[]): Vec2[] {
    let out = poly;
    for (let e = 0; e < 3 && out.length; e++) {
        const a = tri[e];
        const b = tri[(e + 1) % 3];
        const next: Vec2[] = [];
        for (let i = 0; i < out.length; i++) {
            const p = out[i];
            const q = out[(i + 1) % out.length];
            const dp = turn(a, b, p);
            const dq = turn(a, b, q);
            if (dp >= 0) {
                next.push(p);
            }
            if (dp >= 0 !== dq >= 0) {
                const t = dp / (dp - dq);
                next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
            }
        }
        out = next;
    }
    return out;
}

interface Span {
    s0: number;
    s1: number;
    y0: number;
    y1: number;
    shut: boolean;
}

/** The gaps lying in a wall, as spans along it. */
function gapsOf(w: SunWall, ax: Vec2, len: number, gaps: readonly SunGap[]): Span[] {
    const out: Span[] = [];
    for (const g of gaps) {
        const dx = g.start[0] - w.a[0];
        const dz = g.start[1] - w.a[1];
        if (Math.abs(g.axis[0] * ax[1] - g.axis[1] * ax[0]) > 0.02 || Math.abs(dx * ax[1] - dz * ax[0]) > 0.02) {
            continue;
        }
        const s = dx * ax[0] + dz * ax[1];
        const e = s + g.width * (g.axis[0] * ax[0] + g.axis[1] * ax[1]);
        const s0 = Math.min(s, e);
        const s1 = Math.max(s, e);
        if (s1 > EPS && s0 < len - EPS) {
            out.push({ s0, s1, y0: g.sill, y1: g.top, shut: !!g.shut });
        }
    }
    return out;
}

/** Stops from lo to hi at most CELL apart, with every given value in between as a stop of its own. */
function stops(lo: number, hi: number, at: readonly number[]): number[] {
    const fixed = [lo, ...at.filter(v => v > lo + EPS && v < hi - EPS).sort((p, q) => p - q), hi];
    const out = [lo];
    for (let i = 0; i + 1 < fixed.length; i++) {
        const n = Math.max(1, Math.ceil((fixed[i + 1] - fixed[i]) / CELL - EPS));
        for (let k = 1; k <= n; k++) {
            out.push(fixed[i] + ((fixed[i + 1] - fixed[i]) * k) / n);
        }
    }
    return out;
}

/** What meets the floor. */
export type SunFloorTri = (p: [V3, V3, V3], c: [V3, V3, V3]) => void;

/** How high a wall is above a plan point. */
const topOf = (w: SunWall, x: number, z: number): number => (w.top ? Math.min(w.height, w.top(x, z)) : w.height);

/** The sunlight on the floor, the walls and the door leaves of a storey, through its doors also in the next room. */
export function sunOnWalls(input: SunWallsIn, tri: SunTri, floorTri?: SunFloorTri): void {
    const { toSun, cut } = input;
    if (!input.panes.length || toSun[1] <= 0) {
        return;
    }
    const all = input.walls.flatMap(w => {
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        if (len < 0.01) {
            return [];
        }
        const ax: Vec2 = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
        return [{ w, len, ax, gaps: gapsOf(w, ax, len, input.gaps) }];
    });
    for (const pane of input.panes) {
        const beyond = pane.beyond ?? [];
        const rooms = [...pane.rooms, ...beyond];
        // only the walls around the rooms the light can reach: a big house costs no more per window than a small one
        const reach = [...rooms.flat(), ...pane.corners.map((c): Vec2 => [c[0], c[2]])];
        const x0 = Math.min(...reach.map(q => q[0])) - 0.5;
        const x1 = Math.max(...reach.map(q => q[0])) + 0.5;
        const z0 = Math.min(...reach.map(q => q[1])) - 0.5;
        const z1 = Math.max(...reach.map(q => q[1])) + 0.5;
        const walls = all.filter(
            ({ w }) =>
                Math.max(w.a[0], w.b[0]) > x0 &&
                Math.min(w.a[0], w.b[0]) < x1 &&
                Math.max(w.a[1], w.b[1]) > z0 &&
                Math.min(w.a[1], w.b[1]) < z1,
        );
        /** Is a wall in the way between a point on a wall and the glass? */
        const shaded = (p: V3, g: V3): boolean => {
            const dx = g[0] - p[0];
            const dz = g[2] - p[2];
            for (const { w, len, ax, gaps } of walls) {
                const d = dx * ax[1] - dz * ax[0];
                if (Math.abs(d) < EPS) {
                    continue;
                }
                const ox = w.a[0] - p[0];
                const oz = w.a[1] - p[2];
                const t = (ox * ax[1] - oz * ax[0]) / d;
                if (t <= 0 || t >= 1) {
                    continue;
                }
                const s = (p[0] + dx * t - w.a[0]) * ax[0] + (p[2] + dz * t - w.a[1]) * ax[1];
                if (s < 0 || s > len) {
                    continue;
                }
                const y = p[1] + (g[1] - p[1]) * t;
                if (
                    y < topOf(w, p[0] + dx * t, p[2] + dz * t) &&
                    !gaps.some(o => !o.shut && s > o.s0 && s < o.s1 && y > o.y0 && y < o.y1)
                ) {
                    return true;
                }
            }
            return false;
        };
        const [c0, c1, , c3] = pane.corners;
        const eu = sub(c1, c0);
        const ev = sub(c3, c0);
        const n = cross(eu, ev);
        const det = dot(n, toSun);
        if (Math.abs(det) < EPS) {
            continue;
        }
        /** Where the ray from a point towards the sun meets the plane of the glass. */
        const back = (p: V3): { u: number; v: number; t: number } => {
            const t = dot(n, sub(c0, p)) / det;
            const q = sub([p[0] + toSun[0] * t, p[1] + toSun[1] * t, p[2] + toSun[2] * t], c0);
            const nn = dot(n, n);
            return { u: dot(cross(q, ev), n) / nn, v: dot(cross(eu, q), n) / nn, t };
        };
        /** The colour of the light at a point, none beside the glass. */
        const lightAt = (p: V3): V3 => {
            const b = back(p);
            return b.t <= 0 || b.u <= 0 || b.u >= 1 || b.v <= 0 || b.v >= 1 ? [0, 0, 0] : pane.color(b.u, b.v);
        };
        /** Does the glass see this point? */
        const seen = (m: V3): boolean => {
            const g = back(m);
            const u = Math.min(1, Math.max(0, g.u));
            const v = Math.min(1, Math.max(0, g.v));
            return !shaded(m, [
                c0[0] + eu[0] * u + ev[0] * v,
                c0[1] + eu[1] * u + ev[1] * v,
                c0[2] + eu[2] * u + ev[2] * v,
            ]);
        };
        if (floorTri) {
            // the glass cast onto the floor, in cells along the rays, each cut off at the walls of the room
            const cast = pane.corners.map((c): Vec2 => [
                c[0] - (toSun[0] * c[1]) / toSun[1],
                c[2] - (toSun[2] * c[1]) / toSun[1],
            ]);
            // a pane with a slanted edge (a gable window, the shade of an eave across it) is laid in smaller cells
            const cell = (input.floorCell ?? 0.2) / (pane.fine ? 2 : 1);
            const count = (q: Vec2, r: Vec2): number =>
                Math.min(90, Math.max(4, Math.ceil(Math.hypot(q[0] - r[0], q[1] - r[1]) / cell)));
            const nu = count(cast[0], cast[1]);
            const nv = count(cast[0], cast[3]);
            const at = (i: number, j: number): Vec2 => [
                cast[0][0] + ((cast[1][0] - cast[0][0]) * i) / nu + ((cast[3][0] - cast[0][0]) * j) / nv,
                cast[0][1] + ((cast[1][1] - cast[0][1]) * i) / nu + ((cast[3][1] - cast[0][1]) * j) / nv,
            ];
            const pieces = rooms.flatMap(r => trianglesOf(r));
            for (let i = 0; i < nu; i++) {
                for (let j = 0; j < nv; j++) {
                    const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
                    for (const piece of pieces) {
                        const poly = clip(quad, piece);
                        if (poly.length < 3) {
                            continue;
                        }
                        const m: V3 = [
                            poly.reduce((n, q) => n + q[0], 0) / poly.length,
                            0.02,
                            poly.reduce((n, q) => n + q[1], 0) / poly.length,
                        ];
                        if (input.holes?.some(h => inPoly(m[0], m[2], h)) || !seen(m)) {
                            continue;
                        }
                        const pts = poly.map((q): V3 => [q[0], 0.02, q[1]]);
                        const c = pts.map(lightAt);
                        for (let k = 1; k + 1 < pts.length; k++) {
                            floorTri([pts[0], pts[k], pts[k + 1]], [c[0], c[k], c[k + 1]]);
                        }
                    }
                }
            }
        }
        for (const { w, len, ax, gaps } of walls) {
            for (const side of [1, -1] as const) {
                // the normal of this face, out of the wall
                const nx = -ax[1] * side;
                const nz = ax[0] * side;
                const facing = nx * toSun[0] + nz * toSun[2];
                if (facing < 0.03) {
                    continue;
                }
                const off = side === 1 ? w.left : w.right;
                // the face ends where the footprint is mitred
                const ends = w.footprint
                    .filter(q => Math.abs((q[0] - w.a[0]) * nx + (q[1] - w.a[1]) * nz - off) < 0.01)
                    .map(q => (q[0] - w.a[0]) * ax[0] + (q[1] - w.a[1]) * ax[1]);
                const from = ends.length > 1 ? Math.min(...ends) : 0;
                const to = ends.length > 1 ? Math.max(...ends) : len;
                const fx = w.a[0] + nx * (off + LIFT);
                const fz = w.a[1] + nz * (off + LIFT);
                // the glass cast onto the plane of the face
                let s0 = Infinity;
                let s1 = -Infinity;
                let y0 = Infinity;
                let y1 = -Infinity;
                for (const c of pane.corners) {
                    const t = ((c[0] - fx) * nx + (c[2] - fz) * nz) / facing;
                    const s = (c[0] - toSun[0] * t - fx) * ax[0] + (c[2] - toSun[2] * t - fz) * ax[1];
                    const y = c[1] - toSun[1] * t;
                    s0 = Math.min(s0, s);
                    s1 = Math.max(s1, s);
                    y0 = Math.min(y0, y);
                    y1 = Math.max(y1, y);
                }
                s0 = Math.max(s0, from);
                s1 = Math.min(s1, to);
                y0 = Math.max(y0, 0);
                y1 = Math.min(y1, w.height);
                if (s1 - s0 < 0.005 || y1 - y0 < 0.005) {
                    continue;
                }
                const ss = stops(
                    s0,
                    s1,
                    gaps.flatMap(g => [g.s0, g.s1]),
                );
                const ys = stops(y0, y1, [cut, ...gaps.flatMap(g => [g.y0, g.y1])]);
                const k = Math.min(1, facing * 1.5);
                // the wall ends under the roof, and where its own top slopes
                const topAt = ss.map(s => {
                    const x = fx + ax[0] * s;
                    const z = fz + ax[1] * s;
                    return Math.min(input.roofUnder?.(x, z) ?? Infinity, topOf(w, x, z));
                });
                const point = (i: number, y: number): V3 => [
                    fx + ax[0] * ss[i],
                    Math.min(y, Math.max(0, topAt[i])),
                    fz + ax[1] * ss[i],
                ];
                const light = (p: V3): V3 => {
                    const c = lightAt(p);
                    return [c[0] * k, c[1] * k, c[2] * k];
                };
                for (let i = 0; i + 1 < ss.length; i++) {
                    for (let j = 0; j + 1 < ys.length; j++) {
                        const sm = (ss[i] + ss[i + 1]) / 2;
                        const ym = (ys[j] + ys[j + 1]) / 2;
                        // all of it above the slope
                        if (ys[j] >= Math.max(topAt[i], topAt[i + 1])) {
                            continue;
                        }
                        if (gaps.some(g => sm > g.s0 && sm < g.s1 && ym > g.y0 && ym < g.y1)) {
                            continue;
                        }
                        const p = [point(i, ys[j]), point(i + 1, ys[j]), point(i + 1, ys[j + 1]), point(i, ys[j + 1])];
                        const c = p.map(light);
                        if (c.every(q => q[0] + q[1] + q[2] < EPS)) {
                            continue;
                        }
                        // just in front of the face: in one of the lit rooms, and in sight of the glass
                        const m: V3 = [fx + ax[0] * sm + nx * 0.02, ym, fz + ax[1] * sm + nz * 0.02];
                        if ((!w.leaf && !rooms.some(r => inPoly(m[0], m[2], r))) || !seen(m)) {
                            continue;
                        }
                        const upper = ym > cut;
                        tri([p[0], p[1], p[2]], [c[0], c[1], c[2]], w.bucket, upper);
                        tri([p[0], p[2], p[3]], [c[0], c[2], c[3]], w.bucket, upper);
                    }
                }
            }
        }
    }
}

/** What is needed of an opening (build.ts) for the leaves of its door. */
export interface SunDoor {
    start: Vec2;
    axis: Vec2;
    width: number;
    /** Unit normal into the opening's room, and the distances of the wall's faces from its line. */
    toRoom: Vec2;
    faceRoom: number;
    faceOut: number;
    top: number;
    hingeAtStart: boolean;
    bucket: number;
    /** Where the leaves stand along the opening, beside the fixed glass of a sidelight (missing: all of it). */
    leaf?: [number, number];
}

/** The leaves of a door as walls, standing where the viewer draws them (openings.ts). */
export function doorLeaves(
    d: SunDoor,
    leaves: readonly { angle: number; slide: number }[],
    swingOut: boolean,
): SunWall[] {
    const s = swingOut ? -1 : 1;
    const face = swingOut ? -d.faceOut : d.faceRoom;
    const thick = 0.04;
    const [x0, x1] = d.leaf ?? [0.02, d.width - 0.02];
    const span = x1 - x0;
    const lw = leaves.length === 2 ? span / 2 - 0.004 : span;
    return leaves.map(({ angle, slide }, i) => {
        const atStart = i === 0 ? d.hingeAtStart : !d.hingeAtStart;
        const at = (u: number): Vec2 => {
            const n = -thick / 2;
            const along = u * Math.cos(angle) - n * Math.sin(angle) - slide * lw;
            const x = atStart ? x0 + along : x1 - along;
            const y = face + s * (n * Math.cos(angle) + u * Math.sin(angle) + (slide ? 0.05 : 0));
            return [d.start[0] + d.axis[0] * x + d.toRoom[0] * y, d.start[1] + d.axis[1] * x + d.toRoom[1] * y];
        };
        const open = angle > 0.05 || slide > 0.05;
        return {
            a: at(0),
            b: at(lw),
            left: thick / 2,
            right: thick / 2,
            footprint: [],
            height: d.top - 0.01,
            // an open leaf stays when its wall folds away
            bucket: open ? -1 : d.bucket,
            leaf: true,
        };
    });
}

/** The rooms behind the doors of the lit rooms (`lit`: indices of `rooms`), without the lit ones. */
export function roomsBeyond(
    rooms: readonly (readonly Vec2[])[],
    lit: ReadonlySet<number>,
    doors: readonly SunDoor[],
): number[] {
    const out = new Set<number>();
    for (const d of doors) {
        const mx = d.start[0] + (d.axis[0] * d.width) / 2;
        const mz = d.start[1] + (d.axis[1] * d.width) / 2;
        const side = (n: number): number =>
            rooms.findIndex(r => r.length >= 3 && inPoly(mx + d.toRoom[0] * n, mz + d.toRoom[1] * n, r));
        const a = side(d.faceRoom + 0.1);
        const b = side(-d.faceOut - 0.1);
        if (a < 0 || b < 0) {
            continue;
        }
        if (lit.has(a) && !lit.has(b)) {
            out.add(b);
        }
        if (lit.has(b) && !lit.has(a)) {
            out.add(a);
        }
    }
    return [...out];
}

/**
 * Whether the sunlight also falls on walls and doors: as the house's setting says. Without one it is on, but off on
 * the tablet level (it takes computing time) and on a boat with a compass (every change of the heading draws it anew).
 */
export function wallSunOn(setting: boolean | null | undefined, low: boolean, boat: boolean): boolean {
    return setting ?? (!low && !boat);
}

/** Lux of daylight per W/m². */
const LUX_PER_WATT = 120;
/** A sensor silent for this long no longer counts. */
const STALE_MS = 2 * 3600 * 1000;

/** The light on level ground under a clear sky (W/m², Haurwitz) at a height of the sun in degrees. */
export function clearSky(elevation: number): number {
    const s = Math.sin((elevation * Math.PI) / 180);
    return s > 0 ? 1098 * s * Math.exp(-0.057 / s) : 0;
}

export interface LightState {
    state: string;
    attributes: Record<string, unknown>;
    last_updated?: string;
}

/** A text attribute without blanks ('' when missing). */
function attr(st: LightState, key: string): string {
    const v = st.attributes[key];
    return typeof v === 'string' ? v.replace(/\s/g, '') : '';
}

/**
 * How much of the sun shines through (0 … 1) by a light sensor outside, in lx (lux), klx (klux) or W/m²: under a closed cloud cover
 * about a quarter of the light of a clear day is left and nothing casts a shadow, from three quarters on the sun is out.
 * Null: no usable value, or the sun is too low to tell – then the clouds of the weather entity decide.
 */
export function sunShare(st: LightState | undefined, elevation: number, now: number): number | null {
    if (!st || elevation < 4) {
        return null;
    }
    const value = st.state.trim() === '' ? NaN : Number(st.state);
    if (!Number.isFinite(value) || value < 0) {
        return null;
    }
    const seen = st.last_updated ? Date.parse(st.last_updated) : NaN;
    if (Number.isFinite(seen) && now - seen > STALE_MS) {
        return null;
    }
    const unit = attr(st, 'unit_of_measurement').toLowerCase();
    const watt = /^w\/m(²|2|\^2)$/.test(unit)
        ? value
        : (/^k(lx|lux)$/.test(unit) ? value * 1000 : value) / LUX_PER_WATT;
    const share = (watt / clearSky(elevation) - 0.25) / 0.5;
    // in steps of 5 %, so that not every new value redraws the light
    return Math.round(Math.min(1, Math.max(0, share)) * 20) / 20;
}

/** Sensors of the light outside, for the choice in the editor. */
export function isLightSensor(id: string, st: LightState | undefined): boolean {
    if (!st || !id.startsWith('sensor.')) {
        return false;
    }
    const unit = attr(st, 'unit_of_measurement');
    return (
        ['illuminance', 'irradiance'].includes(attr(st, 'device_class')) || /^(k?lx|k?lux|w\/m(²|2|\^2))$/i.test(unit)
    );
}
