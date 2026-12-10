// Furniture with a part that moves by a datapoint (its field `motion`), like the awning and the smart fridge's doors:
// - "desk": a height-adjustable desk, two columns on feet and a rolling pedestal; its top with the monitor rides at
//   the height reported (cm, mm, m or a percentage of 62–127 cm);
// - "tv_board": a TV lift, the screen rises out of the board (open, on or a percentage);
// - "bed": an adjustable bed, its head section with the pillows tilts up to 60° (a percentage or degrees);
// - "wardrobe", "tall_cabinet", "sideboard": the doors swing open while their contact says open (all, or the one
//   chosen in `motion_part`, counted from the left);
// - "dresser", "nightstand": a drawer slides out (the one in `motion_part`, counted from the top).
// The plain fridge ("fridge") opens its doors on the door sensors of the household fields instead: `door_left` the
// fridge above, `door_right` the freezer below (`fridgeMoves`, `fridgeBody`, `fridgeDoors`); the viewer keeps their
// state as it does for the smart fridge's two doors.
// Without a datapoint the item stays the fixed one of viewer/furniture.ts. With one, the furniture builder draws what
// stands still here (`motionBase`) and the viewer draws the moving part (`motionPart`) in the mesh of the fridge doors
// and awnings, moved smoothly to where the datapoint says (`motionState`, the awnings' rules). Patch
// `furnitureMotion` in tasks.ts; the editor's fields are motion-form.ts.
// Local coordinates as in viewer/furniture.ts: x across, z depth with the front at +z, y up.

import type { Color } from 'three';

export type MotionKind = 'desk' | 'lift' | 'bed' | 'doors' | 'drawers';

const KINDS: Record<string, MotionKind> = {
    desk: 'desk',
    tv_board: 'lift',
    bed: 'bed',
    wardrobe: 'doors',
    tall_cabinet: 'doors',
    sideboard: 'doors',
    dresser: 'drawers',
    nightstand: 'drawers',
};

/** What moves on an item of this type (null: nothing). */
export function motionKind(type: string): MotionKind | null {
    return KINDS[type] ?? null;
}

/** The fields of an item these parts read. */
export interface MotionItem {
    id?: string;
    type: string;
    w: number;
    d: number;
    h: number;
    motion?: string | null;
    motion_invert?: boolean | null;
    motion_part?: number | null;
}

/** Whether a part of the item moves by a datapoint. */
export function moves(f: Pick<MotionItem, 'type' | 'motion'>): boolean {
    return !!motionKind(f.type) && !!f.motion && f.motion !== 'none';
}

/** An electric desk's top, lowest and highest (m). */
export const DESK_LOW = 0.62;
export const DESK_HIGH = 1.27;
/** How far a bed's head section tilts up (degrees). */
export const BED_TILT = 60;
/** How far a door swings open (degrees). */
export const DOOR_SWING = 100;
/** Thickness of a door or a drawer's front (m). */
const FRONT = 0.02;
/** The desk's outer columns: how high they reach (the inner ones run up out of them). */
const COLUMN = 0.52;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The height of a desk's top at a share of its travel. */
export const deskTop = (t: number): number => DESK_LOW + (DESK_HIGH - DESK_LOW) * clamp01(t);
/** The share of its travel a desk's top stands at for a height (m). */
export const deskShare = (m: number): number => clamp01((m - DESK_LOW) / (DESK_HIGH - DESK_LOW));

/** Seconds a part takes from end to end, to move along while a cover only says opening or closing. */
const RUN: Record<MotionKind, number> = { desk: 20, lift: 15, bed: 25, doors: 2, drawers: 2 };

/** Where a part is to go, by the awnings' rules of the viewer: a share (0 … 1) or a run at its time. */
export interface MotionState {
    out: number | null;
    moving: -1 | 0 | 1;
    time: number;
}

/** A state of the 3D view's entities, as far as read here. */
export interface StateLike {
    state: string;
    attributes: Record<string, unknown>;
}

const ON = new Set(['on', 'open', 'true']);
const OFF = new Set(['off', 'closed', 'false']);

/** Where the part stands while its datapoint says nothing: a desk at its own height, the others closed or down. */
export function restShare(f: MotionItem): number {
    return motionKind(f.type) === 'desk' ? deskShare(f.h) : 0;
}

