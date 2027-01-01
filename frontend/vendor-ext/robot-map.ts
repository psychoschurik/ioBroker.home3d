// A robot vacuum's own map laid over the floor plan (#20; Roborock and Dreame): the robot reports its position in the
// coordinates of its map, the plan has its own. The editor aligns the two once (`robot_map` of the dock: move, turn, size,
// mirrored), by the shape of the rooms or by hand; the process converts every position from then on and writes it to a
// state of its own, which the page reads (`hass.home3d_robots`). Pure and shared by the process, the bridge and the editor.

type Vec2 = [number, number];

/** How the map lies in the plan: the dock's field `robot_map`. */
export interface RobotMap {
    /** The datapoint with the robot's map (Roborock: `roborock.0.Devices.<duid>.map.mapData`, Dreame: `dreame.0.<did>.map.mergedCloud`). */
    source: string;
    /** Which of the robot's maps (floors) was aligned; null: whichever it shows (always for a Dreame, see `DREAME_HEADER`). */
    map: number | null;
    /** Degrees the map is turned by in the plan. */
    rot: number;
    /** 1: a metre of the map is a metre of the plan. */
    scale: number;
    /** The map's y axis points up (as on paper), the plan's z axis down: mirrored. */
    mirror: boolean;
    /** Where the map's origin lies in the plan (m). */
    dx: number;
    dz: number;
}

/**
 * The kinds of maps known: Roborock's V1 robots (most of them, e.g. the Qrevo series: millimetres, a raster of 5 cm)
 * and its B01/Q10 robots (metres, a raster in the header); both in the state `map.mapData` as JSON, y pointing up.
 * And Dreame's (adapter dreame, state `map.mergedCloud`, with "Get Map" on): a deflated package in base64, see `packedMap`.
 */
export type MapKind = 'v1' | 'b01' | 'dreame';

/** A robot's map as the alignment needs it, in metres of the map. */
export interface MapGrid {
    kind: MapKind;
    /** The side of a cell (m). */
    cell: number;
    /** The middles of the cells the robot can drive on. */
    floor: Vec2[];
    /** The middles of walls and obstacles. */
    walls: Vec2[];
    /** Where the robot is and which way it looks (degrees, 0 = the map's x axis, counter-clockwise with y up). */
    robot: { x: number; y: number; angle: number | null } | null;
    charger: Vec2 | null;
}

/** What the robot reports, in metres of its map; `map`: which of its maps it is on (null: unknown). */
export interface MapPosition {
    kind: MapKind;
    x: number;
    y: number;
    angle: number | null;
    map: number | null;
}

/** The value of the state the process writes: as `robot_position` reads it (robot-position.ts), with the direction. */
export interface PlanPositionValue {
    x: number;
    z: number;
    y: number;
    reference: string;
    /** Degrees, 0 = x, 90 = z of the plan; null: unknown. */
    angle: number | null;
}

const DEG = Math.PI / 180;
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** V1 counts in millimetres. */
const MM = 1000;
/** V1: a cell of the raster is 50 mm. */
const V1_CELL = 0.05;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);

/** The map's JSON (the state's value), read; null when it is none. */
function parse(value: unknown): Json | null {
    if (typeof value === 'string') {
        if (!value.trim().startsWith('{')) {
            return null;
        }
        return obj(JSON.parse(value));
    }
    return obj(value);
}

/** The kind of a map: V1 has the blocks `IMAGE` or `ROBOT_POSITION`, B01/Q10 a `header` and `robotPos` or `mapGrid`. */
function kindOf(m: Json): MapKind | null {
    if ('IMAGE' in m || 'ROBOT_POSITION' in m || 'CHARGER_LOCATION' in m) {
        return 'v1';
    }
    if ('header' in m && ('robotPos' in m || 'mapGrid' in m)) {
        return 'b01';
    }
    return null;
}

/** V1: `{position: [x, y] (mm), angle (degrees)}`; B01: `{x, y (m), phi (degrees)}`. */
function poseOf(kind: MapKind, v: unknown): { x: number; y: number; angle: number | null } | null {
    const p = obj(v);
    if (!p) {
        return null;
    }
    if (kind === 'v1') {
        const xy = p.position;
        if (!Array.isArray(xy) || !isNumber(xy[0]) || !isNumber(xy[1])) {
            return null;
        }
        return { x: xy[0] / MM, y: xy[1] / MM, angle: isNumber(p.angle) ? p.angle : null };
    }
    return isNumber(p.x) && isNumber(p.y) ? { x: p.x, y: p.y, angle: isNumber(p.phi) ? p.phi : null } : null;
}

// ---- Dreame ----
/**
 * Dreame's package, inflated: a header of 27 bytes (Int16, little endian: an ID; the robot's x, y and direction;
 * the charger's x, y and direction; the side of a cell, the raster's width and height, its origin x and y; millimetres
 * and degrees, y pointing up, 32767: unknown), then a byte per cell, row 0 at the lowest y (0 outside, 255 and 251 walls,
 * 252 unknown, any other floor or the ID of a room), then JSON with the rooms, furniture and the path.
 * The ID is not the floor: it is another one with every cleaning, while the coordinates stay those of the robot's saved
 * map. Nothing in the package says which saved map that is, so a Dreame's position counts on whichever map it is.
 */
const DREAME_HEADER = 27;
const UNKNOWN = 32767;

const toBytes = (base64: string): Uint8Array => Uint8Array.from(atob(base64), c => c.charCodeAt(0));

