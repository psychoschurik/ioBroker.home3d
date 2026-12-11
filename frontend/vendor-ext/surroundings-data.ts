// The surroundings of the house from map data (OpenStreetMap): the neighbours' buildings, the roads and paths, the
// areas (meadows, woods, water, parking) and the trees around it. The editor loads them once from the Overpass API
// (surroundings-load.ts) or reads a file (OSM XML, Overpass JSON, GeoJSON); they are kept in the plan
// (`settings.surroundings`) in metres east and north of the middle of the section, and drawn around the house in 3D
// (surroundings.ts), turned by the plan's north and moved onto the house. Pure: no three.js, no DOM.

export type Vec2 = [number, number];

/** What can be switched off on its own. */
export const SUR_PARTS = ['buildings', 'roads', 'areas', 'trees'] as const;
export type SurPart = (typeof SUR_PARTS)[number];

export const AREA_KINDS = ['farm', 'grass', 'pitch', 'wood', 'sand', 'paved', 'water'] as const;
export type AreaKind = (typeof AREA_KINDS)[number];

export const ROAD_KINDS = ['water', 'rail', 'major', 'minor', 'path'] as const;
export type RoadKind = (typeof ROAD_KINDS)[number];

/** A building of the map. Points: metres east and north of the middle, [e0, n0, e1, n1, …], 0.1 m. */
export interface SurBuilding {
    /** Its id in the map ("w123", "r45"), or a number of its own from a file without ids. */
    id: string;
    p: number[];
    holes?: number[][];
    /** Height of the walls up to the eaves (m). */
    h: number;
    /** Height of a pitched roof above the eaves (m); missing or 0: a flat roof. */
    roof?: number;
    /** Where it starts above the ground (m): a roof on posts, a building over a passage. */
    min?: number;
    /** Its colours from the map ("#rrggbb"). */
    color?: string;
    roof_color?: string;
}

export interface SurRoad {
    p: number[];
    /** Width (m). */
    w: number;
    k: RoadKind;
}

export interface SurArea {
    p: number[];
    holes?: number[][];
    k: AreaKind;
}

export interface Surroundings {
    /** The middle of the section (WGS84). */
    lat: number;
    lon: number;
    /** Radius of the section (m). */
    radius: number;
    /** Drawn in 3D (missing: yes). */
    show?: boolean;
    /** Parts switched off. */
    off?: SurPart[];
    /** Shift in the plan (m, x right, z down) that lays the map's house onto the plan. */
    dx?: number;
    dz?: number;
    /** Where the shapes came from, and when (ISO). */
    source: 'osm' | 'file';
    date: string;
    buildings: SurBuilding[];
    roads: SurRoad[];
    areas: SurArea[];
    /** Single trees, [e0, n0, e1, n1, …]; a wood gets its trees when it is drawn. */
    trees: number[];
    /** Needle trees among the single trees (their index). */
    conifers?: number[];
}

/** Radius a section may have (m). */
export const SUR_MIN_RADIUS = 50;
export const SUR_MAX_RADIUS = 400;
export const SUR_DEFAULT_RADIUS = 150;

const EARTH = 6378137;
const RAD = Math.PI / 180;

/** A position in metres east and north of the middle (equirectangular: exact enough for a few hundred metres). */
export function toMetres(lat: number, lon: number, lat0: number, lon0: number): Vec2 {
    return [(lon - lon0) * RAD * EARTH * Math.cos(lat0 * RAD), (lat - lat0) * RAD * EARTH];
}

/** Back to WGS84. */
export function toLatLon(e: number, n: number, lat0: number, lon0: number): { lat: number; lon: number } {
    return { lat: lat0 + n / (RAD * EARTH), lon: lon0 + e / (RAD * EARTH * Math.cos(lat0 * RAD)) };
}

/**
 * A point of the map (m east, m north of its middle) in the plan: north is `north` degrees clockwise from "up" (-z),
 * as the plan's setting for the sun, then moved by (dx, dz).
 */
export function mapToPlan(e: number, n: number, north: number, dx = 0, dz = 0): Vec2 {
    const a = north * RAD;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [e * c + n * s + dx, e * s - n * c + dz];
}

/** A point of the plan in the map (the turn is a reflection of its own: the same matrix). */
export function planToMap(x: number, z: number, north: number, dx = 0, dz = 0): Vec2 {
    return mapToPlan(x - dx, z - dz, north);
}

/** Flat [x0, y0, x1, y1 …] to points. */
export function pairs(flat: number[]): Vec2[] {
    const out: Vec2[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
        out.push([flat[i], flat[i + 1]]);
    }
    return out;
}

function flat(points: Vec2[]): number[] {
    const out: number[] = [];
    for (const [x, y] of points) {
        out.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    }
    return out;
}

/** Signed area (positive: counter-clockwise with y up). */
export function signedArea(p: Vec2[]): number {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
        const [x0, y0] = p[i];
        const [x1, y1] = p[(i + 1) % p.length];
        a += x0 * y1 - x1 * y0;
    }
    return a / 2;
}

/** The middle of a polygon's area (its points' mean when it has none). */
export function centroidOf(p: Vec2[]): Vec2 {
    const a = signedArea(p);
    if (Math.abs(a) < 1e-9) {
        const n = Math.max(1, p.length);
        return [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n];
    }
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < p.length; i++) {
        const [x0, y0] = p[i];
        const [x1, y1] = p[(i + 1) % p.length];
        const k = x0 * y1 - x1 * y0;
        cx += (x0 + x1) * k;
        cy += (y0 + y1) * k;
    }
    return [cx / (6 * a), cy / (6 * a)];
}