/**
 * The share (0 … 1) a datapoint's value stands for: open or on is all the way, a position or a percentage that much;
 * a desk's height in cm, mm or m (without a unit: cm above 2, mm above 300), a bed's or a door's angle in degrees.
 * Null: the value says nothing.
 */
export function motionShare(kind: MotionKind, st: StateLike): number | null {
    const pos = st.attributes.current_position;
    if (typeof pos === 'number' && Number.isFinite(pos)) {
        return clamp01(pos / 100);
    }
    const s = String(st.state).trim().toLowerCase();
    if (ON.has(s)) {
        return 1;
    }
    if (OFF.has(s)) {
        return 0;
    }
    const v = s === '' ? NaN : Number(s);
    if (!Number.isFinite(v)) {
        return null;
    }
    const uom = st.attributes.unit_of_measurement;
    const unit = (typeof uom === 'string' ? uom : '').trim().toLowerCase();
    if (unit === '%') {
        return clamp01(v / 100);
    }
    if (unit === '°' || unit === 'deg') {
        return clamp01(v / (kind === 'bed' ? BED_TILT : kind === 'doors' ? DOOR_SWING : 100));
    }
    if (kind === 'desk') {
        const lengths: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 };
        const m = unit in lengths ? v * lengths[unit] : v > 300 ? v / 1000 : v > 2 ? v / 100 : v > 1 ? v : null;
        if (m !== null) {
            return deskShare(m);
        }
    }
    return clamp01(v > 1 ? v / 100 : v);
}

/** Where the item's moving part is to go for the state of its datapoint (`motion`). */
export function motionState(f: MotionItem, st: StateLike | undefined): MotionState {
    const kind = motionKind(f.type) ?? 'doors';
    const time = RUN[kind];
    const s = st ? String(st.state).toLowerCase() : 'unavailable';
    if (!st || s === 'unavailable' || s === 'unknown') {
        return { out: restShare(f), moving: 0, time };
    }
    const flip = (v: number): number => (f.motion_invert ? 1 - v : v);
    // a cover that runs without telling its position moves along at the part's run time
    if ((s === 'opening' || s === 'closing') && typeof st.attributes.current_position !== 'number') {
        return { out: null, moving: (s === 'opening') !== !!f.motion_invert ? 1 : -1, time };
    }
    const share = motionShare(kind, st);
    return { out: share === null ? restShare(f) : flip(share), moving: 0, time };
}

/** How many doors or drawers the item has (as viewer/furniture.ts draws it; 0: none). */
export function partCount(type: string, w: number, h: number): number {
    switch (type) {
        case 'wardrobe':
            return Math.max(2, Math.round(w / 0.5));
        case 'sideboard':
            return Math.max(2, Math.round(w / 0.45));
        case 'dresser':
            return Math.max(3, Math.round((h - 0.06) / 0.22));
        case 'tall_cabinet':
        case 'nightstand':
            return 1;
        default:
            return 0;
    }
}

/** The doors or drawers that move (0 = the left door, the top drawer): doors all unless one is chosen, drawers one. */
export function movingParts(f: MotionItem): number[] {
    const kind = motionKind(f.type);
    const n = partCount(f.type, Math.max(0.05, f.w), Math.max(0.005, f.h));
    const k = f.motion_part != null && f.motion_part >= 1 && f.motion_part <= n ? Math.round(f.motion_part) : null;
    if (kind === 'doors') {
        return k ? [k - 1] : Array.from({ length: n }, (_, i) => i);
    }
    if (kind === 'drawers') {
        return n ? [(k ?? 1) - 1] : [];
    }
    return [];
}

/** How far a screen on the item stands off its fixed place (m): a desk's monitor rides with the top, a lift's TV sinks. */
export function screenShift(f: MotionItem, t: number): number {
    const w = Math.max(0.05, f.w);
    const h = Math.max(0.005, f.h);
    switch (motionKind(f.type)) {
        case 'desk':
            return deskTop(t) - h;
        case 'lift':
            return (clamp01(t) - 1) * liftDrop(w, h);
        default:
            return 0;
    }
}

/** Whether a screen moves with one of these items (its glow and picture follow it). */
export function screenMoves(items: readonly MotionItem[], ids: ReadonlySet<string>): boolean {
    return items.some(f => !!f.id && ids.has(f.id) && moves(f) && (f.type === 'desk' || f.type === 'tv_board'));
}

/** Where each moving part stands now, by item id (the viewer sets it while it draws them; the screens read it). */
export const motionNow = new Map<string, number>();