/**
 * The deflated package of a Dreame map (the state's value `{"mapstr": [{"map": "<base64>"}]}`), null for any other
 * value. Inflating it is the caller's (zlib in the process, DecompressionStream in the browser); `mapPosition` and
 * `readMapGrid` then read the inflated bytes. Throws for a value that looks like one and cannot be read.
 */
export function packedMap(value: unknown): Uint8Array | null {
    const m = typeof value === 'string' && value.includes('"mapstr"') ? parse(value) : obj(value);
    const list = m?.mapstr;
    if (!Array.isArray(list)) {
        return null;
    }
    const raw = obj(list[0])?.map;
    if (typeof raw !== 'string' || !raw) {
        return null;
    }
    // some robots add fields after a comma (the adapter cuts them since 0.4.3)
    const comma = raw.indexOf(',');
    return toBytes(comma > 100 && /^[A-Za-z0-9+/=_-]+$/.test(raw.slice(0, comma)) ? raw.slice(0, comma) : raw);
}

/** The header of an inflated Dreame package; null when it is too short to be one. */
function dreameHeader(b: Uint8Array): {
    robot: { x: number; y: number; angle: number | null } | null;
    charger: Vec2 | null;
    cell: number;
    width: number;
    height: number;
    x0: number;
    y0: number;
} | null {
    if (b.byteLength < DREAME_HEADER) {
        return null;
    }
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const at = (i: number): number => v.getInt16(i, true);
    const known = (x: number, y: number): boolean => Math.abs(x) !== UNKNOWN && Math.abs(y) !== UNKNOWN;
    const angle = at(9);
    return {
        robot: known(at(5), at(7))
            ? { x: at(5) / MM, y: at(7) / MM, angle: Math.abs(angle) === UNKNOWN ? null : angle }
            : null,
        charger: known(at(11), at(13)) ? [at(11) / MM, at(13) / MM] : null,
        cell: at(17) / MM,
        width: at(19),
        height: at(21),
        x0: at(23) / MM,
        y0: at(25) / MM,
    };
}

/** Dreame's raster: walls, floor (a room's ID, new or plain floor, cleaned or not), nothing (outside, unknown). */
function dreameCell(v: number): 'floor' | 'wall' | null {
    if (v === 255 || v === 251) {
        return 'wall';
    }
    return v === 0 || v === 252 ? null : 'floor';
}

function readDreame(b: Uint8Array): MapGrid | null {
    const h = dreameHeader(b);
    if (!h || h.cell <= 0 || h.width <= 0 || h.height <= 0 || b.byteLength < DREAME_HEADER + h.width * h.height) {
        return null;
    }
    const floor: Vec2[] = [];
    const walls: Vec2[] = [];
    for (let i = 0; i < h.width * h.height; i++) {
        const kind = dreameCell(b[DREAME_HEADER + i]);
        if (kind) {
            // the middle of the cell: column i % width, row floor(i / width) from the origin
            (kind === 'wall' ? walls : floor).push([
                h.x0 + ((i % h.width) + 0.5) * h.cell,
                h.y0 + (Math.floor(i / h.width) + 0.5) * h.cell,
            ]);
        }
    }
    return { kind: 'dreame', cell: h.cell, floor, walls, robot: h.robot, charger: h.charger };
}

/**
 * Where the robot is by its map (the state's value, or Dreame's inflated package); null without a position. Throws for
 * JSON that cannot be read.
 */
export function mapPosition(value: unknown): MapPosition | null {
    if (value instanceof Uint8Array) {
        const h = dreameHeader(value);
        return h?.robot ? { kind: 'dreame', ...h.robot, map: null } : null;
    }
    const m = parse(value);
    const kind = m && kindOf(m);
    if (!m || !kind) {
        return null;
    }
    const pose = poseOf(kind, kind === 'v1' ? m.ROBOT_POSITION : m.robotPos);
    return pose ? { kind, ...pose, map: null } : null;
}

/** The state that says which of its maps (floors) a robot is on now; null where none is known (Dreame). */
export function mapIndexId(source: string, kind: MapKind): string | null {
    if (kind === 'dreame') {
        return null;
    }
    const device = source.replace(/\.map\.mapData$/, '');
    return `${device}.deviceStatus.${kind === 'v1' ? 'map_status' : 'current_map_id'}`;
}

/** Which map the robot is on by that state: V1 `map_status >> 2` (250 and more: it is still finding out), B01 the ID. */
export function mapIndexOf(kind: MapKind, value: unknown): number | null {
    const n = typeof value === 'string' && value.trim() ? Number(value) : value;
    if (!isNumber(n)) {
        return null;
    }
    if (kind === 'v1') {
        return n >= 0 && n < 250 ? n >> 2 : null;
    }
    return n;
}

/**
 * The robot's whole map for the alignment in the editor (the state's value, or Dreame's inflated package); null when it
 * is none. Throws for JSON that cannot be read.
 */
