// Rows of spots that switch together (patch `spotRows` in tasks.ts): one lamp item stands for all of them, linked to one
// light, in the light's colour or a fixed one.
// - "lamp_spots": spots in the ceiling (drawn as downlights, each one shining down; they can be lowered like a
//   downlight, e.g. under wall cabinets);
// - "lamp_spots_floor": spots flush with the floor or the ground outside, each one shining up (a wall or a tree
//   washed with light, a path, a terrace's edge).
// The item's rectangle is divided into cells, `spots` across its width and `spot_rows` in its depth; each spot sits in
// the middle of its cell. So the distance between two spots is the width divided by their number, and the outer ones
// keep half of it to the item's edge – the usual rule for spots towards a wall: an item as long as the room lights it
// evenly. Resizing the item in the plan changes the distance; the form changes the size by count × distance. Pure.

type P = [number, number];

export const SPOT_TYPES: ReadonlySet<string> = new Set(['lamp_spots', 'lamp_spots_floor']);
/** The distance between two spots of an item that has no number of its own (the size then gives the number). */
export const SPOT_GAP = 0.6;
export const MAX_SPOTS = 24;
export const MAX_SPOT_ROWS = 8;

/** What the spots of an item are made of. */
export interface SpotItem {
    type: string;
    x: number;
    z: number;
    rotation: number;
    w: number;
    d: number;
    /** Spots in a row (across the width); missing: one about every 60 cm. */
    spots?: number | null;
    /** Rows (in the depth); missing: one. */
    spot_rows?: number | null;
}

export interface SpotGrid {
    cols: number;
    rows: number;
    /** Distance between two spots in a row and between two rows (m). */
    gapX: number;
    gapZ: number;
    /** Radius of one spot (m). */
    r: number;
}

export function isSpotRow(type: string): boolean {
    return SPOT_TYPES.has(type);
}

const clampInt = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.round(v) || lo));

/** The number of spots in a row, of rows, the distances and the size of one spot. */
export function spotGrid(f: Pick<SpotItem, 'type' | 'w' | 'd' | 'spots' | 'spot_rows'>): SpotGrid {
    const w = Math.max(0.01, f.w);
    const d = Math.max(0.01, f.d);
    const cols = clampInt(f.spots ?? w / SPOT_GAP, 1, MAX_SPOTS);
    const rows = clampInt(f.spot_rows ?? 1, 1, MAX_SPOT_ROWS);
    const gapX = w / cols;
    const gapZ = d / rows;
    return { cols, rows, gapX, gapZ, r: spotRadius(f.type, gapX, gapZ) };
}

/** A spot's radius: 4.5 cm in the ceiling, 3.5 cm in the floor, smaller when the spots stand closer. */
export function spotRadius(type: string, gapX: number, gapZ: number): number {
    const r = type === 'lamp_spots_floor' ? 0.035 : 0.045;
    return Math.max(0.008, Math.min(r, gapX * 0.4, gapZ * 0.4));
}

/** The spots in the item's own coordinates (x across, z in its depth, its middle at 0), row by row. */
export function spotOffsets(f: Pick<SpotItem, 'type' | 'w' | 'd' | 'spots' | 'spot_rows'>): P[] {
    const g = spotGrid(f);
    const w = Math.max(0.01, f.w);
    const d = Math.max(0.01, f.d);
    const out: P[] = [];
    for (let j = 0; j < g.rows; j++) {
        for (let i = 0; i < g.cols; i++) {
            out.push([-w / 2 + g.gapX * (i + 0.5), -d / 2 + g.gapZ * (j + 0.5)]);
        }
    }
    return out;
}

