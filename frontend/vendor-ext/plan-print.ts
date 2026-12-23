// The plan on paper (⚙ Settings → 📐 Living area → 🖨 Print): every floor on a sheet of its own at a true scale (1:100 …),
// walls filled, doors and windows as the editor draws them, furniture as outlines, the outer dimensions, the 1 m and 2 m
// lines under a roof slope, the rooms with their names and areas, and the table of the living areas (living-area.ts).
// Shown as a preview over the page and printed by the browser, as a PDF too; the drawing comes in metres from the 3D
// view's own geometry (patch `livingArea` in tasks.ts), so a door stands where the editor shows it.
import { html, nothing, render, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { inPolygon, polygonArea, type AreaRow, type PlanAreas, type Vec2 } from './living-area';

export interface PrintOpening {
    type: 'door' | 'window' | 'garage';
    /** The opening's ends on the room's line, and the normal into the room. */
    p0: Vec2;
    p1: Vec2;
    n: Vec2;
    /** How far the wall reaches into the room and out of it from that line. */
    across: [number, number];
    style: 'swing' | 'sliding' | 'passage' | 'slide';
    hingeAtP0: boolean;
    /** The door opens outwards; it has two leaves (a window: a post in the middle). */
    out: boolean;
    two: boolean;
    /** A door's leaf between its sidelights (else p0 to p1), and the sidelights' glass. */
    leaf?: [Vec2, Vec2];
    panes?: [Vec2, Vec2][];
    /** A garage door: how deep its track runs into the room. */
    depth?: number;
    /** What the sun hours need of it (sun-hours.ts): its id and room, its height, whether it leads outside and has glass. */
    id?: string;
    room?: string;
    sill?: number;
    height?: number;
    exterior?: boolean;
    glass?: boolean;
}

export interface PrintWall {
    points: Vec2[];
    a: Vec2;
    b: Vec2;
    /** Distance of the right face from the line a to b: outside for an outer wall. */
    right: number;
    exterior: boolean;
    /** Its own height in m (none: the floor's), for the sun hours. */
    height?: number;
}

export interface PrintFloor {
    id: string;
    name: string;
    rooms: { id: string; name: string; points: Vec2[] }[];
    /** Balconies and terraces. */
    outdoor: { id: string; type: string; points: Vec2[] }[];
    walls: PrintWall[];
    openings: PrintOpening[];
    furniture: Vec2[][];
    /** Stairs: their outlines and treads, drawn with or without the furniture. */
    stairs: Vec2[][];
    treads: [Vec2, Vec2][];
    /** Openings in the floor a stair comes up through (drawn crossed). */
    holes: Vec2[][];
    /** Where a roof slope leaves 1 m and 2 m of headroom. */
    headroom: { h: number; a: Vec2; b: Vec2 }[];
}

export type Paper = 'a4' | 'a3';

export interface PrintSetup {
    paper: Paper;
    scale: number;
    furniture: boolean;
    table: boolean;
}

export interface PrintInput {
    /** The plan's name, on every sheet. */
    title: string;
    floors: PrintFloor[];
    areas: PlanAreas;
    /** Direction of north, degrees clockwise from up. */
    north: number;
    lang: string;
    t(key: string, vars?: Record<string, string | number>): string;
    /** The name of a row in the table (an area without a name: its kind). */
    label(row: AreaRow): string;
    /** How a row counts ("full", "1.2 m² under 2 m half"). */
    note(row: AreaRow): string;
    /** An area with its unit. */
    area(v: number): string;
}

/** Sheets in landscape, millimetres. */
export const PAPERS: Record<Paper, [number, number]> = { a4: [297, 210], a3: [420, 297] };
export const SCALES: readonly number[] = [50, 100, 200];
/** When a floor does not fit, the next of these that does. */
const STEPS: readonly number[] = [50, 100, 200, 250, 500, 1000];
const MARGIN = 10;
const HEAD = 12;
const FOOT = 16;
/** Around the drawing: the labels left and above, the dimension chains right and below. */
const PAD = 4;
const DIM = 16;
const TABLE_W = 104;
const ROW_H = 5;
const TABLE_HEAD = 9;

export interface Box {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}

/** What a floor's drawing spans in metres: its walls, rooms, balconies and terraces. */
export function contentBox(f: PrintFloor): Box | null {
    const pts = [
        ...f.walls.flatMap(w => w.points),
        ...f.rooms.flatMap(r => r.points),
        ...f.outdoor.flatMap(a => a.points),
    ];
    if (!pts.length) {
        return null;
    }
    return {
        x0: Math.min(...pts.map(p => p[0])),
        z0: Math.min(...pts.map(p => p[1])),
        x1: Math.max(...pts.map(p => p[0])),
        z1: Math.max(...pts.map(p => p[1])),
    };
}

export function sheetSize(paper: Paper, landscape: boolean): [number, number] {
    const [w, h] = PAPERS[paper];
    return landscape ? [w, h] : [h, w];
}

/** The space for the drawing on a sheet (mm). */
export function drawingSpace(paper: Paper, landscape: boolean): [number, number] {
    const [w, h] = sheetSize(paper, landscape);
    return [w - 2 * MARGIN, h - 2 * MARGIN - HEAD - FOOT];
}

/** The drawing's size on paper (mm) at a scale, with its labels and dimension chains. */
export function drawingSize(box: Box, scale: number): [number, number] {
    const k = 1000 / scale;
    return [(box.x1 - box.x0) * k + PAD + DIM, (box.z1 - box.z0) * k + PAD + DIM];
}

/** The scale a floor is drawn at: the one asked for, else the next that fits the sheet. */
export function scaleFor(box: Box, space: [number, number], wanted: number): number {
    for (const s of STEPS) {
        if (s < wanted) {
            continue;
        }
        const [w, h] = drawingSize(box, s);
        if (w <= space[0] && h <= space[1]) {
            return s;
        }
    }
    return STEPS[STEPS.length - 1];
}

export interface Sheet {
    floor: PrintFloor;
    box: Box;
    scale: number;
    /** Where the table of the living areas goes: beside the drawing, below it, or on a sheet of its own. */
    table: 'right' | 'below' | 'page' | null;
}

export function tableHeight(rows: number, total: boolean): number {
    return TABLE_HEAD + (rows + 1 + (total ? 1 : 0)) * ROW_H;
}

/**
 * The sheets: one per floor with something drawn, all in the orientation that keeps the scale asked for on most
 * floors (landscape when both do). A floor too big for it gets the next scale that fits.
 */
export function planSheets(
    floors: readonly PrintFloor[],
    setup: PrintSetup,
    rows: (floor: string) => number,
): { landscape: boolean; sheets: Sheet[] } {
    const drawn = floors
        .map(floor => ({ floor, box: contentBox(floor) }))
        .filter((x): x is { floor: PrintFloor; box: Box } => !!x.box);
    const kept = (landscape: boolean): number =>
        drawn.filter(d => scaleFor(d.box, drawingSpace(setup.paper, landscape), setup.scale) === setup.scale).length;
    const landscape = kept(true) >= kept(false);
    const space = drawingSpace(setup.paper, landscape);
    const sheets = drawn.map((d, i) => {
        const scale = scaleFor(d.box, space, setup.scale);
        let table: Sheet['table'] = null;
        if (setup.table) {
            const [w, h] = drawingSize(d.box, scale);
            const th = tableHeight(rows(d.floor.id), i === drawn.length - 1 && drawn.length > 1);
            table = space[0] - w >= TABLE_W + 6 && th <= space[1] ? 'right' : space[1] - h >= th + 4 ? 'below' : 'page';
        }
        return { floor: d.floor, box: d.box, scale, table };
    });
    return { landscape, sheets };
}

/** Sorted values without the ones closer than `tol` to the one before. */
export function chainValues(values: readonly number[], tol = 0.005): number[] {
    const out: number[] = [];
    for (const v of [...values].sort((a, b) => a - b)) {
        if (!out.length || v - out[out.length - 1] > tol) {
            out.push(v);
        }
    }
    return out;
}

/** The corners on the outer faces of the outer walls: where the outer dimension chains stop. */
export function outerCorners(walls: readonly PrintWall[]): Vec2[] {
    const at = new Map<string, { p: Vec2; dirs: Vec2[] }>();
    for (const w of walls) {
        if (!w.exterior) {
            continue;
        }
        const dx = w.b[0] - w.a[0];
        const dz = w.b[1] - w.a[1];
        const len = Math.hypot(dx, dz);
        if (len < 1e-6) {
            continue;
        }
        for (const v of w.points) {
            const side = (dx * (v[1] - w.a[1]) - dz * (v[0] - w.a[0])) / len;
            if (Math.abs(side + w.right) < 0.003) {
                const key = `${Math.round(v[0] * 1000)},${Math.round(v[1] * 1000)}`;
                const e = at.get(key) ?? { p: v, dirs: [] };
                e.dirs.push([dx / len, dz / len]);
                at.set(key, e);
            }
        }
    }
    // two walls in line meet where an inner wall joins them: no corner
    return [...at.values()]
        .filter(
            e => e.dirs.length === 1 || e.dirs.some(d => Math.abs(d[0] * e.dirs[0][1] - d[1] * e.dirs[0][0]) > 0.02),
        )
        .map(e => e.p);
}

/** Whether two segments cross or touch. */
function segmentsMeet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
    const side = (p: Vec2, q: Vec2, r: Vec2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = side(c, d, a);
    const d2 = side(c, d, b);
    const d3 = side(a, b, c);
    const d4 = side(a, b, d);
    return d1 * d2 <= 0 && d3 * d4 <= 0 && (d1 !== 0 || d2 !== 0 || d3 !== 0 || d4 !== 0);
}

/** Whether a label of w × h around p overlaps a polygon. */
function boxHits(p: Vec2, size: Vec2, poly: readonly Vec2[]): boolean {
    const [hw, hh] = [size[0] / 2, size[1] / 2];
    const corners: Vec2[] = [
        [p[0] - hw, p[1] - hh],
        [p[0] + hw, p[1] - hh],
        [p[0] + hw, p[1] + hh],
        [p[0] - hw, p[1] + hh],
    ];
    if (corners.some(c => inPolygon(c, poly)) || inPolygon(p, poly)) {
        return true;
    }
    if (poly.some(q => Math.abs(q[0] - p[0]) <= hw && Math.abs(q[1] - p[1]) <= hh)) {
        return true;
    }
    return poly.some((q, i) => {
        const r = poly[(i + 1) % poly.length];
        return corners.some((c, j) => segmentsMeet(q, r, c, corners[(j + 1) % 4]));
    });
}

/**
 * Where a room's name goes: its centroid, when that is inside and its label (`size`: width and height in metres
 * around the point) stays clear of what is in the way (the hole a stair comes up through, the stair itself); else
 * the point inside whose label stays clear and that lies farthest from the edges; when no label fits clear, the
 * point farthest from the edges and from what is in the way.
 */
export function labelPoint(
    points: readonly Vec2[],
    avoid: readonly (readonly Vec2[])[] = [],
    size: Vec2 = [0, 0],
): Vec2 {
    let a = 0;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const q = points[(i + 1) % points.length];
        const c = p[0] * q[1] - q[0] * p[1];
        a += c;
        cx += (p[0] + q[0]) * c;
        cz += (p[1] + q[1]) * c;
    }
    const x0 = Math.min(...points.map(p => p[0]));
    const x1 = Math.max(...points.map(p => p[0]));
    const z0 = Math.min(...points.map(p => p[1]));
    const z1 = Math.max(...points.map(p => p[1]));
    // only what lies within the room's box can be in the way
    const ways = avoid.filter(
        w =>
            w.length >= 3 &&
            Math.max(...w.map(p => p[0])) > x0 &&
            Math.min(...w.map(p => p[0])) < x1 &&
            Math.max(...w.map(p => p[1])) > z0 &&
            Math.min(...w.map(p => p[1])) < z1,
    );
    const clear = (p: Vec2): boolean => !ways.some(w => boxHits(p, size, w));
    if (Math.abs(a) > 1e-9) {
        const c: Vec2 = [cx / (3 * a), cz / (3 * a)];
        if (inPolygon(c, points) && clear(c)) {
            return c;
        }
    }
    const edges = (p: Vec2, list: readonly Vec2[]): number =>
        Math.min(...list.map((q, k) => segmentDistance(p, q, list[(k + 1) % list.length])));
    let best: Vec2 = points[0] ?? [0, 0];
    let far = -1;
    let fits = false;
    const n = 32;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            const p: Vec2 = [x0 + ((i + 0.5) / n) * (x1 - x0), z0 + ((j + 0.5) / n) * (z1 - z0)];
            if (!inPolygon(p, points) || ways.some(w => inPolygon(p, w))) {
                continue;
            }
            const free = clear(p);
            if (fits && !free) {
                continue;
            }
            // a label that fits: farthest from the room's edges; else also from what is in the way
            const d = Math.min(edges(p, points), ...(free ? [] : ways.map(w => edges(p, w))));
            if ((free && !fits) || d > far) {
                far = d;
                best = p;
                fits = fits || free;
            }
        }
    }
    return far < 0 && Math.abs(a) > 1e-9 ? [cx / (3 * a), cz / (3 * a)] : best;
}

