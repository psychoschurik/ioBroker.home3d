// Sun hours (⚙ Settings → ☀ Sun hours of the editor): how long the sun shines straight through the windows of each
// room on one day, and onto the areas outside. Every 10 minutes the sun's direction is worked out; a window has sun
// while the sun stands in front of it and a ray from it towards the sun meets nothing: not the house's walls, rooms
// and balcony slabs, not its roof (the eaves shade a window in summer), not the houses and trees of the
// surroundings. A room open to the sky (a boat's deck, a yard: walls of at most 1.2 m) is lit like an area outside, a
// deck hatch lets the sun into the room below it. Pure: the editor gives the plan, its geometry and the sun (patch
// `sunHours` in tasks.ts).
import { mapToPlan, onPlan, pairs, type Surroundings } from './surroundings-data';

export type Vec2 = [number, number];
export type V3 = [number, number, number];

/** The sun counts from this many degrees above the horizon (as the sunlight through the windows in 3D). */
export const MIN_ELEVATION = 2;
/** A room whose walls are all at most this high (m) is open to the sky: a deck, a yard. */
export const OPEN_WALL = 1.2;
/** Minutes between two looks at the sun. */
export const STEP_MIN = 10;
/** A ray starts this far from where it leaves, so that it does not meet its own wall or roof. */
const EPS = 0.02;

/** Something standing upright: a room, a wall, a balcony slab, a house of the surroundings. */
export interface Prism {
    poly: Vec2[];
    y0: number;
    y1: number;
    /** x0, z0, x1, z1 */
    box: [number, number, number, number];
}

/** A face of the roof as solar.ts gives it: eave corner, along the eave, up the slope, its normal. */
export interface Face {
    o: V3;
    eu: V3;
    es: V3;
    n: V3;
    ls: number;
    span(s: number): [number, number];
}

/** A tree's crown; a broadleaf one shades only while it has leaves. */
export interface Ball {
    c: V3;
    r: number;
    leaf: boolean;
}

export interface Shade {
    prisms: Prism[];
    faces: Face[];
    balls: Ball[];
}

/** One look at the sun: when, how high, and the direction towards it (unit, x right, y up, z down). */
export interface SunStep {
    t: number;
    elevation: number;
    azimuth: number;
    d: V3;
}

export interface SunWindow {
    id: string;
    floor: string;
    room: string;
    /** Points on the glass, already moved out of the wall (or above the roof). */
    points: V3[];
    /** Outwards: in the plan for a window in a wall, in 3D for a roof window. */
    out: V3;
    roof: boolean;
    /** A deck hatch: in the floor above the room, looking up. */
    hatch?: boolean;
}

export interface SunArea {
    id: string;
    floor: string;
    points: V3[];
    /** A room open to the sky. */
    room?: boolean;
}

/** The sun of a room or an area over the day: per step its share (0..1), and what that makes. */
export interface SunDay {
    slots: number[];
    minutes: number;
    first: number | null;
    last: number | null;
}

const box = (poly: readonly Vec2[]): [number, number, number, number] => [
    Math.min(...poly.map(p => p[0])),
    Math.min(...poly.map(p => p[1])),
    Math.max(...poly.map(p => p[0])),
    Math.max(...poly.map(p => p[1])),
];

export function prism(poly: Vec2[], y0: number, y1: number): Prism {
    return { poly, y0, y1, box: box(poly) };
}

function inPoly(p: Vec2, poly: readonly Vec2[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
            inside = !inside;
        }
    }
    return inside;
}