type Q = [number, number, number, number];

/** The furniture builder of viewer/furniture.ts, as far as these parts use it. */
export interface MotionDraw {
    box(
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        side: number,
        top?: number,
        edges?: Color | null,
    ): void;
    pad(
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        side: number,
        top?: number,
        r?: number,
        edges?: Color | null,
    ): void;
    loft(b: Q, t: Q, y0: number, y1: number, side: number, top?: number, edges?: Color | null): void;
    lyingCyl(
        axis: 'x' | 'z',
        cx: number,
        cz: number,
        y0: number,
        y1: number,
        len: number,
        dia: number,
        side: number,
        cap?: number,
        n?: number,
        edges?: Color | null,
    ): void;
    seg(xa: number, ya: number, za: number, xb: number, yb: number, zb: number, color?: Color): void;
    /** The same drawing turned by `deg` around the upright through (cx, cz). */
    rotated(cx: number, cz: number, deg: number): MotionDraw;
}

/** The builder of the moving parts: it can tilt what it draws as well. */
export interface MovingDraw extends MotionDraw {
    /** What `draw` adds, tilted up by `deg` around the line along x at height `y` and depth `z` (its -z side rises). */
    tilted(y: number, z: number, deg: number, draw: () => void): void;
}

/** The furniture colours these parts borrow. */
export interface MotionColors {
    body: number;
    bodyTop: number;
    fabricTop: number;
    cushion: number;
    wood: number;
    woodTop: number;
    white: number;
    whiteTop: number;
    metal: number;
    dark: number;
}

/** The outline colours of the furniture: main edges, faint ones, glowing ones. */
export interface MotionEdges {
    furn: Color;
    faint: Color;
    glow: Color;
}

/** Door or drawer fronts drawn as lines on one face, as viewer/furniture.ts does (`fronts`). */
function fronts(
    b: MotionDraw,
    e: MotionEdges,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z: number,
    count: number,
    handleY: number,
    horizontal: boolean,
): void {
    const w = (x1 - x0) / count;
    for (let i = 1; i < count; i++) {
        b.seg(x0 + w * i, y0, z, x0 + w * i, y1, z, e.faint);
    }
    for (let i = 0; i < count; i++) {
        const cx = x0 + w * (i + 0.5);
        if (horizontal) {
            const hw = Math.min(0.1, w / 4);
            b.seg(cx - hw, handleY, z + 0.012, cx + hw, handleY, z + 0.012, e.glow);
        } else {
            const hx = count > 1 ? cx + (i % 2 ? -w / 2 + 0.06 : w / 2 - 0.06) : cx + w / 2 - 0.06;
            b.seg(hx, handleY - 0.08, z + 0.012, hx, handleY + 0.08, z + 0.012, e.glow);
        }
    }
}

// ---- the desk

/** The desk's columns: across, a little in from each end. */
function deskColumns(w: number): [number, number] {
    const x = Math.max(0.1, w / 2 - 0.15);
    return [-x, x];
}

/** The columns stand a little behind the middle. */
const deskColumnZ = (d: number): number => -d * 0.08;

function deskBase(b: MotionDraw, c: MotionColors, e: MotionEdges, w: number, d: number): void {
    const zc = deskColumnZ(d);
    const cols = deskColumns(w);
    for (const x of cols) {
        // a foot along the depth and the outer column on it
        b.box(x - 0.035, x + 0.035, 0, 0.035, -d / 2 + 0.05, d / 2 - 0.05, c.metal, c.metal, e.faint);
        b.box(x - 0.04, x + 0.04, 0.035, COLUMN, zc - 0.035, zc + 0.035, c.metal, c.metal, e.faint);
    }
    // a rolling pedestal under the right end, low enough for the top's lowest height
    const p1 = cols[1] - 0.07;
    const p0 = p1 - Math.min(0.42, w * 0.3);
    if (p1 - p0 < 0.25) {
        return;
    }
    const z1 = d / 2 - 0.06;
    const z0 = Math.max(-d / 2 + 0.05, z1 - 0.55);
    b.box(p0, p1, 0.05, 0.56, z0, z1, c.body, c.bodyTop, e.furn);
    for (const x of [p0 + 0.04, p1 - 0.04]) {
        for (const z of [z0 + 0.04, z1 - 0.04]) {
            b.box(x - 0.015, x + 0.015, 0, 0.05, z - 0.015, z + 0.015, c.dark);
        }
    }
    for (const y of [0.22, 0.39]) {
        b.seg(p0, y, z1, p1, y, z1, e.faint);
    }
    const cx = (p0 + p1) / 2;
    for (const y of [0.14, 0.3, 0.48]) {
        b.seg(cx - 0.06, y, z1 + 0.012, cx + 0.06, y, z1 + 0.012, e.glow);
    }
}