export function readMapGrid(value: unknown): MapGrid | null {
    if (value instanceof Uint8Array) {
        return readDreame(value);
    }
    const m = parse(value);
    const kind = m && kindOf(m);
    if (!m || !kind) {
        return null;
    }
    const floor: Vec2[] = [];
    const walls: Vec2[] = [];
    if (kind === 'v1') {
        const image = obj(m.IMAGE);
        const at = obj(image?.position);
        const size = obj(image?.dimensions);
        const pixels = obj(image?.pixels);
        const width = size?.width;
        const left = at?.left;
        const top = at?.top;
        if (!image || !isNumber(left) || !isNumber(top) || !isNumber(width) || width <= 0) {
            return null;
        }
        // cell i: column i % width, row floor(i / width) from the lowest y; its middle at (column + left) · 50 mm
        const put = (list: unknown, out: Vec2[]): void => {
            if (Array.isArray(list)) {
                for (const i of list) {
                    if (isNumber(i)) {
                        out.push([((i % width) + left) * V1_CELL, (Math.floor(i / width) + top) * V1_CELL]);
                    }
                }
            }
        };
        put(pixels?.floor, floor);
        put(pixels?.obstacle, walls);
        return {
            kind,
            cell: V1_CELL,
            floor,
            walls,
            robot: poseOf(kind, m.ROBOT_POSITION),
            charger: ((p): Vec2 | null => (p ? [p.x, p.y] : null))(poseOf(kind, m.CHARGER_LOCATION)),
        };
    }
    const header = obj(m.header);
    const res = isNumber(header?.resolution) && header.resolution > 0 ? header.resolution : 0.05;
    const width = header?.sizeX;
    const minX = header?.minX;
    const minY = header?.minY;
    if (!isNumber(width) || width <= 0 || !isNumber(minX) || !isNumber(minY)) {
        return null;
    }
    // the raster as Node writes a Buffer to JSON ({"type": "Buffer", "data": […]}) or as a plain list;
    // row 0 at the lowest y; 0 nothing, 128 and more a wall, anything else floor (1, 127 or a room's ID)
    const grid = obj(m.mapGrid)?.data ?? m.mapGrid;
    if (Array.isArray(grid)) {
        grid.forEach((v, i) => {
            if (isNumber(v) && v > 0) {
                (v >= 128 ? walls : floor).push([minX + (i % width) * res, minY + Math.floor(i / width) * res]);
            }
        });
    }
    return {
        kind,
        cell: res,
        floor,
        walls,
        robot: poseOf(kind, m.robotPos),
        charger: ((p): Vec2 | null => (p ? [p.x, p.y] : null))(poseOf(kind, m.chargerPos)),
    };
}

const DREAME_SOURCE = /^dreame\.\d+\.[^.]+\.map\.mergedCloud$/;

/** Map sources whose format is known: Roborock's `map.mapData`, Dreame's `map.mergedCloud`. */
export function isMapSource(id: unknown): id is string {
    return (
        typeof id === 'string' && (/^roborock\.\d+\.Devices\.[^.]+\.map\.mapData$/.test(id) || DREAME_SOURCE.test(id))
    );
}

/**
 * The map datapoint of a robot from one of its datapoints (`roborock.0.Devices.<duid>.…`, `dreame.0.<did>.…`); null for
 * others.
 */
export function mapSourceOf(datapoint: string | null | undefined): string | null {
    const id = datapoint ?? '';
    const roborock = /^(roborock\.\d+\.Devices\.[^.]+)\./.exec(id);
    if (roborock) {
        return `${roborock[1]}.map.mapData`;
    }
    const dreame = /^(dreame\.\d+)\.([^.]+)\./.exec(id);
    return dreame && dreame[2] !== 'info' ? `${dreame[1]}.${dreame[2]}.map.mergedCloud` : null;
}

/** The dock's `robot_map`, checked; null when it is none. */
export function readRobotMap(v: unknown): RobotMap | null {
    const r = v as Partial<RobotMap> | null;
    if (!r || typeof r !== 'object' || !isMapSource(r.source)) {
        return null;
    }
    if (![r.rot, r.scale, r.dx, r.dz].every(isNumber) || !(r.scale! > 0)) {
        return null;
    }
    return {
        source: r.source,
        // up to 0.32.0 a Dreame's alignment kept the ID of the cleaning it was made with
        map: isNumber(r.map) && !DREAME_SOURCE.test(r.source) ? r.map : null,
        rot: r.rot!,
        scale: r.scale!,
        mirror: !!r.mirror,
        dx: r.dx!,
        dz: r.dz!,
    };
}

/** A point of the map in the plan. */
export function toPlan(
    p: readonly [number, number],
    a: Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>,
): Vec2 {
    const u = p[0] * a.scale;
    const v = (a.mirror ? -p[1] : p[1]) * a.scale;
    const c = Math.cos(a.rot * DEG);
    const s = Math.sin(a.rot * DEG);
    return [u * c - v * s + a.dx, u * s + v * c + a.dz];
}

/** A point of the plan in the map (the other way round). */
export function toMap(p: readonly [number, number], a: Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>): Vec2 {
    const x = p[0] - a.dx;
    const z = p[1] - a.dz;
    const c = Math.cos(a.rot * DEG);
    const s = Math.sin(a.rot * DEG);
    const u = (x * c + z * s) / a.scale;
    const v = (-x * s + z * c) / a.scale;
    return [u, a.mirror ? -v : v];
}

/** A direction of the map (degrees, 0 = its x axis) in the plan (degrees, 0 = x, 90 = z). */
export function angleToPlan(angle: number, a: Pick<RobotMap, 'rot' | 'mirror'>): number {
    const v = a.mirror ? -angle : angle;
    const out = (((v + a.rot) % 360) + 360) % 360;
    return Math.round(out * 10) / 10;
}