export function insidePolygon(pt: Vec2, poly: Vec2[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

/** The smallest rectangle around the points (it lies along one of their edges): middle, long axis, length, width. */
export interface Box {
    c: Vec2;
    /** Unit vector along the long side. */
    u: Vec2;
    len: number;
    wid: number;
}

export function orientedBox(p: Vec2[]): Box {
    let best: Box | null = null;
    let bestArea = Infinity;
    for (let i = 0; i < p.length; i++) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 1e-6) {
            continue;
        }
        const u: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        let u0 = Infinity;
        let u1 = -Infinity;
        let v0 = Infinity;
        let v1 = -Infinity;
        for (const q of p) {
            const du = q[0] * u[0] + q[1] * u[1];
            const dv = -q[0] * u[1] + q[1] * u[0];
            u0 = Math.min(u0, du);
            u1 = Math.max(u1, du);
            v0 = Math.min(v0, dv);
            v1 = Math.max(v1, dv);
        }
        const area = (u1 - u0) * (v1 - v0);
        if (area < bestArea - 1e-9) {
            bestArea = area;
            const cu = (u0 + u1) / 2;
            const cv = (v0 + v1) / 2;
            const c: Vec2 = [cu * u[0] - cv * u[1], cu * u[1] + cv * u[0]];
            const long = u1 - u0 >= v1 - v0;
            best = {
                c,
                u: long ? u : [-u[1], u[0]],
                len: Math.max(u1 - u0, v1 - v0),
                wid: Math.min(u1 - u0, v1 - v0),
            };
        }
    }
    return best ?? { c: p[0] ?? [0, 0], u: [1, 0], len: 0, wid: 0 };
}

/** Distance of a point from a box's long middle line (the ridge of a gable roof), signed. */
export function acrossRidge(box: Box, q: Vec2): number {
    return -(q[0] - box.c[0]) * box.u[1] + (q[1] - box.c[1]) * box.u[0];
}

/** The part of a polygon on one side of a line (Sutherland–Hodgman): keep where side(q) >= 0. */
export function clipHalf(poly: Vec2[], side: (q: Vec2) => number): Vec2[] {
    const out: Vec2[] = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const sa = side(a);
        const sb = side(b);
        if (sa >= 0) {
            out.push(a);
        }
        if (sa >= 0 !== sb >= 0) {
            const t = sa / (sa - sb);
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
    }
    return out;
}

/** A circle as a polygon (counter-clockwise). */
export function circle(r: number, n = 64): Vec2[] {
    const out: Vec2[] = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        out.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return out;
}

/** A polygon cut to a circle around the middle. */
export function clipToCircle(poly: Vec2[], r: number): Vec2[] {
    if (poly.every(q => Math.hypot(q[0], q[1]) <= r)) {
        return poly;
    }
    const edge = circle(r);
    let out = poly;
    for (let i = 0; i < edge.length && out.length; i++) {
        const a = edge[i];
        const b = edge[(i + 1) % edge.length];
        // inside is left of the edge running counter-clockwise
        out = clipHalf(out, q => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
    }
    return out;
}

/** The pieces of a line inside a circle around the middle. */
export function clipLineToCircle(line: Vec2[], r: number): Vec2[][] {
    const pieces: Vec2[][] = [];
    let cur: Vec2[] = [];
    const inside = (q: Vec2): boolean => q[0] * q[0] + q[1] * q[1] <= r * r;
    // where the segment a→b crosses the circle (t in 0 … 1)
    const cross = (a: Vec2, b: Vec2): number[] => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const A = dx * dx + dy * dy;
        const B = 2 * (a[0] * dx + a[1] * dy);
        const C = a[0] * a[0] + a[1] * a[1] - r * r;
        const D = B * B - 4 * A * C;
        if (A < 1e-12 || D < 0) {
            return [];
        }
        const s = Math.sqrt(D);
        return [(-B - s) / (2 * A), (-B + s) / (2 * A)].filter(t => t > 0 && t < 1);
    };
    const at = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < line.length; i++) {
        const q = line[i];
        if (i === 0) {
            if (inside(q)) {
                cur.push(q);
            }
            continue;
        }
        const p = line[i - 1];
        const ts = cross(p, q);
        const pin = inside(p);
        const qin = inside(q);
        if (pin && qin) {
            cur.push(q);
        } else if (pin && !qin) {
            cur.push(at(p, q, ts[ts.length - 1] ?? 1));
            pieces.push(cur);
            cur = [];
        } else if (!pin && qin) {
            cur = [at(p, q, ts[0] ?? 0), q];
        } else if (ts.length === 2) {
            pieces.push([at(p, q, ts[0]), at(p, q, ts[1])]);
        }
    }
    if (cur.length) {
        pieces.push(cur);
    }
    return pieces.filter(l => l.length >= 2);
}

