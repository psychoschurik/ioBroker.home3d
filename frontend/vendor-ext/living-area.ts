// The living area of a plan as the German Wohnflächenverordnung (WoFlV) counts it, room by room and floor by floor: the
// net floor area of a room counts in full where the room is at least 2 m high, half where it is 1 m to 2 m high (under a
// roof slope) and not below that (§ 4); stairs of more than three risers and their landings do not count, nor does the opening
// a stair comes up through. A room that is no living space by its name (cellar, garage, boiler room …) does not count, a
// balcony or a terrace counts a quarter; `living` of a room or an area says otherwise. Pure: the walls, the stairs and the
// roof come from the 3D view (`LivingTools`, given by patch `livingArea` in tasks.ts). The editor's lists are
// living-form.ts, the plan on paper plan-print.ts.

export type Vec2 = [number, number];

export interface LivingRoom {
    id: string;
    name: string;
    points: Vec2[];
    /** The room's own ceiling height (null: the floor's height). */
    ceiling_height?: number | null;
    /** The share counted (1, 0.5, 0); null: by the name. */
    living?: number | null;
    /** An outdoor area acting as a room (never stored among the rooms). */
    outdoor?: boolean;
}

export interface LivingOutdoor {
    id: string;
    type: string;
    name?: string | null;
    points: Vec2[];
    /** The share counted (0.25, 0.5, 0); null: a quarter. */
    living?: number | null;
}

export interface LivingFloor {
    id: string;
    name: string;
    elevation: number;
    height: number;
    rooms: LivingRoom[];
    outdoor: LivingOutdoor[];
}

export interface LivingTools {
    /** The room's net floor area in m²: without the walls reaching into it. */
    net(room: LivingRoom, floor: LivingFloor): number;
    /** The footprints of the floor's walls. */
    walls(floor: LivingFloor): Vec2[][];
    /** Where the floor has stairs of more than three risers, or an opening a stair comes up through. */
    stairs(floor: LivingFloor): Vec2[][];
    /** Whether a roof slope can reach down into the floor at all (else every room is as high as its ceiling). */
    sloped(floor: LivingFloor): boolean;
    /** The underside of the roof above a plan point (absolute height); null: no roof there. */
    roof(x: number, z: number, level: number): number | null;
}

/** From this clear height a room counts in full, from `LOW_HEIGHT` half. */
export const FULL_HEIGHT = 2;
export const LOW_HEIGHT = 1;
/** The outdoor areas that count, and their usual share. */
export const OUTDOOR_LIVING: readonly string[] = ['balcony', 'terrace'];
export const OUTDOOR_SHARE = 0.25;
/** The shares a room and an area may be given by hand. */
export const ROOM_SHARES: readonly number[] = [1, 0.5, 0];
export const OUTDOOR_SHARES: readonly number[] = [0.25, 0.5, 0];

/**
 * Rooms that are no living space by their name (WoFlV § 2 (3): cellars, garages, boiler rooms, laundries, drying rooms
 * and lofts that are not built out), in the languages of the 3D view.
 */
const NOT_LIVING =
    /keller|garage|carport|heizraum|heizungsraum|haustechnik|technikraum|hausanschluss|waschk[üu]che|trockenraum|dachboden|spitzboden|basement|cellar|boiler|plant room|подвал|гараж|котельн|чердак|chaufferie|grenier|kelder|stookruimte|cantina|soffitta|locale caldaia|s[óo]tano|garaje|trastero|piwnica|gara[żz]|kotłownia|strych|kotelna|sklepní|kellari|autotalli|pince|garázs|kjeller|källare|garasje|pivnica|klet|bodrum|garaj|地下室|车库|锅炉房/iu;

export function notLivingByName(name: string): boolean {
    return NOT_LIVING.test(name);
}

/** Why a room or an area counts as it does: the rule, its name, or a share set by hand. */
export type LivingWhy = 'rule' | 'name' | 'set';

export interface AreaRow {
    kind: 'room' | 'outdoor';
    id: string;
    name: string;
    /** An area's kind (balcony, terrace). */
    type?: string;
    /** The floor's ID. */
    floor: string;
    /** The net floor area in m² (a room without its walls, an area as drawn). */
    net: number;
    /** Of it: under stairs of more than three risers. */
    stairs: number;
    /** Of the rest: at least 2 m high, 1 m to 2 m, lower. */
    full: number;
    low: number;
    none: number;
    /** The share counted. */
    share: number;
    why: LivingWhy;
    /** The living area in m². */
    living: number;
}

export interface FloorAreas {
    id: string;
    name: string;
    rows: AreaRow[];
    /** The rooms' net floor area and the living area of the floor. */
    net: number;
    living: number;
}

export interface PlanAreas {
    floors: FloorAreas[];
    net: number;
    living: number;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

export function polygonArea(points: readonly Vec2[]): number {
    let a = 0;
    for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const q = points[(i + 1) % points.length];
        a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
}

export function inPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i];
        const [xj, zj] = poly[j];
        if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

interface Box {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}

function boxOf(points: readonly Vec2[]): Box {
    const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const [x, z] of points) {
        b.x0 = Math.min(b.x0, x);
        b.z0 = Math.min(b.z0, z);
        b.x1 = Math.max(b.x1, x);
        b.z1 = Math.max(b.z1, z);
    }
    return b;
}

const meets = (a: Box, b: Box): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1;

/** What a floor's rooms share: its walls and stairs, and whether the roof reaches into it. */
export interface FloorContext {
    walls: { poly: Vec2[]; box: Box }[];
    stairs: { poly: Vec2[]; box: Box }[];
    sloped: boolean;
}

