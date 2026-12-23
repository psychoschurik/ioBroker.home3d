// 3D print (⚙ Settings → 🧊 3D print of the editor): the house as a binary STL file for a slicer. The walls with their
// openings, the floors with their slabs, the stairs, the roof, and on request the furniture and the outdoor areas, as
// the 3D view builds them (its `buildFloorGeometry` and `buildRoof`, handed in by patch `stlExport` from the 3D bundle).
// Pure: here the pieces are put together, laid out for the print bed, scaled to millimetres with z up and written.

export type StlLayout = 'house' | 'floors';

export interface StlOptions {
    /** 100 for 1:100. */
    scale: number;
    /** In one piece as the house stands, or every floor (and the roof) on its own beside each other. */
    layout: StlLayout;
    roof: boolean;
    furniture: boolean;
    outdoor: boolean;
    /** Floors left out (their ids). */
    skip: string[];
}

export const STL_SCALES: readonly number[] = [50, 87, 100, 160, 200];
/** The names model railways give these scales. */
export const STL_GAUGES: Readonly<Record<number, string>> = { 87: 'H0', 160: 'N' };
export const STL_DEFAULTS: StlOptions = {
    scale: 100,
    layout: 'house',
    roof: true,
    furniture: false,
    outdoor: false,
    skip: [],
};
/** The gap between the pieces laid out side by side (mm). */
export const STL_GAP_MM = 10;
/** A print bed most printers have (mm): a model larger than this gets a hint. */
export const STL_BED_MM = 250;
/** The thinnest wall a 0.4 mm nozzle prints well (mm). */
export const STL_THIN_MM = 0.8;
/** The floor slab under the rooms (m), as the 3D view draws it (build.ts `SLAB`). */
export const STL_SLAB = 0.2;

/** Furniture that belongs to the building: kept without the furniture too. */
export const STL_BUILT: ReadonlySet<string> = new Set([
    'stairs',
    'stairs_u',
    'stairs_spiral',
    'stairs_outdoor',
    'railing',
    'chimney',
]);

/** Triangles: 9 numbers each, the x, y, z of three corners; in metres, three's axes (y up, z to the south). */
export type Tris = ArrayLike<number>;

export interface StlFloorIn {
    id: string;
    name: string;
    elevation: number;
    rooms: unknown[];
}

/** What the 3D bundle builds, in a floor's own heights (0: its floor) or, for the roof, in the house's. */
export interface StlTools {
    /** The floor's slab and room tops (`floor`) with the triangle ranges of the room tops, its walls and furniture. */
    floor(
        floor: StlFloorIn,
        outdoor: boolean,
        keep: (type: string) => boolean,
    ): { floor: Tris; tops: [number, number][]; walls: Tris };
    /** The roof's parts: on which floor each stands and its own triangles in the house's heights. */
    roof(): { floor: string; tris: Tris }[];
}

/** One piece: its triangles in the house's coordinates (metres). */
export interface StlPart {
    id: string;
    name: string;
    tris: Float32Array;
}

export interface StlModel {
    /** Millimetres, z up, the model's lowest corner at 0. */
    tris: Float32Array;
    /** Width (x), depth (y) and height (z) in mm. */
    size: [number, number, number];
    count: number;
    parts: number;
    /** The size of the largest piece (mm): what has to fit on the bed when the pieces are printed one by one. */
    largest: [number, number, number];
}

/** The pieces of the house: every floor with rooms that is not left out, the roof on its own. */
export function stlParts<F extends StlFloorIn>(floors: readonly F[], opts: StlOptions, tools: StlTools): StlPart[] {
    const keep = (type: string): boolean => type !== 'note' && (opts.furniture || STL_BUILT.has(type));
    const parts: StlPart[] = [];
    for (const f of [...floors].sort((a, b) => a.elevation - b.elevation)) {
        if (!f.rooms.length || opts.skip.includes(f.id)) {
            continue;
        }
        const g = tools.floor(f, opts.outdoor, keep);
        const out: number[] = [];
        const push = (tris: Tris, from = 0, to = tris.length / 9): void => {
            for (let i = from * 9; i < to * 9; i += 3) {
                out.push(tris[i], tris[i + 1] + f.elevation, tris[i + 2]);
            }
        };
        push(g.floor);
        // the slab's underside, which the 3D view never shows: the room tops once more, turned over
        for (const [from, to] of g.tops) {
            for (let i = from * 9; i < to * 9; i += 9) {
                for (const k of [0, 6, 3]) {
                    out.push(g.floor[i + k], f.elevation - STL_SLAB, g.floor[i + k + 2]);
                }
            }
        }
        push(g.walls);
        parts.push({ id: f.id, name: f.name, tris: new Float32Array(out) });
    }
    if (opts.roof) {
        const kept = new Set(parts.map(p => p.id));
        const roof = tools.roof().filter(r => kept.has(r.floor) && r.tris.length >= 9);
        if (roof.length) {
            const all = new Float32Array(roof.reduce((n, r) => n + r.tris.length, 0));
            let at = 0;
            for (const r of roof) {
                all.set(r.tris, at);
                at += r.tris.length;
            }
            parts.push({ id: 'roof', name: 'roof', tris: all });
        }
    }
    return parts;
}

function bounds(tris: Float32Array): [number, number, number, number, number, number] {
    const b: [number, number, number, number, number, number] = [
        Infinity,
        Infinity,
        Infinity,
        -Infinity,
        -Infinity,
        -Infinity,
    ];
    for (let i = 0; i < tris.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            b[k] = Math.min(b[k], tris[i + k]);
            b[k + 3] = Math.max(b[k + 3], tris[i + k]);
        }
    }
    return b;
}