/** Fewer points along a line (Douglas–Peucker), within `tol` metres. */
export function simplify(line: Vec2[], tol: number): Vec2[] {
    if (line.length <= 2) {
        return line;
    }
    const keep = new Array<boolean>(line.length).fill(false);
    keep[0] = keep[line.length - 1] = true;
    const stack: [number, number][] = [[0, line.length - 1]];
    while (stack.length) {
        const [i0, i1] = stack.pop()!;
        const a = line[i0];
        const b = line[i1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy);
        let far = -1;
        let dist = tol;
        for (let i = i0 + 1; i < i1; i++) {
            const q = line[i];
            const d =
                l < 1e-9
                    ? Math.hypot(q[0] - a[0], q[1] - a[1])
                    : Math.abs(dy * q[0] - dx * q[1] + b[0] * a[1] - b[1] * a[0]) / l;
            if (d > dist) {
                dist = d;
                far = i;
            }
        }
        if (far >= 0) {
            keep[far] = true;
            stack.push([i0, far], [far, i1]);
        }
    }
    return line.filter((_, i) => keep[i]);
}

/** A ring with fewer points (it stays closed: first and last point are not repeated). */
function simplifyRing(ring: Vec2[], tol: number): Vec2[] {
    if (ring.length <= 4) {
        return ring;
    }
    const out = simplify([...ring, ring[0]], tol);
    out.pop();
    return out.length >= 3 ? out : ring;
}

/** Joins the ways of a multipolygon into closed rings (a ring cut by the section is closed straight). */
export function stitchRings(parts: Vec2[][]): Vec2[][] {
    const same = (a: Vec2, b: Vec2): boolean => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
    const open = parts.filter(p => p.length >= 2).map(p => [...p]);
    const rings: Vec2[][] = [];
    while (open.length) {
        let ring = open.shift()!;
        let grown = true;
        while (!same(ring[0], ring[ring.length - 1]) && grown) {
            grown = false;
            const end = ring[ring.length - 1];
            for (let i = 0; i < open.length; i++) {
                const p = open[i];
                if (same(p[0], end)) {
                    ring = ring.concat(p.slice(1));
                } else if (same(p[p.length - 1], end)) {
                    ring = ring.concat([...p].reverse().slice(1));
                } else {
                    continue;
                }
                open.splice(i, 1);
                grown = true;
                break;
            }
        }
        if (ring.length >= 2 && same(ring[0], ring[ring.length - 1])) {
            ring = ring.slice(0, -1);
        }
        if (ring.length >= 3) {
            rings.push(ring);
        }
    }
    return rings;
}

/** A thing of the map in metres: a point, a line or an area with its holes, and its tags. */
export interface MapFeature {
    id: string;
    tags: Record<string, string>;
    point?: Vec2;
    line?: Vec2[];
    outer?: Vec2[][];
    inner?: Vec2[][];
}