function deskPart(b: MotionDraw, c: MotionColors, w: number, d: number, t: number): void {
    const top = deskTop(t);
    const zc = deskColumnZ(d);
    const cols = deskColumns(w);
    for (const x of cols) {
        // the inner column running up out of the outer one, a rail under the top along the depth
        b.box(x - 0.03, x + 0.03, COLUMN - 0.1, top - 0.065, zc - 0.027, zc + 0.027, c.metal);
        b.box(x - 0.03, x + 0.03, top - 0.065, top - 0.035, -d / 2 + 0.06, d / 2 - 0.06, c.metal);
    }
    b.box(cols[0], cols[1], top - 0.065, top - 0.035, zc - 0.02, zc + 0.02, c.metal);
    b.box(-w / 2, w / 2, top - 0.035, top, -d / 2, d / 2, c.wood, c.woodTop);
    // the monitor as on the fixed desk, and the hand switch under the front edge
    b.box(-0.3, 0.3, top + 0.08, top + 0.42, -d / 2 + 0.08, -d / 2 + 0.11, c.dark, c.dark);
    b.box(-0.03, 0.03, top, top + 0.1, -d / 2 + 0.09, -d / 2 + 0.13, c.metal);
    b.box(w / 2 - 0.25, w / 2 - 0.13, top - 0.05, top - 0.035, d / 2 - 0.08, d / 2 - 0.01, c.dark);
}

// ---- the TV lift

const tvWidth = (w: number): number => Math.min(w * 0.8, 1.45);

/** How far the lift's screen sinks from its place above the board: into it, as far as the board is high. */
export function liftDrop(w: number, h: number): number {
    const th = tvWidth(w) * 0.56;
    return Math.max(0, Math.min(th + 0.12, h + 0.06));
}

function liftBase(b: MotionDraw, c: MotionColors, e: MotionEdges, w: number, d: number, h: number): void {
    // the board as viewer/furniture.ts draws it, without the stand
    b.box(-w / 2, w / 2, 0.02, h, -d / 2, d / 2 - 0.02, c.body, c.bodyTop, e.furn);
    b.box(-w / 2 + 0.02, w / 2 - 0.02, 0, 0.08, -d / 2 + 0.02, d / 2 - 0.06, c.dark);
    fronts(b, e, -w / 2, w / 2, 0.08, h, d / 2 - 0.02, Math.max(2, Math.round(w / 0.6)), h * 0.55, true);
    // the slot in the lid the screen rises through
    const tw = tvWidth(w);
    b.box(-tw / 2 - 0.01, tw / 2 + 0.01, h, h + 0.003, -d / 2 + 0.1, -d / 2 + 0.18, c.dark);
}

function liftPart(b: MotionDraw, c: MotionColors, w: number, d: number, h: number, t: number): void {
    const tw = tvWidth(w);
    const th = tw * 0.56;
    // up, the screen stands where the board's TV stands on its foot
    const y0 = h + 0.1 - (1 - clamp01(t)) * liftDrop(w, h);
    b.box(-tw / 2, tw / 2, y0, y0 + th, -d / 2 + 0.12, -d / 2 + 0.16, c.dark, c.dark);
    b.box(-0.05, 0.05, Math.max(0.04, y0 - 0.4), y0 + 0.1, -d / 2 + 0.16, -d / 2 + 0.19, c.metal);
}

// ---- the bed

function bedLayout(d: number, h: number): { frame: number; fold: number; top: number } {
    const frame = Math.min(0.32, h * 0.36);
    // the head section ends where the duvet's folded edge lies
    return { frame, fold: -d / 2 + (d - 0.1) * 0.36, top: frame + 0.2 };
}

