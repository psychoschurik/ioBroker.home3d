// The station of a robot vacuum: the furniture "robot_vacuum" with the variant "station" (patch `robotStation` in
// tasks.ts) instead of the flat charging dock. A tall body that empties the robot and washes its mops: a niche below
// that the robot parks in, a tank of fresh water, the dust bag and a tank of dirty water side by side above it. A light
// bar over the niche tells its state. Also the robot's way into the niche and out of it, through its open front only.
// Local coordinates as in viewer/furniture.ts: x across, z depth with the front at +z, y up. Pure, no DOM and no
// three.js.

import { stationBusy, vacuumPhase } from './device-cards';
import type { ItemDraw, ItemEdges, SymbolDraw } from './house-items';
import { panelColors } from './wall-panel';

type P = [number, number];
type Rect = [number, number, number, number];

/** Width, depth, height of the station and of the charging dock (as `robot_vacuum` in model.ts). */
export const STATION_SIZE: [number, number, number] = [0.45, 0.45, 0.45];
export const DOCK_SIZE: [number, number, number] = [0.36, 0.5, 0.1];

/**
 * Where the robot parks, for the charging dock and the station alike: its middle lies this share of the item's depth in
 * front of the item's middle (toward +z), and it faces away from the item, along +z: in the plan the item's rotation
 * + 90° when 0° is along x and 90° along z. The only place the share is defined; the 3D view takes it from here too.
 */
export const ROBOT_PARKING = 0.14;
/** The viewer's robot: its radius and height. */
const ROBOT_R = 0.17;
const ROBOT_H = 0.1;
/** Air around the parked robot. */
const GAP = 0.015;
/** How far the robot's middle stays in front of the station when it passes. */
const CLEAR = ROBOT_R + 0.03;

export interface StationItem {
    type: string;
    variant?: string | null;
    /** The entity that tells a fault or due maintenance of the station. */
    station_problem?: string | null;
    /** The entity that tells that the station works (dries the mops), when the robot's own state does not. */
    station_active?: string | null;
}

export const isStation = (f: Pick<StationItem, 'type' | 'variant'>): boolean =>
    f.type === 'robot_vacuum' && f.variant === 'station';

/** The other model in its usual size, with its back where it was: at the wall. */
export function withModel(
    f: { x: number; z: number; rotation: number; d: number },
    station: boolean,
): { variant: string | null; x: number; z: number; w: number; d: number; h: number } {
    const [w, d, h] = station ? STATION_SIZE : DOCK_SIZE;
    const a = (f.rotation * Math.PI) / 180;
    const forward = (d - f.d) / 2;
    const mm = (v: number): number => Math.round(v * 1000) / 1000;
    return {
        variant: station ? 'station' : null,
        x: mm(f.x - Math.sin(a) * forward),
        z: mm(f.z + Math.cos(a) * forward),
        w,
        d,
        h,
    };
}

/** The builder of viewer/furniture.ts, with what the station needs beside the house items. */
export interface StationDraw extends ItemDraw {
    loft(b: Rect, t: Rect, y0: number, y1: number, side: number, top?: number): void;
}

/** The furniture colours the station borrows. */
export interface StationBase {
    white: number;
    whiteTop: number;
    metal: number;
    dark: number;
}

/** Its own colours: the two tanks and the light bar. */
export interface StationColors {
    fresh: number;
    freshTop: number;
    dirty: number;
    dirtyTop: number;
    /** The light bar while it is off, and its surround: black in every look, so its white shows on a white body. */
    bar: number;
}

const BAR = panelColors(null).glass;

export const STATION_NEON: StationColors = {
    fresh: 0x1f5f8c,
    freshTop: 0x2a78ad,
    dirty: 0x343a4c,
    dirtyTop: 0x434a60,
    bar: BAR,
};

export const STATION_NATURAL: StationColors = {
    fresh: 0x9ccbe8,
    freshTop: 0xb4d9ef,
    dirty: 0x7d8288,
    dirtyTop: 0x90959b,
    bar: BAR,
};

export interface StationShape {
    /** The niche: half its width, its back and its height. */
    half: number;
    back: number;
    roof: number;
    /** The top of the band between the niche and the tanks. */
    band: number;
    /** The front of the body over the niche and beside it. */
    front: number;
}

/** The niche follows the robot, whose size and parking place are given; the rest follows the item's size. */
export function stationShape(w: number, d: number, h: number): StationShape {
    const roof = Math.min(h * 0.8, Math.max(ROBOT_H + 0.03, h * 0.3));
    return {
        half: Math.max(0.02, Math.min(w / 2 - 0.015, Math.max(ROBOT_R + GAP, w * 0.43))),
        back: Math.max(-d / 2 + 0.01, d * ROBOT_PARKING - ROBOT_R - GAP),
        roof,
        band: roof + (h - roof) * 0.16,
        front: d * 0.12,
    };
}