/** A length of the map: "12", "12.5 m", "12,5", "40'", "40 ft". */
export function lengthOf(v: string | undefined): number | null {
    if (!v) {
        return null;
    }
    const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(m|ft|'|feet)?\s*$/i.exec(v);
    if (!m) {
        return null;
    }
    const n = parseFloat(m[1].replace(',', '.'));
    if (!Number.isFinite(n)) {
        return null;
    }
    return m[2] && !/^m$/i.test(m[2]) ? n * 0.3048 : n;
}

function count(v: string | undefined): number | null {
    const n = v ? parseFloat(v.replace(',', '.')) : NaN;
    return Number.isFinite(n) && n >= 0 && n < 200 ? n : null;
}

const NAMED_COLORS: Record<string, string> = {
    white: '#f2f0ea',
    black: '#3a3a3a',
    grey: '#9a9a96',
    gray: '#9a9a96',
    lightgrey: '#c8c8c4',
    lightgray: '#c8c8c4',
    darkgrey: '#6a6a68',
    darkgray: '#6a6a68',
    silver: '#c0c0bc',
    red: '#a84a3a',
    darkred: '#7d3428',
    brown: '#7a5a44',
    maroon: '#7a3a30',
    orange: '#c8783e',
    yellow: '#e0c56a',
    beige: '#e3d6b8',
    tan: '#cdb48c',
    cream: '#efe6cc',
    green: '#6f8f5a',
    darkgreen: '#3f5f3a',
    blue: '#5a7aa0',
    lightblue: '#9ab8d0',
    pink: '#e0b0b0',
    sandstone: '#d8c39a',
    brick: '#a65a44',
    terracotta: '#b0604a',
};

/** A colour of the map as "#rrggbb" (hex or a common name), else null. */
export function colorOf(v: string | undefined): string | null {
    if (!v) {
        return null;
    }
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) {
        return s;
    }
    if (/^#[0-9a-f]{3}$/.test(s)) {
        return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    return NAMED_COLORS[s.replace(/[\s_-]/g, '')] ?? null;
}

/** Buildings that are houses: a pitched roof unless the map says otherwise. */
const HOUSES = new Set([
    'house',
    'detached',
    'semidetached_house',
    'terrace',
    'residential',
    'yes',
    'bungalow',
    'farm',
    'cabin',
    'villa',
    'farmhouse',
]);
const BARNS = new Set([
    'barn',
    'farm_auxiliary',
    'stable',
    'cowshed',
    'shed',
    'hut',
    'chapel',
    'church',
    'sty',
    'allotment_house',
]);
/** One storey and a flat roof. */
const LOW = new Set([
    'garage',
    'garages',
    'carport',
    'kiosk',
    'greenhouse',
    'toilets',
    'service',
    'transformer_tower',
    'container',
]);
const TALL: Record<string, number> = {
    apartments: 4,
    commercial: 3,
    office: 4,
    retail: 2,
    hotel: 4,
    school: 3,
    university: 4,
    college: 3,
    hospital: 4,
    public: 3,
    civic: 3,
    government: 3,
    dormitory: 4,
    kindergarten: 1,
    industrial: 2,
    warehouse: 2,
    manufacture: 2,
    supermarket: 1,
    sports_hall: 2,
    train_station: 2,
};
const STOREY = 3;

/** How high a building is: its walls, a pitched roof above them and where it starts, from its tags and its shape. */
export function buildingHeights(tags: Record<string, string>, ring: Vec2[]): { h: number; roof: number; min: number } {
    const type = tags.building ?? tags['building:part'] ?? 'yes';
    const area = Math.abs(signedArea(ring));
    const box = orientedBox(ring);
    const total = lengthOf(tags.height) ?? lengthOf(tags.est_height);
    const levels = count(tags['building:levels']);
    let min = lengthOf(tags.min_height) ?? (count(tags['building:min_level']) ?? 0) * STOREY;
    const shape = (tags['roof:shape'] ?? '').toLowerCase();
    const pitched = shape
        ? !/^(flat|none)$/.test(shape)
        : (HOUSES.has(type) && area < 450 && (levels ?? 2) <= 3) || (BARNS.has(type) && area < 1500);
    const tall =
        type === 'industrial' || type === 'warehouse' || type === 'manufacture' || type === 'sports_hall'
            ? 4.5
            : STOREY;
    let walls =
        levels !== null
            ? Math.max(1, levels) * tall
            : (LOW.has(type) ? 1 : (TALL[type] ?? (HOUSES.has(type) && area > 700 ? 3 : 2))) * tall;
    if (type === 'church') {
        walls = 12;
    }
    if (type === 'roof' || type === 'carport') {
        // a roof on posts: a slab at its height
        const top = total ?? (type === 'roof' ? 4 : 2.5);
        return { h: top, roof: 0, min: Math.max(min, top - 0.3) };
    }
    let roof = 0;
    if (pitched && box.wid > 1) {
        const angle = Math.min(60, Math.max(10, parseFloat(tags['roof:angle'] ?? '') || (BARNS.has(type) ? 30 : 38)));
        roof =
            lengthOf(tags['roof:height']) ??
            (count(tags['roof:levels']) ? count(tags['roof:levels'])! * 2.5 : Math.tan(angle * RAD) * (box.wid / 2));
        roof = Math.min(roof, 12);
    }
    if (total !== null) {
        walls = Math.max(2, total - roof);
    }
    min = Math.min(min, walls - 0.3);
    return {
        h: Math.round(walls * 10) / 10,
        roof: Math.round(roof * 10) / 10,
        min: Math.max(0, Math.round(min * 10) / 10),
    };
}

const ROAD_WIDTH: Record<string, [RoadKind, number]> = {
    motorway: ['major', 12],
    trunk: ['major', 10],
    primary: ['major', 8],
    secondary: ['major', 7],
    tertiary: ['major', 6.5],
    motorway_link: ['major', 6],
    trunk_link: ['major', 6],
    primary_link: ['major', 6],
    secondary_link: ['major', 6],
    tertiary_link: ['major', 5.5],
    residential: ['minor', 5.5],
    unclassified: ['minor', 5],
    living_street: ['minor', 4.5],
    road: ['minor', 5],
    service: ['minor', 3.5],
    pedestrian: ['path', 4],
    track: ['path', 3],
    busway: ['minor', 4],
    footway: ['path', 1.8],
    path: ['path', 1.5],
    cycleway: ['path', 2],
    bridleway: ['path', 2],
    steps: ['path', 1.6],
};

/** A line of the map as a road, a railway or a stream: its kind and width; null: none of these. */
export function roadOf(tags: Record<string, string>): { k: RoadKind; w: number } | null {
    if (tags.tunnel && tags.tunnel !== 'no') {
        return null;
    }
    if (tags.highway) {
        const r = ROAD_WIDTH[tags.highway];
        if (!r || tags.area === 'yes') {
            return null;
        }
        const lanes = count(tags.lanes);
        const w = lengthOf(tags.width) ?? (r[0] === 'major' && lanes ? Math.max(r[1] * 0.6, lanes * 3.2) : r[1]);
        return { k: r[0], w: Math.min(40, Math.max(0.8, w)) };
    }
    if (tags.railway && /^(rail|tram|light_rail|narrow_gauge|subway|monorail|preserved)$/.test(tags.railway)) {
        return { k: 'rail', w: tags.railway === 'tram' ? 2 : 2.8 };
    }
    if (tags.waterway && /^(river|stream|canal|ditch|drain|brook)$/.test(tags.waterway)) {
        const w =
            lengthOf(tags.width) ??
            (tags.waterway === 'river' ? 10 : tags.waterway === 'canal' ? 8 : tags.waterway === 'stream' ? 2 : 1);
        return { k: 'water', w: Math.min(60, Math.max(0.6, w)) };
    }
    return null;
}

/** An area of the map as a surface: meadow, wood, water …; null: none of these (a residential zone is no surface). */
export function areaOf(tags: Record<string, string>): AreaKind | null {
    const { landuse, natural, leisure, amenity } = tags;
    if (
        natural === 'water' ||
        tags.water ||
        tags.waterway === 'riverbank' ||
        landuse === 'reservoir' ||
        landuse === 'basin' ||
        leisure === 'swimming_pool' ||
        natural === 'bay'
    ) {
        return 'water';
    }
    if (landuse === 'forest' || natural === 'wood') {
        return 'wood';
    }
    if (leisure === 'pitch' || leisure === 'track' || leisure === 'golf_course') {
        return 'pitch';
    }
    if (
        natural === 'sand' ||
        natural === 'beach' ||
        landuse === 'construction' ||
        landuse === 'brownfield' ||
        (leisure === 'playground' && tags.surface === 'sand')
    ) {
        return 'sand';
    }
    if (
        (amenity === 'parking' && !/^(underground|multi-storey|rooftop)$/.test(tags.parking ?? '')) ||
        (tags.highway && tags.area === 'yes') ||
        tags['area:highway'] ||
        tags.place === 'square' ||
        amenity === 'marketplace' ||
        tags.man_made === 'pier'
    ) {
        return 'paved';
    }
    if (
        landuse === 'farmland' ||
        landuse === 'orchard' ||
        landuse === 'vineyard' ||
        landuse === 'plant_nursery' ||
        landuse === 'farmyard'
    ) {
        return 'farm';
    }
    if (
        /^(grass|meadow|village_green|recreation_ground|cemetery|allotments|greenfield)$/.test(landuse ?? '') ||
        /^(park|garden|playground|dog_park|common|nature_reserve)$/.test(leisure ?? '') ||
        /^(grassland|heath|scrub|wetland|fell)$/.test(natural ?? '')
    ) {
        return 'grass';
    }
    return null;
}

/** Ways whose ring is an area (not a closed line such as a roundabout or a fence). */
function isArea(tags: Record<string, string>): boolean {
    if (tags.area === 'no') {
        return false;
    }
    return !!(tags.building || tags['building:part'] || areaOf(tags) || (tags.area === 'yes' && !tags.barrier));
}

/** The things of an Overpass answer (`out geom`, or `out body` with the nodes listed). */
export function fromOverpass(json: unknown, lat0: number, lon0: number): MapFeature[] {
    const elements = (json as { elements?: unknown[] } | null)?.elements;
    if (!Array.isArray(elements)) {
        throw new Error('no elements');
    }
    type El = {
        type: string;
        id: number;
        lat?: number;
        lon?: number;
        tags?: Record<string, string>;
        nodes?: number[];
        geometry?: ({ lat: number; lon: number } | null)[];
        members?: { type: string; ref: number; role: string; geometry?: ({ lat: number; lon: number } | null)[] }[];
    };
    const list = elements as El[];
    const nodes = new Map<number, Vec2>();
    for (const e of list) {
        if (e.type === 'node' && typeof e.lat === 'number' && typeof e.lon === 'number') {
            nodes.set(e.id, toMetres(e.lat, e.lon, lat0, lon0));
        }
    }
    const ways = new Map<number, Vec2[]>();
    const geom = (g: ({ lat: number; lon: number } | null)[] | undefined): Vec2[] =>
        (g ?? []).filter((q): q is { lat: number; lon: number } => !!q).map(q => toMetres(q.lat, q.lon, lat0, lon0));
    for (const e of list) {
        if (e.type === 'way') {
            const pts = e.geometry
                ? geom(e.geometry)
                : (e.nodes ?? []).map(id => nodes.get(id)).filter((q): q is Vec2 => !!q);
            ways.set(e.id, pts);
        }
    }
    const out: MapFeature[] = [];
    for (const e of list) {
        const tags = e.tags ?? {};
        if (!Object.keys(tags).length) {
            continue;
        }
        if (e.type === 'node') {
            const q = nodes.get(e.id);
            if (q) {
                out.push({ id: `n${e.id}`, tags, point: q });
            }
        } else if (e.type === 'way') {
            const pts = ways.get(e.id) ?? [];
            if (pts.length < 2) {
                continue;
            }
            const closed =
                pts.length >= 4 && e.nodes
                    ? e.nodes[0] === e.nodes[e.nodes.length - 1]
                    : pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
            if (closed && isArea(tags)) {
                out.push({ id: `w${e.id}`, tags, outer: [pts.slice(0, -1)] });
            } else {
                out.push({ id: `w${e.id}`, tags, line: pts });
            }
        } else if (e.type === 'relation' && (tags.type === 'multipolygon' || tags.type === 'building')) {
            const part = (role: string): Vec2[][] =>
                (e.members ?? [])
                    .filter(
                        m =>
                            m.type === 'way' &&
                            (role === 'outer' ? m.role === 'outer' || m.role === '' : m.role === role),
                    )
                    .map(m => (m.geometry ? geom(m.geometry) : (ways.get(m.ref) ?? [])))
                    .filter(p => p.length >= 2);
            const outer = stitchRings(part('outer'));
            if (outer.length) {
                out.push({ id: `r${e.id}`, tags, outer, inner: stitchRings(part('inner')) });
            }
        }
    }
    return out;
}

/** The things of an OSM XML file (a JOSM or openstreetmap.org export). */
export function fromOsmXml(xml: string, lat0: number, lon0: number): MapFeature[] {
    const attr = (s: string, name: string): string | undefined => {
        const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(s);
        return m ? unescapeXml(m[2] ?? m[3] ?? '') : undefined;
    };
    const tagsOf = (body: string): Record<string, string> => {
        const t: Record<string, string> = {};
        for (const m of body.matchAll(/<tag\b([^>]*)\/?>/g)) {
            const k = attr(m[1], 'k');
            const v = attr(m[1], 'v');
            if (k !== undefined && v !== undefined) {
                t[k] = v;
            }
        }
        return t;
    };
    const elements: unknown[] = [];
    for (const m of xml.matchAll(/<node\b([^>]*?)(\/>|>([\s\S]*?)<\/node>)/g)) {
        const id = Number(attr(m[1], 'id'));
        const lat = Number(attr(m[1], 'lat'));
        const lon = Number(attr(m[1], 'lon'));
        if (Number.isFinite(id) && Number.isFinite(lat) && Number.isFinite(lon)) {
            elements.push({ type: 'node', id, lat, lon, tags: m[3] ? tagsOf(m[3]) : {} });
        }
    }
    for (const m of xml.matchAll(/<way\b([^>]*?)>([\s\S]*?)<\/way>/g)) {
        const nodes = [...m[2].matchAll(/<nd\b([^>]*)\/?>/g)].map(n => Number(attr(n[1], 'ref')));
        elements.push({ type: 'way', id: Number(attr(m[1], 'id')), nodes, tags: tagsOf(m[2]) });
    }
    for (const m of xml.matchAll(/<relation\b([^>]*?)>([\s\S]*?)<\/relation>/g)) {
        const members = [...m[2].matchAll(/<member\b([^>]*)\/?>/g)].map(n => ({
            type: attr(n[1], 'type') ?? '',
            ref: Number(attr(n[1], 'ref')),
            role: attr(n[1], 'role') ?? '',
        }));
        elements.push({ type: 'relation', id: Number(attr(m[1], 'id')), members, tags: tagsOf(m[2]) });
    }
    return fromOverpass({ elements }, lat0, lon0);
}

function unescapeXml(s: string): string {
    return s
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
        .replace(/&amp;/g, '&');
}

/** The things of a GeoJSON file (its properties as the tags; an export of overpass turbo, for example). */
export function fromGeoJson(json: unknown, lat0: number, lon0: number): MapFeature[] {
    const features = (json as { features?: unknown[] } | null)?.features;
    if (!Array.isArray(features)) {
        throw new Error('no features');
    }
    const out: MapFeature[] = [];
    let n = 0;
    const pt = (c: unknown): Vec2 | null =>
        Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number'
            ? toMetres(c[1], c[0], lat0, lon0)
            : null;
    const line = (c: unknown): Vec2[] => (Array.isArray(c) ? c.map(pt).filter((q): q is Vec2 => !!q) : []);
    const ring = (c: unknown): Vec2[] => {
        const r = line(c);
        if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) {
            r.pop();
        }
        return r;
    };
    for (const f of features as {
        id?: string | number;
        properties?: Record<string, unknown>;
        geometry?: { type: string; coordinates: unknown } | null;
    }[]) {
        const props = f.properties ?? {};
        // overpass turbo puts the tags into `tags`, others flat
        const raw = (props.tags && typeof props.tags === 'object' ? props.tags : props) as Record<string, unknown>;
        const tags: Record<string, string> = {};
        for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'string' || typeof v === 'number') {
                tags[k] = String(v);
            }
        }
        const given = [f.id, props['@id'], props.id].find(v => typeof v === 'string' || typeof v === 'number');
        const id = (given === undefined ? `f${++n}` : String(given)).replace(
            /^(node|way|relation)\//,
            (_, t: string) => t[0],
        );
        const g = f.geometry;
        if (!g) {
            continue;
        }
        const c = g.coordinates as unknown[];
        if (g.type === 'Point') {
            const q = pt(c);
            if (q) {
                out.push({ id, tags, point: q });
            }
        } else if (g.type === 'LineString') {
            out.push({ id, tags, line: line(c) });
        } else if (g.type === 'MultiLineString') {
            c.forEach((l, i) => out.push({ id: `${id}.${i}`, tags, line: line(l) }));
        } else if (g.type === 'Polygon') {
            out.push({ id, tags, outer: [ring(c[0])], inner: c.slice(1).map(ring) });
        } else if (g.type === 'MultiPolygon') {
            for (const [i, poly] of (c as unknown[][]).entries()) {
                out.push({
                    id: c.length > 1 ? `${id}.${i}` : id,
                    tags,
                    outer: [ring(poly[0])],
                    inner: poly.slice(1).map(ring),
                });
            }
        }
    }
    return out;
}

