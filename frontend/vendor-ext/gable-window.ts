// Gable windows (window style "gable"): a triangular or trapezoid window in a wall under the roof, from its sill up to
// the slope. A frame all round, and in it a fixed pane or a sash with a frame of its own, hung at its tall side (turn
// and tilt) or at the bottom (tilt). Its outline is taken from the roof over the opening; the viewer (build.ts and
// openings.ts, patched in tasks.ts) cuts the wall and draws the parts as plates (porthole.ts). Pure (no three.js).
import type { Pt } from './porthole';

/** Spacing of the points where the roof over a gable window is taken (m). */
export const GABLE_STEP = 0.05;

export interface GableWindow {
    sill: number;
    /** Its highest point. */
    top: number;
    /** Its outline in the wall plane [x from the opening's start, y], counter-clockwise from its lower left corner. */
    outline: Pt[];
    /** It ends at its own height, below the roof: the wall goes on above it. */
    capped: boolean;
    /** Its taller side is at the opening's start (true), at its end (false), or both are equally tall (null). */
    tallStart: boolean | null;
}

/** The part of a polygon where `a·x + b·y <= c`. */
function clip(poly: Pt[], a: number, b: number, c: number): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        const dp = a * p[0] + b * p[1] - c;
        const dq = a * q[0] + b * q[1] - c;
        if (dp <= 0) {
            out.push(p);
        }
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
            const k = dp / (dp - dq);
            out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
        }
    }
    return out;
}

/** Without repeated points and without points on a straight edge. */
function clean(poly: Pt[]): Pt[] {
    const pts = poly.filter((p, i) => {
        const q = poly[(i + poly.length - 1) % poly.length];
        return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
    });
    return pts.filter((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length];
        const b = pts[(i + 1) % pts.length];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l > 5e-4;
    });
}

/**
 * The window over an opening `width` wide: `roof` is the height of the wall's top over it at evenly spaced points from
 * its start to its end. It stands on its sill and reaches up to the slope, but no higher than its own height. Null where
 * the roof leaves no room for it.
 */
export function gableWindow(roof: readonly number[], width: number, sill: number, height: number): GableWindow | null {
    const n = roof.length - 1;
    const ridge = Math.max(...roof);
    if (n < 1 || !Number.isFinite(ridge) || Math.min(ridge, sill + height) - sill < 0.15) {
        return null;
    }
    // a valley down to the sill would leave two windows
    const open = roof.map(y => y > sill + 0.01);
    if (open.slice(open.indexOf(true), open.lastIndexOf(true)).includes(false)) {
        return null;
    }
    const top = Math.min(sill + height, ridge);
    const low = Math.min(sill, ...roof) - 1;
    const under: Pt[] = [[0, low], [width, low], ...roof.map((_, i): Pt => [(width * (n - i)) / n, roof[n - i]])];
    const outline = clean(clip(clip(under, 0, 1, top), 0, -1, -sill));
    if (outline.length < 3) {
        return null;
    }
    const [a, b] = [Math.min(roof[0], top), Math.min(roof[n], top)];
    return {
        sill,
        top,
        outline,
        capped: ridge > top + 1e-6,
        tallStart: Math.abs(a - b) < 0.01 ? null : a > b,
    };
}

/**
 * An outline with every edge moved inwards by `d`: equally wide all round, also along the slope and at a valley, where
 * the roof dips over the window. Edges that no longer fit (the low end of a trapezium) fall away. Empty: nothing is left.
 */
export function insetPolygon(outline: readonly Pt[], d: number): Pt[] {
    let edges = outline.map((p, i) => {
        const q = outline[(i + 1) % outline.length];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const [ux, uy] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        // counter-clockwise: the inside lies to the left of each edge
        return { ux, uy, x: p[0] - uy * d, y: p[1] + ux * d };
    });
    while (edges.length >= 3) {
        // the corners: where each moved edge meets the one before it
        const pts: Pt[] = [];
        for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            const f = edges[(i + edges.length - 1) % edges.length];
            const cross = f.ux * e.uy - f.uy * e.ux;
            if (Math.abs(cross) < 1e-9) {
                return [];
            }
            const k = ((e.x - f.x) * e.uy - (e.y - f.y) * e.ux) / cross;
            pts.push([f.x + f.ux * k, f.y + f.uy * k]);
        }
        // an edge that now runs backwards has no room left: without the worst of them, its neighbours meet
        const len = edges.map((e, i) => {
            const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
            return (q[0] - p[0]) * e.ux + (q[1] - p[1]) * e.uy;
        });
        const worst = len.indexOf(Math.min(...len));
        if (len[worst] > 1e-6) {
            return clean(pts);
        }
        edges = edges.filter((_, i) => i !== worst);
    }
    return [];
}

/** A triangle [x, n, y] split at the height the walls are cut at: `above` goes with the upper part of the walls. */
export function cutTriangle(
    a: number[],
    b: number[],
    c: number[],
    cut: number,
    tri: (a: number[], b: number[], c: number[], above: boolean) => void,
): void {
    const eps = 1e-6;
    const ys = [a[2], b[2], c[2]];
    if (Math.max(...ys) <= cut + eps || Math.min(...ys) >= cut - eps) {
        tri(a, b, c, Math.max(...ys) > cut + eps);
        return;
    }
    // turned so that p lies alone on its side of the cut
    const up = ys.map(y => y > cut);
    const alone = up.findIndex((u, i) => u !== up[(i + 1) % 3] && u !== up[(i + 2) % 3]);
    const [p, q, r] = [
        [a, b, c],
        [b, c, a],
        [c, a, b],
    ][alone];
    const at = (s: number[], t: number[]): number[] => {
        const k = (cut - s[2]) / (t[2] - s[2]);
        return [s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k, cut];
    };
    const pq = at(p, q);
    const pr = at(p, r);
    tri(p, pq, pr, up[alone]);
    tri(pq, q, r, !up[alone]);
    tri(pq, r, pr, !up[alone]);
}

export interface SashSwing {
    /** Turned about its upright side by this angle (radians). */
    turn: number;
    /** Tilted into the room about its bottom edge (radians). */
    tilt: number;
    /** Hung at the opening's start (else at its end). */
    atStart: boolean;
}

/** A point [x, n, y] of the sash where it is once it has turned or tilted; `n0` is its outer face. */
export function swingSash(
    outline: readonly Pt[],
    n0: number,
    s: SashSwing,
): (x: number, n: number, y: number) => number[] {
    const xs = outline.map(p => p[0]);
    const hinge = s.atStart ? Math.min(...xs) : Math.max(...xs);
    const dir = s.atStart ? 1 : -1;
    const bottom = Math.min(...outline.map(p => p[1]));
    return (x, n, y) => {
        const dy = y - bottom;
        const depth = n - n0 + dy * Math.sin(s.tilt);
        const u = (x - hinge) * dir;
        return [
            hinge + dir * (u * Math.cos(s.turn) - depth * Math.sin(s.turn)),
            n0 + depth * Math.cos(s.turn) + u * Math.sin(s.turn),
            bottom + dy * Math.cos(s.tilt),
        ];
    };
}