function bedBase(b: MotionDraw, c: MotionColors, e: MotionEdges, w: number, d: number, h: number): void {
    const { frame, fold, top } = bedLayout(d, h);
    const x0 = -w / 2;
    const x1 = w / 2;
    const z0 = -d / 2;
    const z1 = d / 2;
    // tapered legs, the frame, the foot section of the mattress, the headboard: as the fixed bed
    const lx = w / 2 - 0.09;
    const lz = d / 2 - 0.09;
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const cx = sx * lx;
            const cz = sz * lz;
            b.loft(
                [cx - 0.018, cx + 0.018, cz - 0.018, cz + 0.018],
                [cx - 0.03, cx + 0.03, cz - 0.03, cz + 0.03],
                0,
                0.08,
                c.wood,
            );
        }
    }
    b.box(x0, x1, 0.08, frame, z0 + 0.06, z1, c.wood, c.woodTop, e.furn);
    b.pad(x0 + 0.03, x1 - 0.03, frame, top, fold, z1 - 0.03, c.white, c.whiteTop, 0.03);
    b.box(x0, x1, 0.08, h - 0.05, z0, z0 + 0.07, c.wood, c.woodTop, e.furn);
    b.box(x0, x1, h - 0.05, h, z0, z0 + 0.09, c.wood, c.woodTop, e.faint);
    // the duvet over the foot section with its folded-back edge
    b.pad(x0 + 0.01, x1 - 0.01, top - 0.1, top + 0.05, fold, z1 - 0.01, c.cushion, c.fabricTop, 0.025, e.faint);
    b.lyingCyl('x', 0, fold + 0.05, top - 0.02, top + 0.09, w - 0.02, 0.1, c.cushion, c.fabricTop, 8);
}

function bedPart(b: MovingDraw, c: MotionColors, w: number, d: number, h: number, t: number): void {
    const { frame, fold, top } = bedLayout(d, h);
    const x0 = -w / 2;
    const x1 = w / 2;
    const z0 = -d / 2;
    b.tilted(frame, fold, clamp01(t) * BED_TILT, () => {
        b.pad(x0 + 0.03, x1 - 0.03, frame, top, z0 + 0.08, fold, c.white, c.whiteTop, 0.03);
        const pillows = w > 1.2 ? 2 : 1;
        const pw = (w - 0.2) / pillows;
        const pz = z0 + 0.12;
        const pd = Math.min(0.42, d * 0.2);
        const k = 0.1;
        for (let i = 0; i < pillows; i++) {
            const px = x0 + 0.1 + pw * i;
            const flat: Q = [px + 0.03 + k, px + pw - 0.03 - k, pz + k * 0.5, pz + pd - k * 0.5];
            const full: Q = [px + 0.03, px + pw - 0.03, pz, pz + pd];
            b.loft(flat, full, top, top + 0.06, c.whiteTop);
            b.loft(full, flat, top + 0.06, top + 0.12, c.whiteTop, c.whiteTop);
        }
    });
}

// ---- doors and drawers

/** A cabinet's look: where its fronts start, its colours, where its handles sit. */
function cabinetLook(
    type: string,
    c: MotionColors,
    h: number,
): { y0: number; side: number; top: number; handleY: number; horizontal: boolean } {
    if (type === 'sideboard') {
        return { y0: 0.12, side: c.wood, top: c.woodTop, handleY: h - 0.1, horizontal: true };
    }
    return { y0: 0.08, side: c.body, top: c.bodyTop, handleY: h * 0.5, horizontal: false };
}

function doorsBase(
    b: MotionDraw,
    c: MotionColors,
    e: MotionEdges,
    f: MotionItem,
    w: number,
    d: number,
    h: number,
): void {
    const look = cabinetLook(f.type, c, h);
    const zf = d / 2 - 0.02;
    if (f.type === 'sideboard') {
        const lx = w / 2 - 0.07;
        const lz = d / 2 - 0.07;
        for (const x of [-lx, lx]) {
            for (const z of [-lz, lz]) {
                b.box(x - 0.015, x + 0.015, 0, 0.12, z - 0.015, z + 0.015, c.metal);
            }
        }
    } else {
        b.box(-w / 2 + 0.02, w / 2 - 0.02, 0, 0.08, -d / 2 + 0.02, d / 2 - 0.06, c.dark);
    }
    // the carcass behind the doors, dark inside where a door opens; the doors that stay shut stand here
    b.box(-w / 2, w / 2, f.type === 'sideboard' ? 0.12 : 0.02, h, -d / 2, zf - FRONT, look.side, look.top, e.furn);
    const n = partCount(f.type, w, h);
    const dw = w / n;
    const open = new Set(movingParts(f));
    for (let i = 0; i < n; i++) {
        const xa = -w / 2 + dw * i;
        if (open.has(i)) {
            b.box(xa + 0.02, xa + dw - 0.02, look.y0 + 0.02, h - 0.02, zf - FRONT, zf - FRONT + 0.003, c.dark);
            continue;
        }
        b.box(xa + 0.002, xa + dw - 0.002, look.y0, h, zf - FRONT, zf, look.side, look.top);
        const left = n === 1 || i % 2 === 0;
        if (look.horizontal) {
            const cx = xa + dw / 2;
            const hw = Math.min(0.1, dw / 4);
            b.seg(cx - hw, look.handleY, zf + 0.012, cx + hw, look.handleY, zf + 0.012, e.glow);
        } else {
            const hx = left ? xa + dw - 0.06 : xa + 0.06;
            b.seg(hx, look.handleY - 0.08, zf + 0.012, hx, look.handleY + 0.08, zf + 0.012, e.glow);
        }
    }
}