/** How many things a section may hold: enough for a village, a cap for the middle of a city. */
const MAX_BUILDINGS = 1500;
const MAX_TREES = 1200;

/** The surroundings from the things of the map: what lies in the circle, cut to it, simplified, in 0.1 m. */
export function surroundingsOf(
    features: MapFeature[],
    o: { lat: number; lon: number; radius: number; source: 'osm' | 'file'; date: string },
): Surroundings {
    const r = o.radius;
    const buildings: SurBuilding[] = [];
    const roads: SurRoad[] = [];
    const areas: SurArea[] = [];
    const trees: Vec2[] = [];
    const conifers: number[] = [];
    for (const f of features) {
        const t = f.tags;
        if (f.point) {
            if (t.natural === 'tree' && Math.hypot(f.point[0], f.point[1]) <= r) {
                if (t.leaf_type === 'needleleaved') {
                    conifers.push(trees.length);
                }
                trees.push(f.point);
            }
            continue;
        }
        if (f.line) {
            if (t.natural === 'tree_row') {
                // a row of trees: one every 8 m along it
                let next = 0;
                for (let i = 1; i < f.line.length; i++) {
                    const [a, b] = [f.line[i - 1], f.line[i]];
                    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
                    let s = next;
                    for (; s <= l; s += 8) {
                        const k = l > 1e-9 ? s / l : 0;
                        const q: Vec2 = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
                        if (Math.hypot(q[0], q[1]) <= r) {
                            trees.push(q);
                        }
                    }
                    next = s - l;
                }
                continue;
            }
            const road = roadOf(t);
            if (!road) {
                continue;
            }
            for (const piece of clipLineToCircle(f.line, r)) {
                const s = simplify(piece, 0.15);
                if (s.length >= 2) {
                    roads.push({ p: flat(s), w: Math.round(road.w * 10) / 10, k: road.k });
                }
            }
            continue;
        }
        if (!f.outer?.length) {
            continue;
        }
        if (t.building || t['building:part']) {
            if (
                t.location === 'underground' ||
                t.building === 'no' ||
                Number(t.layer) < 0 ||
                (t['building:part'] && !t.building)
            ) {
                continue;
            }
            for (const [i, ring] of f.outer.entries()) {
                if (ring.length < 3 || Math.abs(signedArea(ring)) < 4) {
                    continue;
                }
                const c = centroidOf(ring);
                if (Math.hypot(c[0], c[1]) > r * 0.95) {
                    continue;
                }
                const outerRing = simplifyRing(ring, 0.05);
                const holes = (f.inner ?? [])
                    .filter(h => h.length >= 3 && insidePolygon(h[0], ring))
                    .map(h => flat(simplifyRing(h, 0.05)));
                const hgt = buildingHeights(t, outerRing);
                const b: SurBuilding = { id: f.outer.length > 1 ? `${f.id}.${i}` : f.id, p: flat(outerRing), h: hgt.h };
                if (hgt.roof > 0) {
                    b.roof = hgt.roof;
                }
                if (hgt.min > 0) {
                    b.min = hgt.min;
                }
                if (holes.length) {
                    b.holes = holes;
                }
                const color = colorOf(t['building:colour'] ?? t['building:color']);
                const roofColor = colorOf(t['roof:colour'] ?? t['roof:color']);
                if (color) {
                    b.color = color;
                }
                if (roofColor) {
                    b.roof_color = roofColor;
                }
                buildings.push(b);
            }
            continue;
        }
        const kind = areaOf(t);
        if (!kind) {
            continue;
        }
        for (const ring of f.outer) {
            const cut = clipToCircle(ring, r);
            if (cut.length < 3 || Math.abs(signedArea(cut)) < 2) {
                continue;
            }
            const holes = (f.inner ?? [])
                .filter(h => h.length >= 3 && insidePolygon(h[0], ring))
                .map(h => clipToCircle(h, r))
                .filter(h => h.length >= 3)
                .map(h => flat(simplifyRing(h, 0.2)));
            areas.push({ p: flat(simplifyRing(cut, 0.2)), k: kind, ...(holes.length ? { holes } : {}) });
        }
    }
    // the nearest first when there are too many
    const near = (p: number[]): number => Math.hypot(p[0], p[1]);
    buildings.sort((a, b) => near(a.p) - near(b.p));
    // painted in this order: large fields under small gardens, water last
    const order = (k: AreaKind): number => AREA_KINDS.indexOf(k);
    const size = (a: SurArea): number => Math.abs(signedArea(pairs(a.p)));
    areas.sort((a, b) => order(a.k) - order(b.k) || size(b) - size(a));
    roads.sort((a, b) => ROAD_KINDS.indexOf(a.k) - ROAD_KINDS.indexOf(b.k));
    const kept = trees.slice(0, MAX_TREES);
    return {
        lat: o.lat,
        lon: o.lon,
        radius: r,
        source: o.source,
        date: o.date,
        buildings: buildings.slice(0, MAX_BUILDINGS),
        roads,
        areas,
        trees: flat(kept),
        ...(conifers.some(i => i < kept.length) ? { conifers: conifers.filter(i => i < kept.length) } : {}),
    };
}

