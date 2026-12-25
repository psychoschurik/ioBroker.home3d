// The wall-hung toilets of the bathroom pack ("toilet_hung", "toilet_hung_compact"; patch `wallToilet` in tasks.ts): a
// bowl that hangs on the wall free of the floor, straight at the wall and round at the front, narrowing downwards, with
// seat and lid, and the flush plate with its two buttons above it. The pack format knows boxes, round cylinders and
// four-sided lofts only, so the 3D view draws these two itself. The heights of the bowl and the flush plate's size are
// real measures and stay when the piece is resized; the plate ends at the piece's height.
// Local coordinates as in viewer/furniture.ts: x across, z depth with the wall at -z, y up. Pure, no DOM, no three.js.

import type { ItemDraw } from './house-items';

type P = [number, number];

/** The furniture builder with a solid between two polygons of the same number of points; `cap`: with its top face. */
export interface ToiletDraw extends Pick<ItemDraw, 'box' | 'prism'> {
    hull(lo: P[], hi: P[], y0: number, y1: number, side: number, top?: number, cap?: boolean): void;
}

export interface ToiletColors {
    white: number;
    whiteTop: number;
    metal: number;
    dark: number;
}

/** The bowl from below: its height (m), its width as a share of the seat's and its depth as a share of the piece's. */
const BOWL: readonly [y: number, w: number, d: number][] = [
    [0.062, 0.42, 0.42],
    [0.07, 0.5, 0.47],
    [0.13, 0.64, 0.62],
    [0.22, 0.8, 0.79],
    [0.31, 0.93, 0.93],
    [0.37, 0.98, 0.99],
    [0.4, 0.98, 0.99],
];
/** Seat and lid with the gaps below them: where each begins and ends. */
export const SEAT: [number, number] = [0.403, 0.417];
export const LID: [number, number] = [0.421, 0.44];
/** The seat's share of the piece's width. */
const SEAT_W = 0.91;
/** The seat begins in front of the hinges. */
const HINGE = 0.05;
/** The flush plate. */
export const PLATE = { w: 0.246, h: 0.164, d: 0.012 };
const STEPS = 20;

/** Whether a furniture type is one of the wall-hung toilets. */
export const isWallToilet = (type: string): boolean => /^pack:home3d\.bath:toilet_hung(_compact)?$/.test(type);

/** The outline seen from above: straight from the wall, half an ellipse at the front; `from` and `to` from the wall. */
export function bowlOutline(w: number, d: number, from: number, to: number): P[] {
    const a = w / 2;
    const round = Math.min(to - from, a * 1.35);
    const z0 = -d / 2;
    const out: P[] = [[-a, z0 + from]];
    for (let i = 0; i <= STEPS; i++) {
        const t = (Math.PI * i) / STEPS;
        out.push([-a * Math.cos(t), z0 + to - round + round * Math.sin(t)]);
    }
    out.push([a, z0 + from]);
    return out;
}

/** A wall-hung toilet of the size w × d × h on the height `base`. */
export function wallToilet(b: ToiletDraw, c: ToiletColors, w: number, d: number, h: number, base = 0): void {
    const seat = w * SEAT_W;
    const rear = -d / 2;
    const ring = ([, rw, rd]: (typeof BOWL)[number]): P[] => bowlOutline(seat * rw, d, 0, d * rd);
    // its underside, then ring by ring up to the rim, open inside (a top on every ring would shine through the seams)
    b.prism(ring(BOWL[0]), base + BOWL[0][0] - 0.004, base + BOWL[0][0], c.white, c.white);
    for (let i = 0; i + 1 < BOWL.length; i++) {
        b.hull(
            ring(BOWL[i]),
            ring(BOWL[i + 1]),
            base + BOWL[i][0],
            base + BOWL[i + 1][0],
            c.white,
            c.white,
            i + 2 === BOWL.length,
        );
    }
    // the shadow gaps, the seat, and the lid with a bevelled edge
    const from = Math.min(HINGE, d * 0.2);
    b.prism(bowlOutline(seat * 0.96, d, from, d * 0.98), base + 0.4, base + LID[0], c.dark, c.dark);
    b.prism(bowlOutline(seat, d, from, d), base + SEAT[0], base + SEAT[1], c.white, c.whiteTop);
    const lid = bowlOutline(seat, d, from, d);
    const edge = LID[1] - 0.007;
    b.prism(lid, base + LID[0], base + edge, c.white, c.whiteTop);
    b.hull(lid, bowlOutline(seat - 0.02, d, from + 0.01, d - 0.012), base + edge, base + LID[1], c.white, c.whiteTop);
    for (const x of [-0.22, 0.22]) {
        b.box(seat * x - 0.02, seat * x + 0.02, base + 0.4, base + 0.425, rear + from - 0.03, rear + from, c.metal);
    }
    // the flush plate: a frame with a large and a small button; none on a piece too low for it
    if (h - PLATE.h < LID[1] + 0.05) {
        return;
    }
    const y1 = base + h;
    const y0 = y1 - PLATE.h;
    const half = Math.min(PLATE.w, w) / 2;
    const face = rear + PLATE.d;
    b.box(-half, half, y0, y1, rear, face, c.metal);
    const split = half * 0.2;
    for (const [x0, x1] of [
        [-half + 0.02, split - 0.003],
        [split + 0.003, half - 0.02],
    ]) {
        b.box(x0, x1, y0 + 0.022, y1 - 0.022, face, face + 0.004, c.white, c.whiteTop);
    }
}