function cross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
    const side = (p: Vec2, q: Vec2, r: Vec2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = side(c, d, a);
    const d2 = side(c, d, b);
    const d3 = side(a, b, c);
    const d4 = side(a, b, d);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Whether the ray from p along d (going up) passes through the prism. */
function hitsPrism(p: V3, d: V3, pr: Prism): boolean {
    if (d[1] <= 1e-6 || p[1] >= pr.y1) {
        return false;
    }
    const ta = Math.max(EPS, (pr.y0 - p[1]) / d[1]);
    const tb = (pr.y1 - p[1]) / d[1];
    if (tb <= ta) {
        return false;
    }
    // the part of the ray within the prism's heights, seen from above
    const a: Vec2 = [p[0] + d[0] * ta, p[2] + d[2] * ta];
    const b: Vec2 = [p[0] + d[0] * tb, p[2] + d[2] * tb];
    const [x0, z0, x1, z1] = pr.box;
    if (
        Math.max(a[0], b[0]) < x0 ||
        Math.min(a[0], b[0]) > x1 ||
        Math.max(a[1], b[1]) < z0 ||
        Math.min(a[1], b[1]) > z1
    ) {
        return false;
    }
    if (inPoly(a, pr.poly) || inPoly(b, pr.poly)) {
        return true;
    }
    return pr.poly.some((q, i) => cross(a, b, q, pr.poly[(i + 1) % pr.poly.length]));
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function hitsFace(p: V3, d: V3, f: Face): boolean {
    const den = dot(d, f.n);
    if (Math.abs(den) < 1e-9) {
        return false;
    }
    const t = dot([f.o[0] - p[0], f.o[1] - p[1], f.o[2] - p[2]], f.n) / den;
    if (t <= EPS) {
        return false;
    }
    const x: V3 = [p[0] + d[0] * t - f.o[0], p[1] + d[1] * t - f.o[1], p[2] + d[2] * t - f.o[2]];
    const s = dot(x, f.es);
    if (s < 0 || s > f.ls) {
        return false;
    }
    const u = dot(x, f.eu);
    const [u0, u1] = f.span(s);
    return u >= u0 && u <= u1;
}

function hitsBall(p: V3, d: V3, b: Ball): boolean {
    const oc: V3 = [p[0] - b.c[0], p[1] - b.c[1], p[2] - b.c[2]];
    const half = dot(oc, d);
    const c = dot(oc, oc) - b.r * b.r;
    if (c < 0) {
        return true;
    }
    const disc = half * half - c;
    return disc >= 0 && -half - Math.sqrt(disc) > EPS;
}

/** Whether something stands between p and the sun in direction d. */
export function blocked(p: V3, d: V3, shade: Shade, leaves: boolean): boolean {
    return (
        shade.prisms.some(pr => hitsPrism(p, d, pr)) ||
        shade.faces.some(f => hitsFace(p, d, f)) ||
        shade.balls.some(b => (leaves || !b.leaf) && hitsBall(p, d, b))
    );
}

/** The sun's direction in the plan's coordinates: its azimuth turned by the plan's north (as the 3D view does). */
export function sunDirection(azimuth: number, elevation: number, north: number): V3 {
    const a = ((north + azimuth) * Math.PI) / 180;
    const e = (elevation * Math.PI) / 180;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** The looks at the sun on the day starting at `start` (local midnight), each in the middle of its 10 minutes. */
export function daySteps(
    start: number,
    position: (t: number) => { azimuth: number; elevation: number },
    north: number,
    step = STEP_MIN,
): SunStep[] {
    const out: SunStep[] = [];
    const ms = step * 60_000;
    for (let t = start + ms / 2; t < start + 24 * 3600_000; t += ms) {
        const { azimuth, elevation } = position(t);
        if (elevation > MIN_ELEVATION) {
            out.push({ t, azimuth, elevation, d: sunDirection(azimuth, elevation, north) });
        }
    }
    return out;
}

/** Whether a window looks towards the sun: in the plan for one in a wall, by its normal for a roof window. */
export function facing(w: SunWindow, d: V3): boolean {
    if (w.roof) {
        return dot(d, w.out) > 0.05;
    }
    const h = Math.hypot(d[0], d[2]);
    return h > 1e-6 && (w.out[0] * d[0] + w.out[2] * d[2]) / h > 0.05;
}

/** A window's sun per step: 1 while the sun falls on any of its points, else 0. */
export function windowSun(w: SunWindow, steps: readonly SunStep[], shade: Shade, leaves: boolean): number[] {
    return steps.map(s => (facing(w, s.d) && w.points.some(p => !blocked(p, s.d, shade, leaves)) ? 1 : 0));
}

/** An area's sun per step: the share of its points the sun falls on. */
export function areaSun(a: SunArea, steps: readonly SunStep[], shade: Shade, leaves: boolean): number[] {
    if (!a.points.length) {
        return steps.map(() => 0);
    }
    return steps.map(s => a.points.filter(p => !blocked(p, s.d, shade, leaves)).length / a.points.length);
}

/** The day of a room or an area from its shares per step. */
export function sunDay(slots: number[], steps: readonly SunStep[], step = STEP_MIN): SunDay {
    const lit = slots.map((v, i) => (v > 0 ? i : -1)).filter(i => i >= 0);
    return {
        slots,
        minutes: Math.round(slots.reduce((sum, v) => sum + v, 0) * step),
        first: lit.length ? steps[lit[0]].t : null,
        last: lit.length ? steps[lit[lit.length - 1]].t : null,
    };
}

/** Points in an area to look from: a grid of about 1 m, at most `max` of them, else its middle. */
export function samplePoints(poly: readonly Vec2[], y: (x: number, z: number) => number, max = 36): V3[] {
    const [x0, z0, x1, z1] = box(poly);
    let step = 1;
    for (let tries = 0; tries < 8; tries++) {
        const out: V3[] = [];
        for (let x = x0 + step / 2; x < x1; x += step) {
            for (let z = z0 + step / 2; z < z1; z += step) {
                if (inPoly([x, z], poly)) {
                    out.push([x, y(x, z), z]);
                }
            }
        }
        if (out.length <= max) {
            if (out.length) {
                return out;
            }
            break;
        }
        step *= 1.5;
    }
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    return [[cx, y(cx, cz), cz]];
}

/** Whether broadleaf trees have their leaves (April to October; the other half of the year south of the equator). */
export function inLeaf(month: number, lat: number): boolean {
    const m = lat < 0 ? ((month + 5) % 12) + 1 : month;
    return m >= 4 && m <= 10;
}

/** A plan's compass direction of an outward direction in the plan ("n" … "nw"), as solar.ts names the roof faces. */
export function compassOf(out: Vec2, north: number): 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' {
    const bearing = ((Math.atan2(out[0], -out[1]) * 180) / Math.PI - north + 720) % 360;
    return (['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const)[Math.round(bearing / 45) % 8];
}

/** An opening as the plan on paper has it (plan-print.ts), with what the sun needs of it. */
export interface SunOpening {
    id?: string;
    type: 'door' | 'window' | 'garage';
    p0: Vec2;
    p1: Vec2;
    /** Into the room. */
    n: Vec2;
    across: [number, number];
    room?: string;
    sill?: number;
    height?: number;
    exterior?: boolean;
    /** A door with glass (a terrace or front door with glass, a sliding door). */
    glass?: boolean;
}

export interface SunFloorIn {
    id: string;
    elevation: number;
    height: number;
    rooms: {
        id: string;
        points: Vec2[];
        outdoor?: boolean;
        ceiling_height?: number | null;
        wall_heights?: readonly WallHeightIn[] | null;
    }[];
    outdoor: { id: string; type: string; points: Vec2[] }[];
    /** The walls' footprints (plan-print.ts) and their own heights (none: the floor's). */
    walls: { points: Vec2[]; height?: number }[];
    openings: SunOpening[];
    /** Deck hatches on this floor: they light the room below them (rotation in °, as the furniture's). */
    hatches?: { id: string; x: number; z: number; w: number; d: number; rotation: number }[];
}

/** A room's wall height on an edge, as the plan keeps it (model.ts `WallHeight`). */
export type WallHeightIn = number | null | (number | null)[];

/** Whether a room is open to the sky: on every edge a wall of at most `OPEN_WALL`, or none. */
export function openRoom(room: { points: readonly Vec2[]; wall_heights?: readonly WallHeightIn[] | null }): boolean {
    const hs = room.wall_heights;
    if (!hs || room.points.length < 3) {
        return false;
    }
    return room.points.every((_, i) => {
        const h = hs[i];
        return (Array.isArray(h) ? h : [h]).every(x => typeof x === 'number' && x <= OPEN_WALL);
    });
}

export interface SunSceneIn {
    floors: SunFloorIn[];
    north: number;
    /** The roof's faces (solar.ts `roofFaces`) and its windows as four corners each with the room below. */
    faces: Face[];
    roofWindows: { id: string; floor: string; room: string; corners: [V3, V3, V3, V3]; n: V3 }[];
    /** The height of the ground or the area at a point outside on a floor. */
    ground(floor: string, x: number, z: number): number;
    surroundings?: Surroundings | null;
}

/** The kinds of areas outside that get a row of their own. */
export const SUN_AREAS: ReadonlySet<string> = new Set(['terrace', 'balcony', 'lawn', 'bed']);

/** What is lit and what casts shadow: windows, areas and the shade, from the plan. */
export function sunScene(input: SunSceneIn): { windows: SunWindow[]; areas: SunArea[]; shade: Shade } {
    const prisms: Prism[] = [];
    const windows: SunWindow[] = [];
    const areas: SunArea[] = [];
    const floors = [...input.floors].sort((a, b) => a.elevation - b.elevation);
    floors.forEach((floor, i) => {
        const next = floors[i + 1];
        for (const room of floor.rooms) {
            if (room.outdoor || room.points.length < 3) {
                continue;
            }
            if (openRoom(room)) {
                // open to the sky: lit like an area outside, and its low walls shade only near the floor
                areas.push({
                    id: room.id,
                    floor: floor.id,
                    room: true,
                    points: samplePoints(room.points, () => floor.elevation + 0.1),
                });
                continue;
            }
            const top = floor.elevation + (room.ceiling_height ?? floor.height);
            // up to the floor above, the slab between them included
            prisms.push(prism(room.points, floor.elevation, next ? Math.max(top, next.elevation) : top + 0.2));
        }
        for (const w of floor.walls) {
            if (w.points.length >= 3) {
                prisms.push(prism(w.points, floor.elevation, floor.elevation + (w.height ?? floor.height)));
            }
        }
        for (const a of floor.outdoor) {
            if (a.points.length < 3) {
                continue;
            }
            const c: Vec2 = [
                a.points.reduce((s, p) => s + p[0], 0) / a.points.length,
                a.points.reduce((s, p) => s + p[1], 0) / a.points.length,
            ];
            const top = input.ground(floor.id, c[0], c[1]);
            // a balcony's slab shades what is below it
            if (a.type === 'balcony' && top > 0.5) {
                prisms.push(prism(a.points, top - 0.2, top));
            }
            if (SUN_AREAS.has(a.type)) {
                areas.push({
                    id: a.id,
                    floor: floor.id,
                    points: samplePoints(a.points, (x, z) => input.ground(floor.id, x, z) + 0.1),
                });
            }
        }
        for (const o of floor.openings) {
            if (!o.exterior || !o.room || !(o.type === 'window' || (o.type === 'door' && o.glass))) {
                continue;
            }
            const len = Math.hypot(o.p1[0] - o.p0[0], o.p1[1] - o.p0[1]);
            if (len < 0.05) {
                continue;
            }
            const out: Vec2 = [-o.n[0], -o.n[1]];
            const off = o.across[1] + 0.03;
            const sill = floor.elevation + Math.max(0, o.sill ?? 0);
            const h = Math.max(0.1, o.height ?? 1.2);
            const points: V3[] = [];
            for (const u of [0.2, 0.5, 0.8]) {
                for (const v of [0.2, 0.5, 0.8]) {
                    points.push([
                        o.p0[0] + (o.p1[0] - o.p0[0]) * u + out[0] * off,
                        sill + h * v,
                        o.p0[1] + (o.p1[1] - o.p0[1]) * u + out[1] * off,
                    ]);
                }
            }
            windows.push({
                id: o.id ?? `${floor.id}:${windows.length}`,
                floor: floor.id,
                room: o.room,
                points,
                out: [out[0], 0, out[1]],
                roof: false,
            });
        }
        // a deck hatch: a window looking up, into the room of the floor below
        const lower = floors[i - 1];
        for (const h of floor.hatches ?? []) {
            const room = lower?.rooms.find(r => !r.outdoor && r.points.length >= 3 && inPoly([h.x, h.z], r.points));
            if (!lower || !room) {
                continue;
            }
            const a = (h.rotation * Math.PI) / 180;
            const at = (x: number, z: number): V3 => [
                h.x + x * Math.cos(a) - z * Math.sin(a),
                floor.elevation + 0.1,
                h.z + x * Math.sin(a) + z * Math.cos(a),
            ];
            const [u, v] = [h.w / 4, h.d / 4];
            windows.push({
                id: h.id,
                floor: lower.id,
                room: room.id,
                points: [at(0, 0), at(-u, -v), at(u, -v), at(-u, v), at(u, v)],
                out: [0, 1, 0],
                roof: true,
                hatch: true,
            });
        }
    });
    for (const w of input.roofWindows) {
        const [a, b, c, d] = w.corners;
        const up = (p: V3): V3 => [p[0] + w.n[0] * 0.12, p[1] + w.n[1] * 0.12, p[2] + w.n[2] * 0.12];
        const mid = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
        windows.push({
            id: w.id,
            floor: w.floor,
            room: w.room,
            points: [mid(a, c), mid(a, mid(a, c)), mid(c, mid(a, c)), mid(b, mid(b, d)), mid(d, mid(b, d))].map(up),
            out: w.n,
            roof: true,
        });
    }
    const balls: Ball[] = [];
    const sur = input.surroundings;
    if (sur) {
        const off = new Set(sur.off ?? []);
        const dx = sur.dx ?? 0;
        const dz = sur.dz ?? 0;
        const toPlan = (flat: number[]): Vec2[] => pairs(flat).map(([e, n]) => mapToPlan(e, n, input.north, dx, dz));
        const rooms = input.floors.flatMap(f => f.rooms.filter(r => !r.outdoor).map(r => r.points));
        if (!off.has('buildings')) {
            for (const b of sur.buildings ?? []) {
                if (b.p.length < 6 || onPlan(b, rooms, input.north, dx, dz)) {
                    continue;
                }
                // a pitched roof counts with half its height
                prisms.push(prism(toPlan(b.p), b.min ?? 0, b.h + (b.roof ?? 0) / 2));
            }
        }
        if (!off.has('trees')) {
            const all = [...rooms, ...input.floors.flatMap(f => f.outdoor.map(a => a.points))].flat();
            const plot = all.length ? box(all) : null;
            const conifers = new Set(sur.conifers ?? []);
            toPlan(sur.trees ?? []).forEach(([x, z], i) => {
                // no tree of the map on the plot (as the surroundings draw them)
                if (plot && x > plot[0] - 0.5 && x < plot[2] + 0.5 && z > plot[1] - 0.5 && z < plot[3] + 0.5) {
                    return;
                }
                // an average tree of the map, 11 m high: a broadleaf crown, or the cone of a conifer as a ball
                balls.push(
                    conifers.has(i) ? { c: [x, 6.2, z], r: 2.4, leaf: false } : { c: [x, 7, z], r: 3.3, leaf: true },
                );
            });
        }
    }
    return { windows, areas, shade: { prisms, faces: input.faces, balls } };
}

export interface SunResult {
    steps: SunStep[];
    windows: Map<string, SunDay>;
    /** Per room (`floor:room`): the sun of all its windows together, of a room open to the sky by its share. */
    rooms: Map<string, SunDay>;
    /** The rooms open to the sky (`floor:room`). */
    open: Set<string>;
    areas: Map<string, SunDay>;
}

/** The sun hours of a day: every window, every room by its windows, every area outside. */
export function sunHours(
    scene: { windows: SunWindow[]; areas: SunArea[]; shade: Shade },
    steps: SunStep[],
    leaves: boolean,
): SunResult {
    const windows = new Map<string, SunDay>();
    const perRoom = new Map<string, number[]>();
    const add = (key: string, slots: number[]): void => {
        const was = perRoom.get(key);
        perRoom.set(key, was ? was.map((v, i) => Math.max(v, slots[i])) : slots);
    };
    for (const w of scene.windows) {
        const slots = windowSun(w, steps, scene.shade, leaves);
        windows.set(w.id, sunDay(slots, steps));
        add(`${w.floor}:${w.room}`, slots);
    }
    const open = new Set<string>();
    const areas = new Map<string, SunDay>();
    for (const a of scene.areas) {
        const slots = areaSun(a, steps, scene.shade, leaves);
        if (a.room) {
            open.add(`${a.floor}:${a.id}`);
            add(`${a.floor}:${a.id}`, slots);
        } else {
            areas.set(a.id, sunDay(slots, steps));
        }
    }
    const rooms = new Map([...perRoom].map(([k, slots]) => [k, sunDay(slots, steps)]));
    return { steps, windows, rooms, open, areas };
}