/**
 * Whether a robot has a way to go: while it cleans or returns, and when it is reported docked before it is drawn at home
 * (carried back, "returning" missed between two polls, or the drawn robot is slower than the real one).
 */
export function driving(mode: string, pos: readonly [number, number], rest: readonly [number, number]): boolean {
    return (
        mode === 'cleaning' ||
        mode === 'returning' ||
        (mode === 'docked' && Math.hypot(rest[0] - pos[0], rest[1] - pos[1]) >= 0.02)
    );
}

export type StationLight = 'white' | 'blink' | 'red' | 'off';

/** Words that mean there is nothing to tell. */
const NOTHING =
    /^(|ok|okay|none|no|off|false|normal|unknown|unavailable|null|no[ _-]?(error|problem|fault)s?|keine?|kein (fehler|problem)|keine (störung|wartung)|in ordnung)$/;

/** Whether an entity of the station tells something: a number but 0 (an error code), on, or a text of its own. */
export function stationTells(state: string | null | undefined): boolean {
    const t = (state ?? '').trim().toLowerCase();
    return !NOTHING.test(t) && Number(t) !== 0;
}

/** The problem in words, for the warnings ("Refill the water"); null for none, an error code or a plain "true". */
export function stationProblemText(state: string | null | undefined): string | null {
    const t = (state ?? '').trim();
    return stationTells(t) && Number.isNaN(Number(t)) && !/^(true|on|yes|problem|error)$/i.test(t) ? t : null;
}

/**
 * The light bar by the states of the robot and of the two entities of the station: red for a fault or maintenance,
 * steady white while the robot is on its way, slowly blinking white while the station works on it, else off (charging, charged,
 * idle, paused, unknown, not linked).
 */
export function stationLight(
    vacuum: string | null | undefined,
    problem: string | null | undefined,
    active: string | null | undefined,
): StationLight {
    const phase = vacuumPhase(vacuum ?? '');
    if (phase === 'error' || stationTells(problem)) {
        return 'red';
    }
    if (phase === 'cleaning' || phase === 'returning') {
        return 'white';
    }
    return stationTells(active) || (phase === 'docked' && stationBusy(vacuum)) ? 'blink' : 'off';
}

/** How long the blinking light bar is lit, and dark. */
export const STATION_BLINK_MS = 1000;

/** The light as the viewer adds it to the picture. */
export const STATION_LIGHT: Record<Exclude<StationLight, 'off'>, [number, number, number]> = {
    white: [1, 1, 1],
    blink: [1, 1, 1],
    red: [1, 0.02, 0.01],
};

/** Where the light bar shines on the front of the band: half its width, from and to which height, its depth, and how far its black surround reaches. */
export function stationBar(
    w: number,
    d: number,
    h: number,
): { x: number; y0: number; y1: number; z: number; rim: number } {
    const { roof, band, front } = stationShape(w, d, h);
    const high = band - roof;
    return { x: w * 0.27, y0: roof + high * 0.34, y1: roof + high * 0.66, z: front + 0.003, rim: high * 0.16 };
}