/** What the process writes for a position, or null when it is not on the aligned map. */
export function planValue(
    pos: MapPosition | null,
    a: RobotMap,
    place: { reference: string; y: number },
): PlanPositionValue | null {
    if (!pos || (a.map !== null && pos.map !== null && pos.map !== a.map)) {
        return null;
    }
    const [x, z] = toPlan([pos.x, pos.y], a);
    const mm = (n: number): number => Math.round(n * 1000) / 1000;
    return {
        x: mm(x),
        z: mm(z),
        y: place.y,
        reference: place.reference,
        angle: pos.angle === null ? null : angleToPlan(pos.angle, a),
    };
}

/** The ID part of a plan's or a furniture's ID (ioBroker IDs take letters, digits, `_` and `-`). */
export const idPart = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, '_');

/** Where below `home3d.0.robots.<project>` the position of a robot (its dock) is written. */
export const robotKey = (plan: string, furniture: string): string => `${idPart(plan)}.${idPart(furniture)}`;

/** The folder of the robots' positions below the instance. */
export const ROBOTS = 'robots';

// ---- the alignment by the shape of the rooms ----

/** How well the map covers the rooms (0..1, the share of the area they have in common) and where it lies. */
export interface Fit {
    map: Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>;
    score: number;
}

/** A grid of the rooms: whether a point of the plan lies in one, by cells of `cell` metres. */
class Mask {
    readonly cells: Uint8Array;
    readonly count: number;
    constructor(
        rooms: readonly (readonly Vec2[])[],
        readonly x0: number,
        readonly z0: number,
        readonly w: number,
        readonly h: number,
        readonly cell: number,
    ) {
        this.cells = new Uint8Array(w * h);
        let count = 0;
        for (const room of rooms) {
            let rx0 = Infinity;
            let rx1 = -Infinity;
            let rz0 = Infinity;
            let rz1 = -Infinity;
            for (const [x, z] of room) {
                rx0 = Math.min(rx0, x);
                rx1 = Math.max(rx1, x);
                rz0 = Math.min(rz0, z);
                rz1 = Math.max(rz1, z);
            }
            const i0 = Math.max(0, Math.floor((rx0 - x0) / cell));
            const i1 = Math.min(w - 1, Math.ceil((rx1 - x0) / cell));
            const j0 = Math.max(0, Math.floor((rz0 - z0) / cell));
            const j1 = Math.min(h - 1, Math.ceil((rz1 - z0) / cell));
            for (let j = j0; j <= j1; j++) {
                for (let i = i0; i <= i1; i++) {
                    const k = j * w + i;
                    if (!this.cells[k] && inside([x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell], room)) {
                        this.cells[k] = 1;
                        count++;
                    }
                }
            }
        }
        this.count = count;
    }
    at(x: number, z: number): number {
        const i = Math.floor((x - this.x0) / this.cell);
        const j = Math.floor((z - this.z0) / this.cell);
        return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.cells[j * this.w + i];
    }
}

function inside(p: Vec2, points: readonly Vec2[]): boolean {
    let ok = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, zi] = points[i];
        const [xj, zj] = points[j];
        if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) {
            ok = !ok;
        }
    }
    return ok;
}

/** The map's floor in cells of `cell` metres (each counted once), at most `max` of them (every n-th). */
function cellsOf(points: readonly Vec2[], cell: number, max: number): { pts: Vec2[]; weight: number } {
    const seen = new Set<string>();
    const out: Vec2[] = [];
    for (const [x, y] of points) {
        const i = Math.floor(x / cell);
        const j = Math.floor(y / cell);
        const key = `${i},${j}`;
        if (!seen.has(key)) {
            seen.add(key);
            out.push([(i + 0.5) * cell, (j + 0.5) * cell]);
        }
    }
    const step = Math.max(1, Math.ceil(out.length / max));
    return { pts: step === 1 ? out : out.filter((_, i) => i % step === 0), weight: step };
}