function doorsPart(b: MotionDraw, c: MotionColors, f: MotionItem, w: number, d: number, h: number, t: number): void {
    const look = cabinetLook(f.type, c, h);
    const zf = d / 2 - 0.02;
    const n = partCount(f.type, w, h);
    const dw = w / n;
    const angle = clamp01(t) * DOOR_SWING;
    for (const i of movingParts(f)) {
        const xa = -w / 2 + dw * i + 0.002;
        const xb = xa + dw - 0.004;
        // doors in pairs open from the middle: the left one of a pair hangs on its left side
        const left = n === 1 || i % 2 === 0;
        const r = left ? b.rotated(xa, zf, angle) : b.rotated(xb, zf, -angle);
        r.box(xa, xb, look.y0, h, zf - FRONT, zf, look.side, look.top);
        if (look.horizontal) {
            const cx = (xa + xb) / 2;
            const hw = Math.min(0.1, dw / 4);
            r.box(cx - hw, cx + hw, look.handleY - 0.008, look.handleY + 0.008, zf, zf + 0.015, c.metal);
        } else {
            const hx = left ? xb - 0.06 : xa + 0.06;
            r.box(hx - 0.008, hx + 0.008, look.handleY - 0.08, look.handleY + 0.08, zf, zf + 0.015, c.metal);
        }
    }
}

/** A drawer's slot, counted from the top: its height range, colours and handle. */
interface Slot {
    y0: number;
    y1: number;
    hy: number;
}

function drawerSlots(type: string, w: number, h: number): Slot[] {
    if (type === 'nightstand') {
        return [{ y0: h * 0.5, y1: h, hy: h * 0.72 }];
    }
    const n = partCount(type, w, h);
    const step = (h - 0.06) / n;
    return Array.from({ length: n }, (_, i) => {
        const y0 = 0.06 + step * (n - 1 - i);
        return { y0, y1: y0 + step, hy: y0 + step / 2 };
    });
}

function drawerColors(type: string, c: MotionColors): [number, number] {
    return type === 'nightstand' ? [c.body, c.bodyTop] : [c.wood, c.woodTop];
}

function drawersBase(
    b: MotionDraw,
    c: MotionColors,
    e: MotionEdges,
    f: MotionItem,
    w: number,
    d: number,
    h: number,
): void {
    const [side, top] = drawerColors(f.type, c);
    const zf = d / 2 - 0.02;
    const night = f.type === 'nightstand';
    const plinth = night ? 0.08 : 0.06;
    b.box(-w / 2, w / 2, night ? 0.02 : plinth, h, -d / 2, zf - FRONT, side, top, e.furn);
    b.box(-w / 2 + 0.02, w / 2 - 0.02, 0, plinth, -d / 2 + 0.02, d / 2 - 0.06, c.dark);
    // a nightstand's door below its drawer stays shut
    if (night) {
        b.box(-w / 2 + 0.002, w / 2 - 0.002, plinth, h * 0.5 - 0.002, zf - FRONT, zf, side, top);
    }
    const open = new Set(movingParts(f));
    drawerSlots(f.type, w, h).forEach((s, i) => {
        if (open.has(i)) {
            b.box(-w / 2 + 0.02, w / 2 - 0.02, s.y0 + 0.01, s.y1 - 0.01, zf - FRONT, zf - FRONT + 0.003, c.dark);
            return;
        }
        b.box(-w / 2 + 0.002, w / 2 - 0.002, s.y0 + 0.002, s.y1 - 0.002, zf - FRONT, zf, side, top);
        b.seg(-0.08, s.hy, zf + 0.012, 0.08, s.hy, zf + 0.012, e.glow);
    });
}