/**
 * The pieces laid out for the print: as the house stands ("house"), or each on the bed in a row along x with a gap
 * between them ("floors"). Scaled to mm (1000 / scale per metre), turned to z up (x stays, y = −z of the plan, so the
 * plan's north lies at the back), the lowest corner at 0; triangles without area are left out.
 */
export function layoutStl(parts: readonly StlPart[], scale: number, layout: StlLayout): StlModel {
    const k = 1000 / scale;
    const gap = STL_GAP_MM / k;
    const placed: { tris: Float32Array; dx: number; dy: number; dz: number }[] = [];
    let cursor = 0;
    for (const p of parts) {
        if (p.tris.length < 9) {
            continue;
        }
        if (layout === 'house') {
            placed.push({ tris: p.tris, dx: 0, dy: 0, dz: 0 });
            continue;
        }
        const [x0, y0, z0, x1] = bounds(p.tris);
        placed.push({ tris: p.tris, dx: cursor - x0, dy: -y0, dz: -z0 });
        cursor += x1 - x0 + gap;
    }
    const out: number[] = [];
    const largest: [number, number, number] = [0, 0, 0];
    for (const { tris, dx, dy, dz } of placed) {
        const [x0, y0, z0, x1, y1, z1] = bounds(tris);
        [x1 - x0, z1 - z0, y1 - y0].forEach((v, i) => (largest[i] = Math.max(largest[i], v * k)));
        for (let i = 0; i + 8 < tris.length; i += 9) {
            const v: number[] = [];
            for (let c = 0; c < 9; c += 3) {
                v.push((tris[i + c] + dx) * k, -(tris[i + c + 2] + dz) * k, (tris[i + c + 1] + dy) * k);
            }
            const n = normal(v);
            if (n) {
                out.push(...v);
            }
        }
    }
    const tris = new Float32Array(out);
    if (!tris.length) {
        return { tris, size: [0, 0, 0], count: 0, parts: 0, largest: [0, 0, 0] };
    }
    const b = bounds(tris);
    for (let i = 0; i < tris.length; i += 3) {
        tris[i] -= b[0];
        tris[i + 1] -= b[1];
        tris[i + 2] -= b[2];
    }
    const r = (v: number): number => Math.round(v * 10) / 10;
    const size: [number, number, number] = [r(b[3] - b[0]), r(b[4] - b[1]), r(b[5] - b[2])];
    return {
        tris,
        size,
        count: tris.length / 9,
        parts: placed.length,
        largest: layout === 'house' ? size : [r(largest[0]), r(largest[1]), r(largest[2])],
    };
}

/** The unit normal of a triangle (9 numbers), null when it has no area. */
function normal(v: ArrayLike<number>, at = 0): [number, number, number] | null {
    const ux = v[at + 3] - v[at];
    const uy = v[at + 4] - v[at + 1];
    const uz = v[at + 5] - v[at + 2];
    const wx = v[at + 6] - v[at];
    const wy = v[at + 7] - v[at + 1];
    const wz = v[at + 8] - v[at + 2];
    const n: [number, number, number] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const len = Math.hypot(...n);
    return len < 1e-9 ? null : [n[0] / len, n[1] / len, n[2] / len];
}

/** Binary STL: an 80-byte header (not starting with "solid", which marks the text format), the count, 50 bytes a triangle. */
export function stlBinary(tris: Float32Array, header = 'ioBroker 3D Home'): ArrayBuffer {
    const count = Math.floor(tris.length / 9);
    const buf = new ArrayBuffer(84 + count * 50);
    const view = new DataView(buf);
    const head = header.replace(/[^\x20-\x7e]/g, '?').slice(0, 80);
    for (let i = 0; i < head.length; i++) {
        view.setUint8(i, head.charCodeAt(i));
    }
    view.setUint32(80, count, true);
    let o = 84;
    for (let t = 0; t < count; t++) {
        const n = normal(tris, t * 9) ?? [0, 0, 0];
        for (const v of n) {
            view.setFloat32(o, v, true);
            o += 4;
        }
        for (let c = 0; c < 9; c++) {
            view.setFloat32(o, tris[t * 9 + c], true);
            o += 4;
        }
        view.setUint16(o, 0, true);
        o += 2;
    }
    return buf;
}

/** "Haus Müller-1-100.stl": the plan's name without what a file name cannot hold, the scale. */
export function stlFileName(name: string | null | undefined, scale: number): string {
    const printable = [...(name ?? '')].map(c => (c.charCodeAt(0) < 32 ? ' ' : c)).join('');
    const base =
        printable
            .replace(/[\\/:*?"<>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim() || 'home3d';
    return `${base.slice(0, 60)}-1-${scale}.stl`;
}

/** How thin a wall of this many metres gets at the scale (mm, one decimal). */
export function wallMm(metres: number, scale: number): number {
    return Math.round((metres * 10000) / scale) / 10;
}

/** The hints for a model: larger than the usual bed, inner walls too thin to print. */
export function stlWarnings(model: StlModel, innerWall: number, scale: number): { big: boolean; thin: number | null } {
    const thin = wallMm(innerWall, scale);
    return {
        big: model.largest.some(v => v > STL_BED_MM),
        thin: thin < STL_THIN_MM ? thin : null,
    };
}