/** The walls' main direction (degrees in 0..90) as the boundary of the floor shows it. */
function mainDirection(points: readonly Vec2[], cell: number): number {
    const set = new Set(points.map(([x, y]) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`));
    const edge = points.filter(([x, y]) => {
        const i = Math.floor(x / cell);
        const j = Math.floor(y / cell);
        return (
            !set.has(`${i + 1},${j}`) ||
            !set.has(`${i - 1},${j}`) ||
            !set.has(`${i},${j + 1}`) ||
            !set.has(`${i},${j - 1}`)
        );
    });
    let best = 0;
    let bestScore = -1;
    for (let a = 0; a < 90; a += 0.5) {
        const c = Math.cos(a * DEG);
        const s = Math.sin(a * DEG);
        const hx = new Map<number, number>();
        const hy = new Map<number, number>();
        for (const [x, y] of edge) {
            const u = Math.round((x * c + y * s) / cell);
            const v = Math.round((-x * s + y * c) / cell);
            hx.set(u, (hx.get(u) ?? 0) + 1);
            hy.set(v, (hy.get(v) ?? 0) + 1);
        }
        let score = 0;
        for (const n of hx.values()) {
            score += n * n;
        }
        for (const n of hy.values()) {
            score += n * n;
        }
        if (score > bestScore) {
            bestScore = score;
            best = a;
        }
    }
    return best;
}

/** The rooms' main direction (degrees in 0..90): their edges weighted by length. */
function roomDirection(rooms: readonly (readonly Vec2[])[]): number {
    let sx = 0;
    let sy = 0;
    for (const room of rooms) {
        for (let i = 0; i < room.length; i++) {
            const [x0, z0] = room[i];
            const [x1, z1] = room[(i + 1) % room.length];
            const len = Math.hypot(x1 - x0, z1 - z0);
            const a = Math.atan2(z1 - z0, x1 - x0) * 4;
            sx += Math.cos(a) * len;
            sy += Math.sin(a) * len;
        }
    }
    const a = Math.atan2(sy, sx) / 4 / DEG;
    return ((a % 90) + 90) % 90;
}

/** How far `autoAlign` looks for the map's size: this many per cent smaller and larger than the given one. */
export const SIZE_SEARCH = 8;
/** So many cells of walls (5 cm each) the map needs for them to decide. */
const MIN_WALLS = 80;
/** So many places the walls choose from, the best ones by the area. */
const CANDIDATES = 8;
/** What a metre between charger and dock adds to the walls' misfit. */
const HINT = 0.03;
/** Interior walls as the plan's settings have them by default (m). */
export const INNER_WALL = 0.12;
/** The faces of the walls are looked for this far from a cell of the map (m). */
const REACH = 0.3;
/** The directions a wall's face is told apart by: every 45°. */
const SIDES = 8;

/**
 * How far it is from a point of the plan to the nearest wall face that looks a given way (in cells of 2.5 cm, up to
 * `REACH`). Rooms are drawn to the middle of an interior wall, the robot sees its face: half the wall's thickness
 * further in; an outer wall grows outwards, its face is the room's edge.
 */
class Faces {
    static readonly CELL = 0.025;
    private readonly far: Float32Array[];
    private readonly x0: number;
    private readonly z0: number;
    private readonly w: number;
    private readonly h: number;
    constructor(rooms: readonly (readonly Vec2[])[], inner: number) {
        const all = rooms.flat();
        this.x0 = Math.min(...all.map(p => p[0])) - 1;
        this.z0 = Math.min(...all.map(p => p[1])) - 1;
        this.w = Math.ceil((Math.max(...all.map(p => p[0])) + 1 - this.x0) / Faces.CELL);
        this.h = Math.ceil((Math.max(...all.map(p => p[1])) + 1 - this.z0) / Faces.CELL);
        this.far = Array.from({ length: SIDES }, () => new Float32Array(this.w * this.h).fill(REACH));
        const step = Faces.CELL;
        for (const room of rooms) {
            for (let i = 0; i < room.length; i++) {
                const [ax, az] = room[i];
                const [bx, bz] = room[(i + 1) % room.length];
                const len = Math.hypot(bx - ax, bz - az);
                if (len < step) {
                    continue;
                }
                // the way the face looks: into its room
                let nx = -(bz - az) / len;
                let nz = (bx - ax) / len;
                if (!inside([(ax + bx) / 2 + nx * 0.01, (az + bz) / 2 + nz * 0.01], room)) {
                    nx = -nx;
                    nz = -nz;
                }
                // a cell's own direction is rough: a face counts for the sides up to 45° beside it as well
                const sides = Array.from({ length: SIDES }, (_, k) => k).filter(
                    k => nx * Math.cos((k * Math.PI) / 4) + nz * Math.sin((k * Math.PI) / 4) > 0.7,
                );
                const n = Math.ceil(len / step);
                for (let k = 0; k <= n; k++) {
                    const x = ax + ((bx - ax) * k) / n;
                    const z = az + ((bz - az) * k) / n;
                    const shared = rooms.some(r => r !== room && inside([x - nx * 0.05, z - nz * 0.05], r));
                    const off = shared ? inner / 2 : 0;
                    this.mark(x + nx * off, z + nz * off, sides);
                }
            }
        }
    }
    private mark(x: number, z: number, sides: readonly number[]): void {
        const cell = Faces.CELL;
        const r = Math.round(REACH / cell);
        const ci = Math.round((x - this.x0) / cell);
        const cj = Math.round((z - this.z0) / cell);
        for (let j = Math.max(0, cj - r); j <= Math.min(this.h - 1, cj + r); j++) {
            for (let i = Math.max(0, ci - r); i <= Math.min(this.w - 1, ci + r); i++) {
                const a = this.x0 + i * cell - x;
                const b = this.z0 + j * cell - z;
                const d = Math.sqrt(a * a + b * b);
                for (const side of sides) {
                    const far = this.far[side];
                    if (d < far[j * this.w + i]) {
                        far[j * this.w + i] = d;
                    }
                }
            }
        }
    }
    /** `to`: the way the face looks (degrees in the plan, 0 = x, 90 = z). */
    at(x: number, z: number, to: number): number {
        const i = Math.round((x - this.x0) / Faces.CELL);
        const j = Math.round((z - this.z0) / Faces.CELL);
        if (i < 0 || j < 0 || i >= this.w || j >= this.h) {
            return REACH;
        }
        return this.far[((Math.round(to / 45) % SIDES) + SIDES) % SIDES][j * this.w + i];
    }
}

/** A cell of the map's walls and the way to the floor beside it (degrees, as the map counts them). */
interface WallCell {
    p: Vec2;
    to: number;
}

/** The cells of the map's walls next to its floor; those with floor all around are left out. */
function wallCells(grid: Pick<MapGrid, 'floor' | 'walls' | 'cell'>): WallCell[] {
    const key = (i: number, j: number): string => `${i},${j}`;
    const at = (p: Vec2): [number, number] => [
        Math.floor(p[0] / grid.cell + 1e-6),
        Math.floor(p[1] / grid.cell + 1e-6),
    ];
    const floor = new Set(grid.floor.map(p => key(...at(p))));
    const out: WallCell[] = [];
    for (const p of grid.walls) {
        const [i, j] = at(p);
        let x = 0;
        let y = 0;
        let count = 0;
        let beside = false;
        for (let a = -3; a <= 3; a++) {
            for (let b = -3; b <= 3; b++) {
                if ((a || b) && floor.has(key(i + a, j + b))) {
                    const d = Math.hypot(a, b);
                    x += a / d;
                    y += b / d;
                    count++;
                    beside ||= d < 1.5;
                }
            }
        }
        if (beside && Math.hypot(x, y) > 0.3 * count) {
            out.push({ p, to: Math.atan2(y, x) / DEG });
        }
    }
    return out;
}

/** At most `max` of a list, evenly taken from all of it. */
function thinned<T>(list: readonly T[], max: number): readonly T[] {
    const step = Math.max(1, Math.ceil(list.length / max));
    return step === 1 ? list : list.filter((_, i) => i % step === 0);
}

/** How a map lies, by where its walls' middle stands: turning and sizing it then leaves it in its place. */
interface Pose {
    rot: number;
    scale: number;
    x: number;
    z: number;
}

/** How badly the map's walls fit the faces of the plan's (0: all on them, 1: none near one). */
type Misfit = (pose: Pose) => number;

/**
 * The pose around `start` with the smallest misfit: one value after the other, first in steps of `move` metres (with
 * 8 cm go 0.8° and 1 % of the size), halved `halve` times.
 */
function settle(start: Pose, misfit: Misfit, sizes: [number, number], move: number, halve: number): Pose {
    let pose = start;
    let best = misfit(pose);
    let turn = move * 10;
    let size = move / 8;
    for (let n = 0; n < halve;) {
        let better = false;
        for (const d of [
            { rot: turn },
            { rot: -turn },
            { x: move },
            { x: -move },
            { z: move },
            { z: -move },
            { scale: size },
            { scale: -size },
        ] as Partial<Pose>[]) {
            const next: Pose = {
                rot: pose.rot + (d.rot ?? 0),
                scale: Math.min(sizes[1], Math.max(sizes[0], pose.scale + (d.scale ?? 0))),
                x: pose.x + (d.x ?? 0),
                z: pose.z + (d.z ?? 0),
            };
            const m = misfit(next);
            if (m < best - 1e-7) {
                best = m;
                pose = next;
                better = true;
            }
        }
        if (!better) {
            turn /= 2;
            size /= 2;
            move /= 2;
            n++;
        }
    }
    return pose;
}

/** A place the map may lie at by its area (`value`: how good), one of four ways round; `x`, `z`: its middle in the plan. */
interface Place {
    value: number;
    rot: number;
    way: number;
    dx: number;
    dz: number;
    x: number;
    z: number;
}

/** The map laid so that its walls lie on the faces of the plan's, from the best of `places` on; null: too few walls in it. */
function byWalls(
    grid: Pick<MapGrid, 'floor' | 'cell'> & Partial<Pick<MapGrid, 'walls'>>,
    rooms: readonly (readonly Vec2[])[],
    given: Pick<RobotMap, 'mirror' | 'scale'>,
    places: readonly Place[],
    hint: { from: Vec2; to: Vec2 } | undefined,
    inner: number,
): Fit['map'] | null {
    const cells = wallCells({ floor: grid.floor, walls: grid.walls ?? [], cell: grid.cell });
    if (cells.length < MIN_WALLS) {
        return null;
    }
    const chosen: Place[] = [];
    for (const p of [...places].sort((a, b) => b.value - a.value)) {
        if (chosen.length >= CANDIDATES) {
            break;
        }
        if (!chosen.some(c => c.way === p.way && Math.hypot(c.x - p.x, c.z - p.z) < 0.9)) {
            chosen.push(p);
        }
    }
    const faces = new Faces(rooms, inner);
    const sum = cells.reduce((m, c) => [m[0] + c.p[0], m[1] + c.p[1]], [0, 0]);
    const pivot: Vec2 = [sum[0] / cells.length, sum[1] / cells.length];
    const flip = given.mirror ? -1 : 1;
    const misfitOf =
        (some: readonly WallCell[], soft: number): Misfit =>
        pose => {
            const c = Math.cos(pose.rot * DEG) * pose.scale;
            const s = Math.sin(pose.rot * DEG) * pose.scale;
            let out = 0;
            for (const { p, to } of some) {
                const u = p[0] - pivot[0];
                const v = (p[1] - pivot[1]) * flip;
                const d = faces.at(pose.x + u * c - v * s, pose.z + u * s + v * c, flip * to + pose.rot);
                out += (d * d) / (d * d + soft * soft);
            }
            return out / some.length;
        };
    const mapOf = (pose: Pose): Fit['map'] => {
        const turned = { rot: pose.rot, scale: pose.scale, mirror: given.mirror };
        const at = toPlan(pivot, { ...turned, dx: 0, dz: 0 });
        return { ...turned, dx: pose.x - at[0], dz: pose.z - at[1] };
    };
    /** What the charger away from the dock adds. */
    const away = (pose: Pose): number => {
        if (!hint) {
            return 0;
        }
        const at = toPlan(hint.from, mapOf(pose));
        return HINT * Math.hypot(at[0] - hint.to[0], at[1] - hint.to[1]);
    };
    const sizes: [number, number] = [given.scale * (1 - SIZE_SEARCH / 100), given.scale * (1 + SIZE_SEARCH / 100)];
    const best = (poses: Pose[], misfit: Misfit): { pose: Pose; m: number }[] =>
        poses.map(pose => ({ pose, m: misfit(pose) + away(pose) })).sort((a, b) => a.m - b.m);
    // roughly from every place and three sizes, with a few cells; then the best three with all of them
    const rough = misfitOf(thinned(cells, 400), 0.12);
    const fine = misfitOf(thinned(cells, 1500), 0.05);
    const starts = chosen.flatMap(p => {
        const at = toPlan(pivot, { rot: p.rot, scale: given.scale, mirror: given.mirror, dx: p.dx, dz: p.dz });
        return [0.95, 1, 1.05].map((size): Pose => ({ rot: p.rot, scale: given.scale * size, x: at[0], z: at[1] }));
    });
    const settled = best(
        starts.map(p => settle(p, rough, sizes, 0.08, 3)),
        rough,
    ).slice(0, 3);
    return mapOf(
        best(
            settled.map(({ pose }) => settle(pose, fine, sizes, 0.04, 5)),
            fine,
        )[0].pose,
    );
}

/**
 * The map laid onto the rooms of a floor: turned so that its walls run along theirs (four ways round), moved to where
 * the most of it lies in rooms and the least of the rooms stays uncovered, and sized within `SIZE_SEARCH` per cent of
 * `scale` (a robot's map is often a few per cent off: 98 % on a Qrevo Curv, #20). `mirror` is taken as given.
 * With the map's walls they decide in the end (`Faces`): the area says little about the size once the robot cleans only
 * some of the rooms. `inner`: how thick the plan's interior walls are.
 * `hint`: a point of the map that belongs to a point of the plan (the charger and the dock); of ways round that cover
 * about as well (a rectangular flat fits turned by 180° too) the one that puts it nearer wins. null without rooms or a map.
 */
export function autoAlign(
    grid: Pick<MapGrid, 'floor' | 'cell'> & Partial<Pick<MapGrid, 'walls'>>,
    rooms: readonly (readonly Vec2[])[],
    given: Pick<RobotMap, 'mirror' | 'scale'>,
    hint?: { from: Vec2; to: Vec2 },
    inner = INNER_WALL,
): Fit | null {
    const usable = rooms.filter(r => r.length >= 3);
    if (!usable.length || grid.floor.length < 20) {
        return null;
    }
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const r of usable) {
        for (const [x, z] of r) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            z0 = Math.min(z0, z);
            z1 = Math.max(z1, z);
        }
    }
    const margin = 1;
    const make = (cell: number): Mask =>
        new Mask(
            usable,
            x0 - margin,
            z0 - margin,
            Math.ceil((x1 - x0 + 2 * margin) / cell),
            Math.ceil((z1 - z0 + 2 * margin) / cell),
            cell,
        );
    const coarse = make(0.1);
    const fine = make(0.05);
    const all = cellsOf(grid.floor, 0.1, Infinity);
    const few = cellsOf(all.pts, 0.1, 900);
    const many = cellsOf(grid.floor, 0.05, 4000);
    const roomsAt = [(x0 + x1) / 2, (z0 + z1) / 2];
    const mapAt = few.pts.reduce((m, p) => [m[0] + p[0] / few.pts.length, m[1] + p[1] / few.pts.length], [0, 0]);

    /** The map's cells turned and sized (not yet moved) into the plan: x, z, x, z … */
    const turned = (set: { pts: Vec2[] }, rot: number, scale = given.scale): Float64Array => {
        const out = new Float64Array(set.pts.length * 2);
        const m = { rot, scale, mirror: given.mirror, dx: 0, dz: 0 };
        set.pts.forEach((p, i) => {
            const [x, z] = toPlan(p, m);
            out[i * 2] = x;
            out[i * 2 + 1] = z;
        });
        return out;
    };
    /**
     * The share of map and rooms they have in common (both counted in cells of the mask's size). `area`: how much
     * plan a cell of the map stands for, compared with the given size (the square of the size's ratio), so that a
     * smaller map does not win only because all of it fits.
     */
    const score = (pts: Float64Array, dx: number, dz: number, mask: Mask, weight: number, area = 1): number => {
        let hit = 0;
        for (let i = 0; i < pts.length; i += 2) {
            hit += mask.at(pts[i] + dx, pts[i + 1] + dz);
        }
        const both = hit * weight * area;
        return both / ((pts.length / 2) * weight * area + mask.count - both);
    };

    const mapDir = mainDirection(all.pts, 0.1);
    const planDir = roomDirection(usable);
    // turned so that the map's walls (mirrored or not) run along the rooms' ones
    const base = planDir - (given.mirror ? -mapDir : mapDir);
    let best: Fit | null = null;
    let bestValue = -Infinity;
    // the best turn at every place looked at, for the walls to choose from
    const places = new Map<string, Place>();
    for (let k = 0; k < 4; k++) {
        for (let d = -2; d <= 2; d++) {
            const rot = base + k * 90 + d;
            const pts = turned(few, rot);
            const hinted = hint
                ? toPlan(hint.from, { rot, scale: given.scale, mirror: given.mirror, dx: 0, dz: 0 })
                : null;
            // the middle of the map onto the middle of the rooms, then searched around it
            const at = toPlan(mapAt, { rot, scale: given.scale, mirror: given.mirror, dx: 0, dz: 0 });
            const cx = roomsAt[0] - at[0];
            const cz = roomsAt[1] - at[1];
            for (let i = -20; i <= 20; i++) {
                for (let j = -20; j <= 20; j++) {
                    const dx = cx + i * 0.25;
                    const dz = cz + j * 0.25;
                    const s = score(pts, dx, dz, coarse, few.weight);
                    // 1.5 points of the share for every metre the charger would stand away from the dock
                    const value = hinted
                        ? s - 0.015 * Math.hypot(hinted[0] + dx - hint!.to[0], hinted[1] + dz - hint!.to[1])
                        : s;
                    const place = `${k},${i},${j}`;
                    if (value > (places.get(place)?.value ?? -Infinity)) {
                        places.set(place, { value, rot, way: k, dx, dz, x: at[0] + dx, z: at[1] + dz });
                    }
                    if (value > bestValue) {
                        bestValue = value;
                        best = { map: { rot, scale: given.scale, mirror: given.mirror, dx, dz }, score: s };
                    }
                }
            }
        }
    }
    if (!best) {
        return null;
    }
    const fitted = byWalls(grid, usable, given, [...places.values()], hint, inner);
    if (fitted) {
        return rounded(fitted, coverage(grid, rooms, fitted));
    }
    // without walls in the map, the size by the area: every per cent within SIZE_SEARCH, the map's middle kept where it
    // lies, turned and moved a little
    const middle = toPlan(mapAt, best.map);
    let sized: Fit = best;
    let sizedScore = -1;
    for (let k = -SIZE_SEARCH; k <= SIZE_SEARCH; k++) {
        const scale = given.scale * (1 + k / 100);
        const area = (scale / given.scale) ** 2;
        for (let d = -2; d <= 2; d++) {
            const rot = best.map.rot + d * 0.25;
            const pts = turned(many, rot, scale);
            const at = toPlan(mapAt, { rot, scale, mirror: given.mirror, dx: 0, dz: 0 });
            for (let i = -3; i <= 3; i++) {
                for (let j = -3; j <= 3; j++) {
                    const dx = middle[0] - at[0] + i * 0.05;
                    const dz = middle[1] - at[1] + j * 0.05;
                    const s = score(pts, dx, dz, fine, many.weight, area);
                    if (s > sizedScore) {
                        sizedScore = s;
                        sized = { map: { rot, scale, mirror: given.mirror, dx, dz }, score: s };
                    }
                }
            }
        }
    }
    // finer around the best one: a quarter of a degree, five centimetres
    const area = (sized.map.scale / given.scale) ** 2;
    let top: Fit = sized;
    let topScore = -1;
    for (let d = -6; d <= 6; d++) {
        const rot = sized.map.rot + d * 0.25;
        const pts = turned(many, rot, sized.map.scale);
        for (let i = -6; i <= 6; i++) {
            for (let j = -6; j <= 6; j++) {
                const dx = sized.map.dx + i * 0.05;
                const dz = sized.map.dz + j * 0.05;
                const s = score(pts, dx, dz, fine, many.weight, area);
                if (s > topScore) {
                    topScore = s;
                    top = { map: { ...sized.map, rot, dx, dz }, score: s };
                }
            }
        }
    }
    return rounded(top.map, top.score);
}

function rounded(map: Fit['map'], score: number): Fit {
    const rot = ((map.rot % 360) + 360) % 360;
    return {
        map: {
            ...map,
            rot: Math.round(rot * 100) / 100,
            scale: Math.round(map.scale * 10000) / 10000,
            dx: Math.round(map.dx * 1000) / 1000,
            dz: Math.round(map.dz * 1000) / 1000,
        },
        score: Math.round(score * 1000) / 1000,
    };
}

/**
 * How well a given alignment fits, for the form. `share`: what map and rooms have in common (0..1), low as well when the
 * robot cleans only some of the rooms; `inRooms`: how much of the map lies in rooms (0..1).
 */
export function overlap(
    grid: Pick<MapGrid, 'floor'>,
    rooms: readonly (readonly Vec2[])[],
    a: Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>,
): { share: number; inRooms: number } {
    const usable = rooms.filter(r => r.length >= 3);
    if (!usable.length || !grid.floor.length) {
        return { share: 0, inRooms: 0 };
    }
    const pts = usable.flat();
    const x0 = Math.min(...pts.map(p => p[0])) - 1;
    const z0 = Math.min(...pts.map(p => p[1])) - 1;
    const x1 = Math.max(...pts.map(p => p[0])) + 1;
    const z1 = Math.max(...pts.map(p => p[1])) + 1;
    const mask = new Mask(usable, x0, z0, Math.ceil((x1 - x0) / 0.05), Math.ceil((z1 - z0) / 0.05), 0.05);
    const set = cellsOf(grid.floor, 0.05, 4000);
    let hit = 0;
    for (const p of set.pts) {
        const [x, z] = toPlan(p, a);
        hit += mask.at(x, z);
    }
    const both = hit * set.weight;
    const round = (n: number): number => Math.round(n * 1000) / 1000;
    return {
        share: round(both / (set.pts.length * set.weight + mask.count - both)),
        inRooms: round(hit / set.pts.length),
    };
}

/** The share of `overlap` alone. */
export function coverage(
    grid: Pick<MapGrid, 'floor'>,
    rooms: readonly (readonly Vec2[])[],
    a: Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>,
): number {
    return overlap(grid, rooms, a).share;
}