function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

/** The part of a segment inside a box (Liang–Barsky), or null. */
export function clipSegment(a: Vec2, b: Vec2, box: Box): [Vec2, Vec2] | null {
    let t0 = 0;
    let t1 = 1;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    for (const [p, q] of [
        [-dx, a[0] - box.x0],
        [dx, box.x1 - a[0]],
        [-dz, a[1] - box.z0],
        [dz, box.z1 - a[1]],
    ]) {
        if (Math.abs(p) < 1e-12) {
            if (q < 0) {
                return null;
            }
            continue;
        }
        const r = q / p;
        if (p < 0) {
            t0 = Math.max(t0, r);
        } else {
            t1 = Math.min(t1, r);
        }
        if (t0 > t1) {
            return null;
        }
    }
    return [
        [a[0] + dx * t0, a[1] + dz * t0],
        [a[0] + dx * t1, a[1] + dz * t1],
    ];
}

/** The lines of a door or window symbol in plan metres: [kind, points] ("line", "arc" from hinge over the leaf to the free end, "gap"). */
export type SymbolPart =
    | { kind: 'gap'; points: Vec2[] }
    | { kind: 'line' | 'dash'; a: Vec2; b: Vec2 }
    | { kind: 'arc'; hinge: Vec2; leaf: Vec2; free: Vec2 };

