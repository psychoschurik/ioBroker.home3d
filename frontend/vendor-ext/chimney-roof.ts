// A chimney that goes through the roof (patch `chimneyInRoof` in tasks.ts): what stands out of the roof belongs to the
// roof, so it lifts, fades and hides with it; the stack below stays in its room and ends under the slope. This works for
// every roof (gable, flat, sections) and for a chimney on any floor. Pure: the heights of the roof are handed in.

/** A roof, or one section of it, with its underside above a point of the plan (in the house's heights; null: beside it). */
export interface RoofPiece {
    /** The roof section; null: the single roof. */
    section: string | null;
    under(x: number, z: number): number | null;
}

/** What is needed of a piece of furniture here. */
export interface ChimneyItem {
    type: string;
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotation: number;
    variant?: string | null;
}

/** Where a chimney is cut: the height, and the roof section its upper part belongs to. */
export interface ChimneyCut {
    y: number;
    section: string | null;
}

/** A sloping or flat face of the single roof, as a ray straight down meets it. */
export interface FaceHit {
    /** Height of the face's plane there. */
    y: number;
    /** Along the eave and up from it, and how far the face runs along the eave. */
    u: number;
    s: number;
    lu: number;
}

/** The variant of the part left in the room: a stack without cap and pot. */
export const STACK = 'stack';

const EDGE = 1e-6;

/**
 * The height of the single roof above a point: the lower one of its planes, so the ridge itself, where neither face
 * may hold the point, counts as well. Null outside its eaves and ends.
 */
export function roofTop(hits: readonly (FaceHit | null)[]): number | null {
    let y: number | null = null;
    for (const h of hits) {
        if (!h || h.s < -EDGE || h.u < -EDGE || h.u > h.lu + EDGE) {
            return null;
        }
        y = y === null ? h.y : Math.min(y, h.y);
    }
    return y;
}

/** What is needed of a roof section here. */
export interface SectionShape {
    id: string;
    shape: string;
    points?: [number, number][] | null;
}

/** How far a section reaches over its walls, side by side. */
export interface SectionEdges {
    a: number;
    b: number;
    u0: number;
    u1: number;
}

/** The section's own geometry (roof-sections.ts), handed in. */
export interface SectionTools<S extends SectionShape> {
    /** The underside of the section by itself, `thick` below its top edge. */
    under(s: S, x: number, z: number): number | null;
    thick: number;
    /** The free outline grown by the overhang, and the box around it. */
    grow(s: S, by: number): [number, number][];
    box(points: [number, number][]): object;
}

/**
 * A roof section as it is drawn, out to its eaves: a parapet has none, a free outline grows evenly. A flat one lies on
 * its height as a slab, a slope hangs below it.
 */
export function sectionPiece<S extends SectionShape>(s: S, ov: SectionEdges, tools: SectionTools<S>): RoofPiece {
    const parapet = s.shape === 'parapet';
    const sides = [ov.a, ov.b, ov.u0, ov.u1].map(v => (parapet ? 0 : Math.max(0, v)));
    let drawn: S = { ...s, overhang_sides: sides };
    if (s.points && s.points.length >= 3) {
        const points = tools.grow(s, Math.min(...sides));
        drawn = { ...drawn, points, ...tools.box(points) };
    }
    const lift = parapet || s.shape === 'flat' ? tools.thick : 0;
    return {
        section: s.id,
        under: (x, z) => {
            const y = tools.under(drawn, x, z);
            return y === null ? null : y + lift;
        },
    };
}

/**
 * Where the roof cuts a chimney whose foot stands at `foot`: the roof's underside at the lowest of its corners, so no gap
 * shows on the lower side of the slope. The highest roof over its middle takes it, and only that one cuts it: a corner
 * over a lower roof beside it does not count. Null: it stands beside the roof or ends below it, and stays in one piece.
 */
export function chimneyCut(f: ChimneyItem, foot: number, roof: readonly RoofPiece[]): ChimneyCut | null {
    let over: { piece: RoofPiece; y: number } | null = null;
    for (const piece of roof) {
        const y = piece.under(f.x, f.z);
        if (y !== null && (!over || y > over.y)) {
            over = { piece, y };
        }
    }
    if (!over) {
        return null;
    }
    const a = (f.rotation * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    let { y } = over;
    for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ]) {
        const [x, z] = [(i * f.w) / 2, (j * f.d) / 2];
        y = Math.min(y, over.piece.under(f.x + x * c - z * s, f.z + x * s + z * c) ?? y);
    }
    return y < foot + f.h ? { y: Math.max(foot, y), section: over.piece.section } : null;
}

/** The furniture of a floor with its chimneys only up to the roof; one that stands on the roof is left out. */
export function chimneyStacks<F extends ChimneyItem>(
    furniture: readonly F[],
    foot: (f: F) => number,
    cut: (f: F) => ChimneyCut | null,
): F[] {
    return furniture.flatMap(f => {
        const at = f.type === 'chimney' ? cut(f) : null;
        if (!at) {
            return [f];
        }
        const h = at.y - foot(f);
        return h > EDGE ? [{ ...f, h, variant: STACK }] : [];
    });
}