/** How much a section holds, for the editor's line. */
export function surroundingsCount(s: Surroundings): { buildings: number; roads: number; areas: number; trees: number } {
    return { buildings: s.buildings.length, roads: s.roads.length, areas: s.areas.length, trees: s.trees.length / 2 };
}

/** The building of the map that stands at a point of the map: inside it, else the nearest within 40 m. */
export function buildingAt(s: Surroundings, e: number, n: number): SurBuilding | null {
    let best: SurBuilding | null = null;
    let bestD = 40;
    for (const b of s.buildings) {
        const ring = pairs(b.p);
        if (insidePolygon([e, n], ring)) {
            return b;
        }
        const c = centroidOf(ring);
        const d = Math.hypot(c[0] - e, c[1] - n);
        if (d < bestD) {
            bestD = d;
            best = b;
        }
    }
    return best;
}

/** The middle of the plan's rooms (weighted by their areas), and all their points. */
export function planMiddle(rooms: Vec2[][]): { c: Vec2; points: Vec2[] } | null {
    let a = 0;
    let cx = 0;
    let cz = 0;
    const points: Vec2[] = [];
    for (const r of rooms) {
        if (r.length < 3) {
            continue;
        }
        const ar = Math.abs(signedArea(r));
        const c = centroidOf(r);
        a += ar;
        cx += c[0] * ar;
        cz += c[1] * ar;
        points.push(...r);
    }
    return a > 0 ? { c: [cx / a, cz / a], points } : null;
}