export function openingSymbol(o: PrintOpening): SymbolPart[] {
    const { p0, p1, n } = o;
    const [inside, outside] = o.across;
    const at = (p: Vec2, k: number): Vec2 => [p[0] + n[0] * k, p[1] + n[1] * k];
    const parts: SymbolPart[] = [
        {
            kind: 'gap',
            points: [at(p0, inside + 0.01), at(p1, inside + 0.01), at(p1, -outside - 0.01), at(p0, -outside - 0.01)],
        },
    ];
    const mid = (inside - outside) / 2;
    const line = (a: Vec2, b: Vec2, k: number): SymbolPart => ({ kind: 'line', a: at(a, k), b: at(b, k) });
    const lerp = (a: Vec2, b: Vec2, k: number): Vec2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    if (o.type === 'garage') {
        const deep = Math.max(0.3, o.depth ?? 2);
        parts.push(
            line(p0, p1, inside - 0.04),
            { kind: 'dash', a: at(p0, inside), b: at(p0, inside + deep) },
            { kind: 'dash', a: at(p1, inside), b: at(p1, inside + deep) },
        );
    } else if (o.type === 'window') {
        if (o.style === 'slide') {
            const [f0, f1, s0, s1] = o.hingeAtP0
                ? [lerp(p0, p1, 0), lerp(p0, p1, 0.55), lerp(p0, p1, 0.45), lerp(p0, p1, 1)]
                : [lerp(p0, p1, 0.45), lerp(p0, p1, 1), lerp(p0, p1, 0), lerp(p0, p1, 0.55)];
            parts.push(line(f0, f1, mid - 0.04), line(s0, s1, mid + 0.04));
        } else {
            parts.push(line(p0, p1, mid + 0.035), line(p0, p1, mid - 0.035));
            if (o.two) {
                const m = lerp(p0, p1, 0.5);
                parts.push({ kind: 'line', a: at(m, inside), b: at(m, -outside) });
            }
        }
    } else {
        for (const [a, b] of o.panes ?? []) {
            parts.push(line(a, b, mid + 0.035), line(a, b, mid - 0.035));
        }
        const [l0, l1] = o.leaf ?? [p0, p1];
        const face = o.out ? -outside : inside;
        if (o.style === 'sliding') {
            parts.push(line(l0, l1, face));
        } else if (o.style === 'swing') {
            const width = Math.hypot(l1[0] - l0[0], l1[1] - l0[1]) * (o.two ? 0.5 : 1);
            const swing = (hinge: Vec2, free: Vec2): SymbolPart => ({
                kind: 'arc',
                hinge: at(hinge, face),
                leaf: at(hinge, face + (o.out ? -width : width)),
                free: at(free, face),
            });
            if (o.two) {
                const m = lerp(l0, l1, 0.5);
                parts.push(swing(l0, m), swing(l1, m));
            } else {
                parts.push(o.hingeAtP0 ? swing(l0, l1) : swing(l1, l0));
            }
        }
    }
    return parts;
}