function drawersPart(b: MotionDraw, c: MotionColors, f: MotionItem, w: number, d: number, h: number, t: number): void {
    const [side, top] = drawerColors(f.type, c);
    const slots = drawerSlots(f.type, w, h);
    const zf = d / 2 - 0.02 + clamp01(t) * Math.max(0.1, (d - 0.08) * 0.75);
    const xa = -w / 2 + 0.002;
    const xb = w / 2 - 0.002;
    for (const i of movingParts(f)) {
        const s = slots[i];
        if (!s) {
            continue;
        }
        b.box(xa, xb, s.y0 + 0.002, s.y1 - 0.002, zf - FRONT, zf, side, top);
        b.box(-0.08, 0.08, s.hy - 0.008, s.hy + 0.008, zf, zf + 0.015, c.metal);
        // the drawer behind its front: sides, back and bottom, open at the top
        const zb = zf - FRONT - Math.max(0.1, d - 0.1);
        const ya = s.y0 + 0.02;
        const yb = Math.max(ya + 0.03, s.y1 - 0.04);
        b.box(xa + 0.02, xa + 0.035, ya, yb, zb, zf - FRONT, side, top);
        b.box(xb - 0.035, xb - 0.02, ya, yb, zb, zf - FRONT, side, top);
        b.box(xa + 0.035, xb - 0.035, ya, yb, zb, zb + 0.015, side, top);
        b.box(xa + 0.035, xb - 0.035, ya, ya + 0.012, zb + 0.015, zf - FRONT, c.dark);
    }
}

/** What stands still of an item whose part moves by its datapoint (instead of the fixed item). */
export function motionBase(
    b: MotionDraw,
    c: MotionColors,
    e: MotionEdges,
    f: MotionItem,
    w: number,
    d: number,
    h: number,
): void {
    switch (motionKind(f.type)) {
        case 'desk':
            return deskBase(b, c, e, w, d);
        case 'lift':
            return liftBase(b, c, e, w, d, h);
        case 'bed':
            return bedBase(b, c, e, w, d, h);
        case 'doors':
            return doorsBase(b, c, e, f, w, d, h);
        case 'drawers':
            return drawersBase(b, c, e, f, w, d, h);
        default:
    }
}

/** The moving part, `t` (0 … 1) as far as it has moved: down/shut at 0, up/open at 1. */
export function motionPart(
    b: MovingDraw,
    c: MotionColors,
    f: MotionItem,
    w: number,
    d: number,
    h: number,
    t: number,
): void {
    switch (motionKind(f.type)) {
        case 'desk':
            return deskPart(b, c, w, d, t);
        case 'lift':
            return liftPart(b, c, w, d, h, t);
        case 'bed':
            return bedPart(b, c, w, d, h, t);
        case 'doors':
            return doorsPart(b, c, f, w, d, h, t);
        case 'drawers':
            return drawersPart(b, c, f, w, d, h, t);
        default:
    }
}

// ---- the plain fridge: its two doors on their door sensors

/** The fields of a fridge its doors read. */
export interface FridgeItem {
    type: string;
    door_left?: string | null;
    door_right?: string | null;
}

const isContact = (id: string | null | undefined): boolean => typeof id === 'string' && id !== '' && id !== 'none';

/** Whether a plain fridge opens its doors in 3D: it has a door sensor (the fridge's or the freezer's). */
export function fridgeMoves(f: FridgeItem): boolean {
    return f.type === 'fridge' && (isContact(f.door_left) || isContact(f.door_right));
}

/** Where the fridge's doors meet: the freezer below, the fridge above (as viewer/furniture.ts draws the fridge). */
export const fridgeSplit = (h: number): number => h * 0.62;

/** Thickness of a fridge door (m). */
const FRIDGE_DOOR = 0.05;
/** Thickness of the fridge's walls (m). */
const FRIDGE_WALL = 0.03;
/** How far a fridge door opens (degrees): not past its side, a fridge often stands against a wall or a cupboard. */
export const FRIDGE_SWING = 88;