/** The shift that lays a building of the map onto the plan: its middle on the middle of the plan's rooms. */
export function alignShift(b: SurBuilding, rooms: Vec2[][], north: number): { dx: number; dz: number } | null {
    const plan = planMiddle(rooms);
    if (!plan) {
        return null;
    }
    const [e, n] = centroidOf(pairs(b.p));
    const [x, z] = mapToPlan(e, n, north);
    return { dx: Math.round((plan.c[0] - x) * 10) / 10, dz: Math.round((plan.c[1] - z) * 10) / 10 };
}

/**
 * The north that turns a building of the map parallel to the plan's walls: of the four that do, the one nearest the
 * north set (the plan alone cannot tell front from side).
 */
export function alignNorth(b: SurBuilding, rooms: Vec2[][], north: number): number | null {
    const plan = planMiddle(rooms);
    const ring = pairs(b.p);
    if (!plan || ring.length < 3) {
        return null;
    }
    const pm = orientedBox(ring);
    const pp = orientedBox(convexHull(plan.points));
    const phiMap = Math.atan2(pm.u[1], pm.u[0]) / RAD;
    const phiPlan = Math.atan2(pp.u[1], pp.u[0]) / RAD;
    const base = phiPlan + phiMap;
    let best = north;
    let bestD = Infinity;
    for (let k = -4; k <= 4; k++) {
        const cand = (((base + k * 90) % 360) + 360) % 360;
        const d = Math.abs(((cand - north + 540) % 360) - 180);
        if (d < bestD) {
            bestD = d;
            best = cand;
        }
    }
    return Math.round(best * 10) / 10;
}