export function floorContext(floor: LivingFloor, tools: LivingTools): FloorContext {
    const boxed = (list: Vec2[][]): { poly: Vec2[]; box: Box }[] =>
        list.filter(p => p.length >= 3).map(poly => ({ poly, box: boxOf(poly) }));
    return { walls: boxed(tools.walls(floor)), stairs: boxed(tools.stairs(floor)), sloped: tools.sloped(floor) };
}

/** The share of a room: set by hand, else none by its name, else full. */
export function roomShare(room: Pick<LivingRoom, 'name' | 'living'>): { share: number; why: LivingWhy } {
    if (typeof room.living === 'number') {
        return { share: Math.min(1, Math.max(0, room.living)), why: 'set' };
    }
    return notLivingByName(room.name) ? { share: 0, why: 'name' } : { share: 1, why: 'rule' };
}

/** The living area of a room. */
export function roomArea(room: LivingRoom, floor: LivingFloor, tools: LivingTools, ctx?: FloorContext): AreaRow {
    const c = ctx ?? floorContext(floor, tools);
    const net = room.points.length >= 3 ? Math.max(0, tools.net(room, floor)) : 0;
    const ceiling = room.ceiling_height && room.ceiling_height > 0 ? room.ceiling_height : floor.height;
    const zone = (h: number): 'full' | 'low' | 'none' =>
        h >= FULL_HEIGHT - 1e-6 ? 'full' : h >= LOW_HEIGHT - 1e-6 ? 'low' : 'none';
    const parts = { stairs: 0, full: 0, low: 0, none: 0 };
    const box = boxOf(room.points);
    const stairs = c.stairs.filter(s => meets(s.box, box));
    if (net > 0 && !c.sloped && !stairs.length) {
        parts[zone(ceiling)] = net;
    } else if (net > 0) {
        // counted on a grid over the room: the cells outside its walls share its net area
        const walls = c.walls.filter(w => meets(w.box, box));
        const drawn = polygonArea(room.points);
        const step = Math.min(0.1, Math.max(0.02, Math.sqrt(drawn / 8000)));
        const count = { stairs: 0, full: 0, low: 0, none: 0 };
        let cells = 0;
        const nx = Math.ceil((box.x1 - box.x0) / step - 1e-9);
        const nz = Math.ceil((box.z1 - box.z0) / step - 1e-9);
        for (let i = 0; i < nx; i++) {
            for (let j = 0; j < nz; j++) {
                const x = box.x0 + (i + 0.5) * step;
                const z = box.z0 + (j + 0.5) * step;
                const p: Vec2 = [x, z];
                if (!inPolygon(p, room.points) || walls.some(w => inPolygon(p, w.poly))) {
                    continue;
                }
                cells++;
                if (stairs.some(s => inPolygon(p, s.poly))) {
                    count.stairs++;
                    continue;
                }
                let h = ceiling;
                if (c.sloped) {
                    const under = tools.roof(x, z, floor.elevation);
                    if (under !== null) {
                        h = Math.min(h, under - floor.elevation);
                    }
                }
                count[zone(h)]++;
            }
        }
        if (cells) {
            for (const k of ['stairs', 'full', 'low', 'none'] as const) {
                parts[k] = (net * count[k]) / cells;
            }
        } else {
            parts[zone(ceiling)] = net;
        }
    }
    const { share, why } = roomShare(room);
    const full = round2(parts.full);
    const low = round2(parts.low);
    return {
        kind: 'room',
        id: room.id,
        name: room.name,
        floor: floor.id,
        net: round2(net),
        stairs: round2(parts.stairs),
        full,
        low,
        none: round2(parts.none),
        share,
        why,
        living: round2(share * (full + low / 2)),
    };
}

/** The living area of a balcony or a terrace; null for every other kind of area. */
export function outdoorArea(a: LivingOutdoor, floor: LivingFloor): AreaRow | null {
    if (!OUTDOOR_LIVING.includes(a.type) || a.points.length < 3) {
        return null;
    }
    const set = typeof a.living === 'number';
    const share = set ? Math.min(1, Math.max(0, a.living as number)) : OUTDOOR_SHARE;
    const net = round2(polygonArea(a.points));
    return {
        kind: 'outdoor',
        id: a.id,
        type: a.type,
        name: a.name?.trim() || '',
        floor: floor.id,
        net,
        stairs: 0,
        full: net,
        low: 0,
        none: 0,
        share,
        why: set ? 'set' : 'rule',
        living: round2(share * net),
    };
}

export function floorAreas(floor: LivingFloor, tools: LivingTools): FloorAreas {
    const ctx = floorContext(floor, tools);
    const rows = [
        ...floor.rooms.filter(r => !r.outdoor).map(r => roomArea(r, floor, tools, ctx)),
        ...floor.outdoor.map(a => outdoorArea(a, floor)).filter((r): r is AreaRow => !!r),
    ];
    return {
        id: floor.id,
        name: floor.name,
        rows,
        net: round2(rows.filter(r => r.kind === 'room').reduce((s, r) => s + r.net, 0)),
        living: round2(rows.reduce((s, r) => s + r.living, 0)),
    };
}

export function planAreas(floors: readonly LivingFloor[], tools: LivingTools): PlanAreas {
    const list = floors.map(f => floorAreas(f, tools));
    return {
        floors: list,
        net: round2(list.reduce((s, f) => s + f.net, 0)),
        living: round2(list.reduce((s, f) => s + f.living, 0)),
    };
}

/** A regular polygon around a point: the round opening of a spiral stair. */
export function circle(x: number, z: number, r: number, n = 24): Vec2[] {
    return Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [x + Math.cos(a) * r, z + Math.sin(a) * r] as Vec2;
    });
}

/** More than three risers (WoFlV § 3 (3) 2): a stair of this height or more does not count. */
export const STAIR_RISE = 0.58;