/** The spots in the plan, turned with the item (its x axis runs along (cos, sin) of its rotation, z along (−sin, cos)). */
export function spotPoints(f: SpotItem): P[] {
    const a = (f.rotation * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return spotOffsets(f).map(([x, z]) => [f.x + x * c - z * s, f.z + x * s + z * c]);
}

/** The spots of a lamp for the 3D view: where they are and how large; null for other lamps. */
export function spotsOf(f: SpotItem): { at: P[]; r: number } | null {
    if (!isSpotRow(f.type)) {
        return null;
    }
    return { at: spotPoints(f), r: spotGrid(f).r };
}

/** A circle as a polygon (counter-clockwise in the plan), for the rings of the spots. */
export function spotCircle(x: number, z: number, r: number, n = 14): P[] {
    const out: P[] = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        out.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
    }
    return out;
}

/** Fields of a new item: its number of spots fixed, so that resizing it changes the distance, not the number. */
export function spotDefaults(type: string): { spots?: number; spot_rows?: number } {
    if (!isSpotRow(type)) {
        return {};
    }
    return { spots: type === 'lamp_spots_floor' ? 4 : 3, spot_rows: 1 };
}

const mm = (v: number): number => Math.round(v * 1000) / 1000;

/** Another number of spots in a row: the distance stays, the width follows. */
export function withCount(f: SpotItem, n: number): Partial<SpotItem> {
    const g = spotGrid(f);
    const cols = clampInt(n, 1, MAX_SPOTS);
    return { spots: cols, spot_rows: g.rows, w: mm(cols * g.gapX) };
}

/** Another number of rows: the distance between rows stays, the depth follows. */
export function withRows(f: SpotItem, n: number): Partial<SpotItem> {
    const g = spotGrid(f);
    const rows = clampInt(n, 1, MAX_SPOT_ROWS);
    // a single row turning into several: the rows as far apart as the spots
    const gap = g.rows === 1 && rows > 1 ? g.gapX : g.gapZ;
    return { spots: g.cols, spot_rows: rows, d: mm(rows * gap) };
}

/** Another distance between the spots of a row (at least 5 cm): the width follows. */
export function withGap(f: SpotItem, gap: number): Partial<SpotItem> {
    const g = spotGrid(f);
    return { spots: g.cols, spot_rows: g.rows, w: mm(g.cols * Math.max(0.05, gap)) };
}

/** Another distance between the rows (at least 5 cm): the depth follows. */
export function withRowGap(f: SpotItem, gap: number): Partial<SpotItem> {
    const g = spotGrid(f);
    return { spots: g.cols, spot_rows: g.rows, d: mm(g.rows * Math.max(0.05, gap)) };
}

/** Ways to draw the plan symbol (circles and lines of furniture2d.ts). */
export interface SpotSymbolDraw<T> {
    circle(x: number, z: number, r: number, cls?: string): T;
    line(x0: number, z0: number, x1: number, z1: number, cls?: string): T;
}

/**
 * The plan symbol: each spot as a dot with the ring of its light, the spots of a row on one line and the rows joined at
 * their left end – one circuit, switched together.
 */
export function spotSymbol<T>(
    f: Pick<SpotItem, 'type' | 'w' | 'd' | 'spots' | 'spot_rows'>,
    s: SpotSymbolDraw<T>,
): T[] {
    const g = spotGrid(f);
    const pts = spotOffsets(f);
    const out: T[] = [];
    for (let j = 0; j < g.rows; j++) {
        const first = pts[j * g.cols];
        const last = pts[j * g.cols + g.cols - 1];
        if (g.cols > 1) {
            out.push(s.line(first[0], first[1], last[0], last[1]));
        }
        if (j > 0) {
            const prev = pts[(j - 1) * g.cols];
            out.push(s.line(prev[0], prev[1], first[0], first[1]));
        }
    }
    const ring = Math.min(g.r * 2.4, g.gapX * 0.48, g.gapZ * 0.48);
    for (const [x, z] of pts) {
        out.push(s.circle(x, z, g.r, 'fp3d-sym-fill'));
        if (ring > g.r * 1.2) {
            out.push(s.circle(x, z, ring));
        }
    }
    return out;
}