/**
 * Where a door's handle runs: near the doors' meeting (above it on the fridge's door, `fromBottom`, below it on the
 * freezer's), kept on the door (a low fridge under a worktop has short doors).
 */
function handleSpan(y0: number, y1: number, fromBottom: boolean): [number, number] {
    const lo = Math.max(y0 + 0.05, fromBottom ? y0 + 0.08 : y1 - 0.4);
    const hi = Math.min(y1 - 0.05, fromBottom ? y0 + 0.4 : y1 - 0.08);
    return hi > lo ? [lo, hi] : [(y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02];
}

/** The fridge without its doors: the shell, the shelves inside the fridge, the drawers inside the freezer. */
export function fridgeBody(b: MotionDraw, c: MotionColors, e: MotionEdges, w: number, d: number, h: number): void {
    const zf = d / 2 - FRIDGE_DOOR;
    const t = FRIDGE_WALL;
    const zb = -d / 2 + t;
    const split = fridgeSplit(h);
    b.box(-w / 2, w / 2, 0, h, -d / 2, zb, c.white, c.whiteTop, e.furn);
    b.box(-w / 2, -w / 2 + t, 0, h, zb, zf, c.white, c.whiteTop, e.furn);
    b.box(w / 2 - t, w / 2, 0, h, zb, zf, c.white, c.whiteTop, e.furn);
    b.box(-w / 2 + t, w / 2 - t, h - t, h, zb, zf, c.white, c.whiteTop, e.furn);
    b.box(-w / 2 + t, w / 2 - t, 0, 0.05, zb, zf, c.white, c.whiteTop);
    b.box(-w / 2 + t, w / 2 - t, split - 0.025, split + 0.025, zb, zf, c.white, c.whiteTop);
    // inside the fridge: glass shelves, the lowest over a crisper drawer
    const x0 = -w / 2 + t;
    const x1 = w / 2 - t;
    const room = h - t - (split + 0.025);
    const shelves = Math.max(1, Math.min(4, Math.floor(room / 0.28)));
    for (let i = 1; i <= shelves; i++) {
        const y = split + 0.025 + (room * i) / (shelves + 1);
        b.box(x0, x1, y - 0.006, y, zb, zf - 0.02, c.whiteTop, c.whiteTop);
    }
    b.box(
        x0 + 0.02,
        x1 - 0.02,
        split + 0.03,
        split + 0.03 + Math.min(0.16, room * 0.3),
        zb + 0.02,
        zf - 0.04,
        c.white,
        c.whiteTop,
    );
    // inside the freezer: drawers one above the other
    const low = split - 0.025 - 0.05;
    const drawers = Math.max(1, Math.min(3, Math.floor(low / 0.2)));
    const step = low / drawers;
    for (let i = 0; i < drawers; i++) {
        const y0 = 0.05 + step * i + 0.01;
        b.box(x0 + 0.01, x1 - 0.01, y0, y0 + step - 0.02, zb + 0.02, zf - 0.01, c.white, c.whiteTop);
    }
}

/**
 * The fridge's two doors, hung on the left: the fridge's above opened by `top`, the freezer's below by `bottom`
 * (0 shut … 1 open).
 */
export function fridgeDoors(
    b: MotionDraw,
    c: MotionColors,
    w: number,
    d: number,
    h: number,
    top: number,
    bottom: number,
): void {
    const zf = d / 2 - FRIDGE_DOOR;
    const split = fridgeSplit(h);
    const hx = w / 2 - 0.06;
    const door = (y0: number, y1: number, t: number, fromBottom: boolean): void => {
        const r = b.rotated(-w / 2, d / 2, clamp01(t) * FRIDGE_SWING);
        r.box(-w / 2, w / 2, y0, y1, zf, d / 2, c.white, c.whiteTop);
        // the bins on the inside of the fridge's door (the freezer's is plain)
        for (let y = y0 + 0.08; fromBottom && y + 0.06 < y1 - 0.04; y += 0.22) {
            r.box(-w / 2 + 0.05, w / 2 - 0.05, y, y + 0.06, zf - 0.05, zf, c.whiteTop, c.whiteTop);
        }
        const [ha, hb] = handleSpan(y0, y1, fromBottom);
        r.box(hx - 0.01, hx + 0.01, ha, hb, d / 2, d / 2 + 0.025, c.metal);
    };
    door(split + 0.003, h, top, true);
    door(0.003, split - 0.003, bottom, false);
}