// ------------------------------------------------------------------ drawing

const fmt = (lang: string, v: number, digits = 2): string =>
    new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

const pts = (list: readonly Vec2[]): string => list.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');

function drawing(input: PrintInput, s: Sheet, setup: PrintSetup): SVGTemplateResult {
    const f = s.floor;
    const k = 1000 / s.scale;
    const [w, h] = drawingSize(s.box, s.scale);
    const P = (p: Vec2): Vec2 => [PAD + (p[0] - s.box.x0) * k, PAD + (p[1] - s.box.z0) * k];
    const poly = (list: readonly Vec2[]): string => pts(list.map(P));
    const ln = (a: Vec2, b: Vec2, cls: string): SVGTemplateResult => {
        const [x1, y1] = P(a);
        const [x2, y2] = P(b);
        return svg`<line class=${cls} x1=${x1.toFixed(2)} y1=${y1.toFixed(2)} x2=${x2.toFixed(2)} y2=${y2.toFixed(2)} />`;
    };
    const inside = (p: Vec2): boolean =>
        f.rooms.some(r => inPolygon(p, r.points)) || f.outdoor.some(a => inPolygon(p, a.points));
    const furniture = setup.furniture
        ? f.furniture.filter(item =>
              inside([
                  item.reduce((t, p) => t + p[0], 0) / item.length,
                  item.reduce((t, p) => t + p[1], 0) / item.length,
              ]),
          )
        : [];
    const symbols = f.openings.flatMap(o => openingSymbol(o));
    const symbol = (part: SymbolPart): SVGTemplateResult => {
        if (part.kind === 'gap') {
            return svg`<polygon class="fp3d-pp-gap" points=${poly(part.points)} />`;
        }
        if (part.kind === 'arc') {
            const [hx, hy] = P(part.hinge);
            const [lx, ly] = P(part.leaf);
            const [fx, fy] = P(part.free);
            const r = Math.hypot(lx - hx, ly - hy);
            const sweep = (lx - hx) * (fy - hy) - (ly - hy) * (fx - hx) > 0 ? 1 : 0;
            return svg`<path class="fp3d-pp-door" d=${`M${hx.toFixed(2)} ${hy.toFixed(2)}L${lx.toFixed(2)} ${ly.toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 ${sweep} ${fx.toFixed(2)} ${fy.toFixed(2)}`} />`;
        }
        return ln(part.a, part.b, part.kind === 'dash' ? 'fp3d-pp-sym fp3d-pp-dash' : 'fp3d-pp-sym');
    };
    // the outer dimensions: a chain along the corners of the outer faces, the whole length outside it
    const corners = outerCorners(f.walls);
    // the house's outer faces; a floor without outer walls: what it spans
    const xs = chainValues(corners.length ? corners.map(p => p[0]) : [s.box.x0, s.box.x1]);
    const zs = chainValues(corners.length ? corners.map(p => p[1]) : [s.box.z0, s.box.z1]);
    const bottom = PAD + (s.box.z1 - s.box.z0) * k;
    const right = PAD + (s.box.x1 - s.box.x0) * k;
    const chain = (values: number[], at: number, across: boolean): SVGTemplateResult => {
        const pos = (v: number): number => PAD + (v - (across ? s.box.z0 : s.box.x0)) * k;
        const a = pos(values[0]);
        const b = pos(values[values.length - 1]);
        const tick = (v: number): SVGTemplateResult => {
            const p = pos(v);
            return across
                ? svg`<line class="fp3d-pp-dim" x1=${(at - 0.8).toFixed(2)} y1=${(p + 0.8).toFixed(2)} x2=${(at + 0.8).toFixed(2)} y2=${(p - 0.8).toFixed(2)} />`
                : svg`<line class="fp3d-pp-dim" x1=${(p - 0.8).toFixed(2)} y1=${(at + 0.8).toFixed(2)} x2=${(p + 0.8).toFixed(2)} y2=${(at - 0.8).toFixed(2)} />`;
        };
        const label = (v0: number, v1: number): SVGTemplateResult | typeof nothing => {
            const len = (v1 - v0) * k;
            if (len < 7) {
                return nothing;
            }
            const m = (pos(v0) + pos(v1)) / 2;
            const text = fmt(input.lang, v1 - v0);
            return across
                ? svg`<text class="fp3d-pp-dimtext" transform=${`translate(${(at - 0.9).toFixed(2)} ${m.toFixed(2)}) rotate(-90)`}>${text}</text>`
                : svg`<text class="fp3d-pp-dimtext" x=${m.toFixed(2)} y=${(at - 0.9).toFixed(2)}>${text}</text>`;
        };
        return svg`${
            across
                ? svg`<line class="fp3d-pp-dim" x1=${at.toFixed(2)} y1=${a.toFixed(2)} x2=${at.toFixed(2)} y2=${b.toFixed(2)} />`
                : svg`<line class="fp3d-pp-dim" x1=${a.toFixed(2)} y1=${at.toFixed(2)} x2=${b.toFixed(2)} y2=${at.toFixed(2)} />`
        }${values.map(tick)}${values.slice(1).map((v, i) => label(values[i], v))}`;
    };
    const chains = (values: number[], base: number, across: boolean): SVGTemplateResult => {
        const whole = [values[0], values[values.length - 1]];
        const detailed = values.length > 2 && values.length <= 17;
        return detailed
            ? svg`${chain(values, base + 6, across)}${chain(whole, base + 12, across)}`
            : chain(whole, base + 6, across);
    };
    const headroom = f.headroom
        .map(l => ({ l, c: clipSegment(l.a, l.b, s.box) }))
        .filter(
            (x): x is { l: PrintFloor['headroom'][number]; c: [Vec2, Vec2] } =>
                !!x.c && Math.hypot(x.c[1][0] - x.c[0][0], x.c[1][1] - x.c[0][1]) > 0.2,
        );
    // a name and its area: the box of the two lines on paper (a glyph about 0.56 of the font size wide), in metres
    const textBox = (...lines: [string, number][]): Vec2 => [
        Math.max(...lines.map(([t, mm]) => t.length * mm * 0.56)) / k + 0.1,
        (lines.reduce((sum, [, mm]) => sum + mm, 0) * 1.05) / k + 0.1,
    ];
    const inTheWay = [...f.holes, ...f.stairs];
    const labels = f.rooms
        .filter(r => r.points.length >= 3)
        .map(r => {
            const row = input.areas.floors.find(x => x.id === f.id)?.rows.find(x => x.kind === 'room' && x.id === r.id);
            const wide = (Math.max(...r.points.map(p => p[0])) - Math.min(...r.points.map(p => p[0]))) * k;
            const size = Math.max(1.3, Math.min(2.6, wide / Math.max(4, r.name.length * 0.62)));
            const area = row ? input.area(row.net) : input.area(polygonArea(r.points));
            const [x, y] = P(labelPoint(r.points, inTheWay, textBox([r.name, size], [area, size * 0.85])));
            return svg`<text class="fp3d-pp-room" x=${x.toFixed(2)} y=${(y - size * 0.15).toFixed(2)} font-size=${size.toFixed(2)}>${r.name}</text>
                <text class="fp3d-pp-roomarea" x=${x.toFixed(2)} y=${(y + size * 1.05).toFixed(2)} font-size=${(size * 0.85).toFixed(2)}>${area}</text>`;
        });
    const outLabels = f.outdoor.map(a => {
        const row = input.areas.floors.find(x => x.id === f.id)?.rows.find(x => x.kind === 'outdoor' && x.id === a.id);
        if (!row || a.points.length < 3) {
            return nothing;
        }
        const [x, y] = P(labelPoint(a.points, inTheWay, textBox([input.label(row), 2], [input.area(row.net), 1.8])));
        return svg`<text class="fp3d-pp-room fp3d-pp-outname" x=${x.toFixed(2)} y=${(y - 0.3).toFixed(2)} font-size="2">${input.label(row)}</text>
            <text class="fp3d-pp-roomarea" x=${x.toFixed(2)} y=${(y + 2).toFixed(2)} font-size="1.8">${input.area(row.net)}</text>`;
    });
    const cross = (hole: Vec2[]): SVGTemplateResult => {
        const n = hole.length;
        const q = (i: number): Vec2 => hole[Math.round(i) % n];
        return svg`<polygon class="fp3d-pp-hole" points=${poly(hole)} />${ln(q(0), q(n / 2), 'fp3d-pp-holex')}${ln(q(n / 4), q((3 * n) / 4), 'fp3d-pp-holex')}`;
    };
    return svg`<svg class="fp3d-pp-draw" xmlns="http://www.w3.org/2000/svg" width=${`${w.toFixed(1)}mm`} height=${`${h.toFixed(1)}mm`} viewBox=${`0 0 ${w.toFixed(2)} ${h.toFixed(2)}`}>
        ${f.outdoor.map(a => svg`<polygon class="fp3d-pp-out" points=${poly(a.points)} />`)}
        ${f.rooms.map(r => svg`<polygon class="fp3d-pp-floor" points=${poly(r.points)} />`)}
        ${furniture.map(item => svg`<polygon class="fp3d-pp-furn" points=${poly(item)} />`)}
        ${f.stairs.map(item => svg`<polygon class="fp3d-pp-stair" points=${poly(item)} />`)}
        ${f.treads.map(([a, b]) => ln(a, b, 'fp3d-pp-tread'))}
        ${f.holes.filter(hole => hole.length >= 3).map(cross)}
        ${f.walls.map(wall => svg`<polygon class=${wall.exterior ? 'fp3d-pp-wall fp3d-pp-ext' : 'fp3d-pp-wall'} points=${poly(wall.points)} />`)}
        ${symbols.map(symbol)}
        ${headroom.map(({ l, c }) => {
            // a quarter along the line: its middle is where a partition often stands
            const [mx, my] = P([c[0][0] + (c[1][0] - c[0][0]) * 0.25, c[0][1] + (c[1][1] - c[0][1]) * 0.25]);
            return svg`${ln(c[0], c[1], 'fp3d-pp-headroom')}<text class="fp3d-pp-headtext" x=${mx.toFixed(2)} y=${(my - 0.7).toFixed(2)}>${fmt(input.lang, l.h)} m</text>`;
        })}
        ${labels}
        ${outLabels}
        ${chains(xs, bottom, false)}
        ${chains(zs, right, true)}
    </svg>`;
}

function north(deg: number): SVGTemplateResult {
    const r = (deg * Math.PI) / 180;
    return svg`<svg class="fp3d-pp-north" width="14mm" height="14mm" viewBox="-9 -9 18 18">
        <circle r="5" class="fp3d-pp-dim" />
        <g transform=${`rotate(${deg})`}><path d="M0 -4.4 L1.9 2.6 L0 1.3 L-1.9 2.6 Z" class="fp3d-pp-arrow" /></g>
        <text x=${(Math.sin(r) * 7.1).toFixed(2)} y=${(-Math.cos(r) * 7.1 + 1).toFixed(2)} class="fp3d-pp-n">N</text>
    </svg>`;
}

function scaleBar(scale: number, lang: string): SVGTemplateResult {
    const metres = scale <= 100 ? 5 : scale <= 250 ? 10 : 50;
    const step = metres / 5;
    const k = 1000 / scale;
    const w = metres * k;
    return svg`<svg class="fp3d-pp-bar-scale" width=${`${(w + 12).toFixed(1)}mm`} height="8mm" viewBox=${`-2 -4 ${(w + 12).toFixed(2)} 8`}>
        ${Array.from({ length: 5 }, (_, i) => svg`<rect x=${(i * step * k).toFixed(2)} y="0" width=${(step * k).toFixed(2)} height="1.4" class=${i % 2 ? 'fp3d-pp-white' : 'fp3d-pp-black'} />`)}
        <text x="0" y="-0.9" class="fp3d-pp-dimtext">0</text>
        <text x=${w.toFixed(2)} y="-0.9" class="fp3d-pp-dimtext">${fmt(lang, metres, 0)} m</text>
    </svg>`;
}

function table(input: PrintInput, s: Sheet, last: boolean): TemplateResult {
    const floor = input.areas.floors.find(x => x.id === s.floor.id);
    const rows = floor?.rows ?? [];
    return html`<table class="fp3d-pp-table">
        <thead>
            <tr>
                <th>${input.t('la_col_room')}</th>
                <th>${input.t('la_col_counts')}</th>
                <th class="fp3d-pp-num">${input.t('la_col_net')}</th>
                <th class="fp3d-pp-num">${input.t('la_col_living')}</th>
            </tr>
        </thead>
        <tbody>
            ${rows.map(
                r =>
                    html`<tr>
                        <td>${input.label(r)}</td>
                        <td class="fp3d-pp-note">${input.note(r)}</td>
                        <td class="fp3d-pp-num">${input.area(r.net)}</td>
                        <td class="fp3d-pp-num">${input.area(r.living)}</td>
                    </tr>`,
            )}
        </tbody>
        <tfoot>
            <tr>
                <td colspan="2">${input.t('la_floor_sum', { floor: s.floor.name })}</td>
                <td class="fp3d-pp-num">${input.area(floor?.net ?? 0)}</td>
                <td class="fp3d-pp-num">${input.area(floor?.living ?? 0)}</td>
            </tr>
            ${
                last
                    ? html`<tr class="fp3d-pp-total">
                          <td colspan="2">${input.t('la_total')}</td>
                          <td class="fp3d-pp-num">${input.area(input.areas.net)}</td>
                          <td class="fp3d-pp-num">${input.area(input.areas.living)}</td>
                      </tr>`
                    : nothing
            }
        </tfoot>
    </table>`;
}

function sheetHead(input: PrintInput, name: string, scale: number, wanted: number, paper: Paper): TemplateResult {
    const date = new Intl.DateTimeFormat(input.lang, { dateStyle: 'medium' }).format(new Date());
    return html`<header class="fp3d-pp-head">
        <b>${input.title ? `${input.title} · ` : ''}${name}</b>
        <span
            >${scale === wanted ? input.t('pp_scale_is', { s: scale }) : input.t('pp_scale_other', { s: scale, w: wanted })}
            · ${paper.toUpperCase()} · ${date}</span
        >
    </header>`;
}

export function sheets(input: PrintInput, setup: PrintSetup): { landscape: boolean; html: TemplateResult } {
    const rows = (id: string): number => input.areas.floors.find(f => f.id === id)?.rows.length ?? 0;
    const { landscape, sheets: list } = planSheets(input.floors, setup, rows);
    const [W, H] = sheetSize(setup.paper, landscape);
    const size = `width:${W}mm;height:${H}mm`;
    const out: TemplateResult[] = [];
    list.forEach((s, i) => {
        const last = i === list.length - 1 && list.length > 1;
        const [dw, dh] = drawingSize(s.box, s.scale);
        const where =
            s.table === 'right'
                ? `left:${MARGIN + dw + 6}mm;top:${MARGIN + HEAD}mm;width:${TABLE_W}mm`
                : `left:${MARGIN}mm;top:${MARGIN + HEAD + dh + 4}mm;width:${Math.min(W - 2 * MARGIN, 160)}mm`;
        out.push(
            html`<section
                class="fp3d-pp-sheet"
                style=${size}
            >
                ${sheetHead(input, s.floor.name, s.scale, setup.scale, setup.paper)}
                <div
                    class="fp3d-pp-place"
                    style=${`left:${MARGIN}mm;top:${MARGIN + HEAD}mm`}
                >
                    ${drawing(input, s, setup)}
                </div>
                ${
                    s.table === 'right' || s.table === 'below'
                        ? html`<div
                              class="fp3d-pp-place"
                              style=${where}
                          >
                              ${table(input, s, last)}
                          </div>`
                        : nothing
                }
                <footer class="fp3d-pp-foot">${scaleBar(s.scale, input.lang)} ${north(input.north)}</footer>
            </section>`,
        );
        if (s.table === 'page') {
            out.push(
                html`<section
                    class="fp3d-pp-sheet"
                    style=${size}
                >
                    <header class="fp3d-pp-head">
                        <b>${input.t('pp_areas_of', { floor: s.floor.name })}</b><span>${input.title}</span>
                    </header>
                    <div
                        class="fp3d-pp-place"
                        style=${`left:${MARGIN}mm;top:${MARGIN + HEAD}mm;width:${Math.min(W - 2 * MARGIN, 160)}mm`}
                    >
                        ${table(input, s, last)}
                    </div>
                </section>`,
            );
        }
    });
    if (!list.length) {
        out.push(
            html`<section
                class="fp3d-pp-sheet"
                style=${size}
            >
                <p class="fp3d-pp-empty">${input.t('pp_empty')}</p>
            </section>`,
        );
    }
    return { landscape, html: html`${out}` };
}

// ------------------------------------------------------------------ the preview over the page

const STYLE = `
.fp3d-pp { position: fixed; inset: 0; z-index: 2147483000; overflow: auto; background: #4a4e55; color: #111;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
.fp3d-pp-tools { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
  padding: 10px 16px; background: #1c1f25; color: #e8eaee; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
.fp3d-pp-tools b { margin-right: auto; font-size: 15px; }
.fp3d-pp-tools label { display: inline-flex; align-items: center; gap: 6px; }
.fp3d-pp-tools select, .fp3d-pp-tools button { font: inherit; color: inherit; background: #2c313a; border: 1px solid #4a515d;
  border-radius: 8px; padding: 6px 10px; cursor: pointer; }
.fp3d-pp-tools button.fp3d-pp-go { background: #2f6fde; border-color: #2f6fde; color: #fff; font-weight: 600; }
.fp3d-pp-hint { flex-basis: 100%; margin: 0; font-size: 12px; color: #b4bbc7; }
.fp3d-pp-sheets { display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 18px; }
.fp3d-pp-sheet { position: relative; flex: none; box-sizing: border-box; overflow: hidden; background: #fff;
  box-shadow: 0 3px 14px rgba(0,0,0,.45); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.fp3d-pp-head { position: absolute; left: ${MARGIN}mm; right: ${MARGIN}mm; top: ${MARGIN}mm; height: ${HEAD - 4}mm;
  display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; border-bottom: 0.35mm solid #111;
  font-size: 3.4mm; padding-bottom: 1mm; }
.fp3d-pp-head span { font-size: 2.8mm; white-space: nowrap; }
.fp3d-pp-place { position: absolute; }
.fp3d-pp-draw { display: block; overflow: visible; }
.fp3d-pp-foot { position: absolute; left: ${MARGIN}mm; right: ${MARGIN}mm; bottom: ${MARGIN}mm; height: ${FOOT - 3}mm;
  display: flex; justify-content: space-between; align-items: flex-end; }
.fp3d-pp-floor { fill: #fff; stroke: none; }
.fp3d-pp-out { fill: #ececec; stroke: #8c8c8c; stroke-width: 0.15; }
.fp3d-pp-furn { fill: none; stroke: #9a9a9a; stroke-width: 0.12; }
.fp3d-pp-wall { fill: #4d4d4d; stroke: #1a1a1a; stroke-width: 0.08; }
.fp3d-pp-ext { fill: #262626; }
.fp3d-pp-gap { fill: #fff; stroke: none; }
.fp3d-pp-sym { stroke: #111; stroke-width: 0.16; }
.fp3d-pp-dash { stroke-dasharray: 0.8 0.6; stroke-width: 0.12; }
.fp3d-pp-door { fill: none; stroke: #111; stroke-width: 0.13; }
.fp3d-pp-headroom { stroke: #6a6a6a; stroke-width: 0.18; stroke-dasharray: 1.4 0.9; }
.fp3d-pp-headtext { font-size: 1.9px; fill: #555; text-anchor: middle; }
.fp3d-pp-room { fill: #111; font-weight: 600; text-anchor: middle; }
.fp3d-pp-outname { font-weight: 500; fill: #333; }
.fp3d-pp-roomarea { fill: #333; text-anchor: middle; }
.fp3d-pp-stair { fill: #fff; stroke: #555; stroke-width: 0.14; }
.fp3d-pp-tread { stroke: #777; stroke-width: 0.1; }
.fp3d-pp-hole { fill: none; stroke: #555; stroke-width: 0.14; stroke-dasharray: 1 0.7; }
.fp3d-pp-holex { stroke: #888; stroke-width: 0.1; }
.fp3d-pp-dim { fill: none; stroke: #111; stroke-width: 0.13; }
.fp3d-pp-dimtext { font-size: 2.1px; fill: #111; text-anchor: middle; }
.fp3d-pp-black { fill: #111; stroke: #111; stroke-width: 0.13; }
.fp3d-pp-white { fill: #fff; stroke: #111; stroke-width: 0.13; }
.fp3d-pp-arrow { fill: #111; }
.fp3d-pp-n { font-size: 2.8px; font-weight: 700; text-anchor: middle; fill: #111; }
.fp3d-pp-table { width: 100%; border-collapse: collapse; font-size: 2.55mm; }
.fp3d-pp-table th { text-align: left; font-weight: 600; background: #eceef1; border-bottom: 0.3mm solid #111; padding: 0.9mm 1.2mm; }
.fp3d-pp-table td { padding: 0.7mm 1.2mm; border-bottom: 0.15mm solid #c8c8c8; vertical-align: top; }
.fp3d-pp-table tfoot td { font-weight: 600; border-bottom: none; border-top: 0.3mm solid #111; }
.fp3d-pp-table .fp3d-pp-total td { border-top: 0.5mm double #111; }
.fp3d-pp-num { text-align: right !important; white-space: nowrap; }
.fp3d-pp-note { color: #444; }
.fp3d-pp-empty { margin: 30mm; font-size: 4mm; }
@media print {
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; height: auto !important;
    min-height: 0 !important; overflow: visible !important; }
  body > *:not(.fp3d-pp) { display: none !important; }
  .fp3d-pp { position: static; overflow: visible; background: none; }
  .fp3d-pp-tools { display: none; }
  .fp3d-pp-sheets { display: block; padding: 0; zoom: 1 !important; }
  .fp3d-pp-sheet { box-shadow: none; margin: 0; break-after: page; page-break-after: always; }
  .fp3d-pp-sheet:last-child { break-after: auto; page-break-after: auto; }
}`;

interface Open {
    input: PrintInput;
    setup: PrintSetup;
    host: HTMLElement;
    view: HTMLElement;
    page: HTMLStyleElement;
    keys: (e: KeyboardEvent) => void;
    done?: () => void;
}

let open: Open | null = null;

function draw(): void {
    if (!open) {
        return;
    }
    const { input, setup, view, page } = open;
    const t = input.t;
    const { landscape, html: content } = sheets(input, setup);
    const [W] = sheetSize(setup.paper, landscape);
    // the sheets shrunk to the window on the screen; printed at their true size
    const zoom = Math.min(1, (window.innerWidth - 36) / ((W / 25.4) * 96));
    page.textContent = `@page { size: ${setup.paper.toUpperCase()} ${landscape ? 'landscape' : 'portrait'}; margin: 0; }`;
    const set = (patch: Partial<PrintSetup>): void => {
        Object.assign(setup, patch);
        draw();
    };
    render(
        html`<div class="fp3d-pp-tools">
                <b>${t('pp_title')}</b>
                <label
                    >${t('pp_paper')}
                    <select @change=${(e: Event) => set({ paper: (e.target as HTMLSelectElement).value as Paper })}>
                        ${(['a4', 'a3'] as const).map(
                            p =>
                                html`<option
                                    value=${p}
                                    ?selected=${p === setup.paper}
                                >
                                    ${p.toUpperCase()}
                                </option>`,
                        )}
                    </select></label
                >
                <label
                    >${t('pp_scale')}
                    <select @change=${(e: Event) => set({ scale: Number((e.target as HTMLSelectElement).value) })}>
                        ${SCALES.map(
                            s =>
                                html`<option
                                    value=${s}
                                    ?selected=${s === setup.scale}
                                >
                                    1:${s}
                                </option>`,
                        )}
                    </select></label
                >
                <label
                    ><input
                        type="checkbox"
                        .checked=${setup.furniture}
                        @change=${(e: Event) => set({ furniture: (e.target as HTMLInputElement).checked })}
                    />${t('pp_furniture')}</label
                >
                <label
                    ><input
                        type="checkbox"
                        .checked=${setup.table}
                        @change=${(e: Event) => set({ table: (e.target as HTMLInputElement).checked })}
                    />${t('pp_table')}</label
                >
                <button
                    class="fp3d-pp-go"
                    @click=${() => window.print()}
                >
                    🖨 ${t('pp_print')}
                </button>
                <button @click=${() => closePrint()}>${t('pp_close')}</button>
                <p class="fp3d-pp-hint">${t('pp_hint')}</p>
            </div>
            <div
                class="fp3d-pp-sheets"
                style=${`zoom:${zoom.toFixed(3)}`}
            >
                ${content}
            </div>`,
        view,
    );
}

/** Opens the preview of the printed plan over the page. */
export function openPrint(input: PrintInput, setup: Partial<PrintSetup> = {}, done?: () => void): void {
    closePrint();
    const host = document.createElement('div');
    host.className = 'fp3d-pp';
    const style = document.createElement('style');
    style.textContent = STYLE;
    const view = document.createElement('div');
    host.append(style, view);
    const page = document.createElement('style');
    document.head.append(page);
    document.body.append(host);
    const keys = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') {
            closePrint();
        }
    };
    window.addEventListener('keydown', keys);
    window.addEventListener('resize', draw);
    open = {
        input,
        setup: { paper: 'a4', scale: 100, furniture: true, table: true, ...setup },
        host,
        view,
        page,
        keys,
        done,
    };
    draw();
}

export function closePrint(): void {
    if (!open) {
        return;
    }
    const { host, view, page, keys, done } = open;
    open = null;
    window.removeEventListener('keydown', keys);
    window.removeEventListener('resize', draw);
    render(nothing, view);
    host.remove();
    page.remove();
    done?.();
}