/** The station without its robot, which the viewer draws and moves. */
export function robotStation(
    b: StationDraw,
    c: StationBase,
    own: StationColors,
    e: ItemEdges,
    w: number,
    d: number,
    h: number,
): void {
    const s = stationShape(w, d, h);
    const rear = -d / 2;
    const x = w / 2;

    // the floor plate, low enough for the robot to stand on, with a bevel to drive up
    const bevel = Math.min(0.04, d * 0.1);
    b.box(-x, x, 0, 0.01, s.front, d / 2 - bevel, c.white, c.dark);
    b.box(-s.half, s.half, 0, 0.01, s.back, s.front, c.white, c.dark);
    b.loft([-x, x, d / 2 - bevel, d / 2], [-x, x, d / 2 - bevel, d / 2 - bevel + 0.002], 0, 0.01, c.metal);
    // the niche: its cheeks reach from the wall to the front and up to the tanks, the back and the band between them
    const { band } = s;
    b.box(-s.half, s.half, 0, band, rear, s.back, c.white, c.whiteTop);
    b.box(-s.half, s.half, 0.01, s.roof, s.back, s.back + 0.003, c.dark);
    for (const side of [-1, 1]) {
        const [x0, x1] = side < 0 ? [-x, -s.half] : [s.half, x];
        b.box(x0, x1, 0, band, rear, s.front, c.white, c.whiteTop);
    }
    // the band over the niche with its light bar, which the viewer lights (stationLight)
    b.box(-s.half, s.half, s.roof, band, s.back, s.front, c.white, c.whiteTop);
    const corners: P[] = [
        [-x, rear],
        [-x, s.front],
        [x, s.front],
        [x, rear],
    ];
    corners.forEach(([ax, az], i) => {
        const [bx, bz] = corners[(i + 1) % 4];
        b.seg(ax, band, az, bx, band, bz, e.furn);
        b.seg(ax, 0, az, ax, band, az, e.furn);
    });
    const bar = stationBar(w, d, h);
    b.box(-bar.x - bar.rim, bar.x + bar.rim, bar.y0 - bar.rim, bar.y1 + bar.rim, s.front, bar.z, own.bar);
    // above it: fresh water, the dust bag behind its door, dirty water
    const lid = h - (h - band) * 0.12;
    const mid = w * 0.15;
    const seam = Math.min(0.004, w * 0.01);
    b.box(-mid, mid, band, h, rear, s.front, c.white, c.whiteTop, e.furn);
    b.box(-mid * 0.45, mid * 0.45, lid - (h - band) * 0.16, lid - (h - band) * 0.1, s.front, s.front + 0.004, c.dark);
    for (const [x0, x1, side, top] of [
        [-x, -mid - seam, own.fresh, own.freshTop],
        [mid + seam, x, own.dirty, own.dirtyTop],
    ]) {
        const inset = 0.006;
        b.box(x0 + inset, x1 - inset, band, lid, rear + inset, s.front - inset, side, top);
        b.box(x0, x1, lid, h, rear, s.front, c.white, c.whiteTop, e.furn);
        // the handle in the lid
        const m = (x0 + x1) / 2;
        const grip = (x1 - x0) * 0.3;
        const zm = (rear + s.front) / 2;
        b.box(m - grip, m + grip, h, h + 0.004, zm - 0.012, zm + 0.012, c.dark);
    }
}

/** What draws the plan symbol (furniture2d.ts). */
interface StationSymbolDraw<T> extends SymbolDraw<T> {
    circle(x: number, z: number, r: number, cls?: string): T;
}

/** The plan symbol: the tanks and the dust bag at the back, the robot in the niche. */
export function stationSymbol<T>(draw: StationSymbolDraw<T>, w: number, d: number): T[] {
    const { front } = stationShape(w, d, STATION_SIZE[2]);
    const mid = w * 0.15;
    return [
        draw.rect(-w / 2, -d / 2, w / 2, front, 'fp3d-sym-fill'),
        draw.line(-mid, -d / 2, -mid, front),
        draw.line(mid, -d / 2, mid, front),
        draw.circle(0, d * ROBOT_PARKING, Math.min(ROBOT_R, w * 0.47)),
    ];
}

/** What the robot has to know of its station: half its width, and its front as seen from the parking place. */
export interface StationGate {
    half: number;
    front: number;
}

export const stationGate = (f: { w: number; d: number }): StationGate => ({
    half: f.w / 2,
    front: f.d * (0.5 - ROBOT_PARKING),
});

/** The place in front of the niche where the robot turns in or away. */
export function gatePoint(rest: P, heading: number, gate: StationGate): P {
    const out = gate.front + CLEAR;
    return [rest[0] + Math.sin(heading) * out, rest[1] + Math.cos(heading) * out];
}

/**
 * Where the robot drives next on its way to `target`: into the niche and out of it only straight through its open
 * front, and around the front corners on its way to a lane beside the station. `heading`: the way the station faces.
 */
export function stationWay(rest: P, heading: number, gate: StationGate, pos: P, target: P, home: boolean): P {
    const [s, c] = [Math.sin(heading), Math.cos(heading)];
    // x across the station, z out of its niche, from the parking place
    const local = (p: P): P => {
        const [dx, dz] = [p[0] - rest[0], p[1] - rest[1]];
        return [dx * c - dz * s, dx * s + dz * c];
    };
    const world = (x: number, z: number): P => [rest[0] + x * c + z * s, rest[1] - x * s + z * c];
    const near = 0.02;
    const out = gate.front + CLEAR;
    const [x, z] = local(pos);
    const inFront = z > out - near;
    if (home) {
        if (Math.abs(x) < near && z > -near) {
            return target;
        }
        return inFront ? world(0, out) : world(x, out);
    }
    if (!inFront) {
        return Math.abs(x) < gate.half && z > -0.1 ? world(x, out) : target;
    }
    const [tx, tz] = local(target);
    const passing = tz < out - near && Math.abs(x) < gate.half + CLEAR && Math.abs(tx - x) > near;
    return passing ? world(tx, out) : target;
}