/** Convex hull (monotone chain). */
export function convexHull(points: Vec2[]): Vec2[] {
    const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) {
        return p;
    }
    const cross = (o: Vec2, a: Vec2, b: Vec2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower: Vec2[] = [];
    for (const q of p) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) {
            lower.pop();
        }
        lower.push(q);
    }
    const upper: Vec2[] = [];
    for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) {
            upper.pop();
        }
        upper.push(q);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
}

/** Buildings of the map that stand on the plan (the house itself, a garage drawn as a plan of its own): not drawn. */
export function onPlan(b: SurBuilding, rooms: Vec2[][], north: number, dx: number, dz: number): boolean {
    const ring = pairs(b.p).map(([e, n]) => mapToPlan(e, n, north, dx, dz));
    const c = centroidOf(ring);
    for (const r of rooms) {
        if (r.length < 3) {
            continue;
        }
        if (insidePolygon(c, r) || insidePolygon(centroidOf(r), ring)) {
            return true;
        }
    }
    return false;
}

/** A small random generator from a seed: the same wood has its trees at the same places every time. */
export function seeded(seed: number): () => number {
    let h = (seed | 0) ^ 0x9e3779b9;
    return () => {
        h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
        h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
        h ^= h >>> 15;
        return (h >>> 0) / 4294967296;
    };
}

/** Trees in a wood: one about every `spacing` metres, shaken a little, not in its holes. */
export function woodTrees(a: SurArea, spacing = 7): Vec2[] {
    const ring = pairs(a.p);
    const holes = (a.holes ?? []).map(pairs);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y] of ring) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
    }
    const out: Vec2[] = [];
    for (let x = Math.ceil(x0 / spacing) * spacing; x <= x1; x += spacing) {
        for (let y = Math.ceil(y0 / spacing) * spacing; y <= y1; y += spacing) {
            const rnd = seeded(Math.round(x * 73856093) ^ Math.round(y * 19349663));
            const q: Vec2 = [x + (rnd() - 0.5) * spacing * 0.7, y + (rnd() - 0.5) * spacing * 0.7];
            if (insidePolygon(q, ring) && !holes.some(h => insidePolygon(q, h))) {
                out.push(q);
            }
        }
    }
    return out;
}

/** The Overpass query for a section: buildings, roads, railways, streams, areas and trees in the square around a point. */
export function overpassQuery(lat: number, lon: number, radius: number): string {
    // a box is far cheaper for the server than `around`; what lies outside the circle is cut off afterwards
    const sw = toLatLon(-radius, -radius, lat, lon);
    const ne = toLatLon(radius, radius, lat, lon);
    const box = [sw.lat, sw.lon, ne.lat, ne.lon].map(v => v.toFixed(7)).join(',');
    return [
        `[out:json][timeout:60][bbox:${box}];`,
        '(',
        '  way["building"];',
        '  relation["building"]["type"="multipolygon"];',
        '  way["highway"];',
        '  way["railway"];',
        '  way["waterway"];',
        '  way["landuse"];',
        '  relation["landuse"]["type"="multipolygon"];',
        '  way["natural"];',
        '  relation["natural"]["type"="multipolygon"];',
        '  way["leisure"];',
        '  relation["leisure"]["type"="multipolygon"];',
        '  way["amenity"~"^(parking|marketplace)$"];',
        '  way["water"];',
        '  relation["water"];',
        '  way["place"="square"];',
        '  way["area:highway"];',
        '  node["natural"="tree"];',
        ');',
        'out geom qt;',
    ].join('\n');
}

/** Reads a file of map data by its content: OSM XML, an Overpass answer or GeoJSON. */
export function featuresFromFile(text: string, lat0: number, lon0: number): MapFeature[] {
    const s = text.trimStart();
    if (s.startsWith('<')) {
        return fromOsmXml(s, lat0, lon0);
    }
    const json = JSON.parse(s) as { elements?: unknown; type?: unknown };
    if (Array.isArray(json.elements)) {
        return fromOverpass(json, lat0, lon0);
    }
    return fromGeoJson(json, lat0, lon0);
}
