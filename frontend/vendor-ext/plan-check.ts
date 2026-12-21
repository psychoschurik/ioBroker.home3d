// The plan check (⚙ Settings → 🔍 Check the plan): what is wrong or worth a look in a floor plan, floor by floor, and
// the repair where there is only one sensible one. Pure: the geometry of the walls comes from the 3D view (`CheckTools`,
// given by patch `planCheck` in tasks.ts), so an opening is judged exactly as it is drawn. The list is plan-check-form.ts.

export type Vec2 = [number, number];

interface CheckRoom {
    id: string;
    name: string;
    area_id: string | null;
    points: Vec2[];
}
interface CheckOpening {
    id: string;
    room_id: string;
    type: string;
    offset: number;
    width: number;
    sill: number;
    height: number;
    contact: string | null;
}
interface CheckItem {
    id: string;
    type: string;
    x: number;
    z: number;
    rotation: number;
    w: number;
    d: number;
    name?: string | null;
    entity?: string | null;
    mount_y?: number | null;
}
interface CheckDevice {
    entity_id: string;
    x: number;
    z: number;
    name?: string | null;
}
interface CheckArea {
    id: string;
    name?: string | null;
    points?: Vec2[];
}
export interface CheckFloor {
    id: string;
    name: string;
    elevation: number;
    height: number;
    rooms: CheckRoom[];
    openings: CheckOpening[];
    furniture: CheckItem[];
    placements: CheckDevice[];
    outdoor?: CheckArea[];
}
export interface CheckPlan {
    floors: CheckFloor[];
    settings: object;
    energy?: object;
}

/** Where an opening is really drawn: the wall it is in (any key), where on it, and the place that would be right. */
export interface Fit {
    wall: unknown;
    /** Start and end along the wall, as drawn (m). */
    from: number;
    to: number;
    /** The offset and width it is drawn with. */
    offset: number;
    width: number;
    /** As it is set it is not drawn at all: this is the nearest place with a wall. */
    lost?: boolean;
}

/** The 3D view's own functions for its walls (geometry/walls.ts and gaps.ts). */
export interface WallGeometry {
    generateWalls(rooms: any, options: { exterior: number; interior: number }, free: any): { walls: any[] };
    openingHost(o: any, rooms: any, free: any): { room: { points: Vec2[] }; edge: number } | null;
    locateOpening(walls: any, o: any, host: any): { wall: { a: Vec2; b: Vec2 }; s: number } | null;
    wallContinuation(walls: any, wall: any, atEnd: boolean): { a: Vec2; b: Vec2 } | null;
    closeGaps(rooms: any, maxGap?: number): { rooms: any[]; gaps: number[] };
}

export interface CheckTools {
    /** Whether a device of this name is connected (known to the page). */
    known(entity: string): boolean;
    /** The datapoint of a connected device that no longer exists in ioBroker, null when it does. */
    missing(entity: string): string | null;
    /** A device's name. */
    name(entity: string): string;
    /** What a piece of furniture or an opening is called. */
    label(kind: 'furniture' | 'opening', item: object): string;
    /** The rooms of ioBroker. */
    areas: { id: string; name: string }[];
    /** The connected devices that can stand in a plan, one group per device (its main one first). */
    devices: string[][];
    /** Where an opening is drawn; null: there is no wall for it. */
    fit(floor: CheckFloor, opening: CheckOpening): Fit | null;
    /** The rooms with narrow gaps and overlaps closed, and how many of them there were. */
    closeGaps(rooms: CheckRoom[]): { rooms: CheckRoom[]; gaps: number[] };
}

export type Fix =
    | { do: 'remove' }
    | { do: 'unlink'; entity: string }
    | { do: 'fit'; offset: number; width: number }
    | { do: 'close' }
    | { do: 'area'; area: string | null }
    | { do: 'raise'; by: number }
    | { do: 'back'; x: number; z: number }
    | { do: 'datapoint'; entity: string };

export type FindingKind =
    | 'room_empty'
    | 'room_crossed'
    | 'rooms_overlap'
    | 'room_inside'
    | 'rooms_gap'
    | 'area_gone'
    | 'area_same'
    | 'opening_lost'
    | 'opening_off'
    | 'opening_wide'
    | 'openings_cross'
    | 'contact_twice'
    | 'device_gone'
    | 'datapoint_gone'
    | 'link_gone'
    | 'setting_gone'
    | 'unplaced'
    | 'floors_cross'
    | 'item_twice'
    | 'item_lost';

export interface Finding {
    /** The same finding keeps its key, so it can be marked as wanted. */
    key: string;
    kind: FindingKind;
    /** Wrong, or only worth a look. */
    level: 'error' | 'hint';
    /** Its floor, null for the whole plan. */
    floor: string | null;
    vars: Record<string, string | number>;
    /** What to show in the plan. */
    at?: { kind: 'room' | 'opening' | 'furniture' | 'device' | 'outdoor'; id: string };
    fix?: Fix;
}

/** What an entity ID of the page looks like (the domains of entities.ts). */
const ENTITY =
    /^(?:light|switch|sensor|binary_sensor|cover|climate|media_player|camera|scene|button|number|select|fan|vacuum|lock|person|weather)\.[a-z0-9_]+$/;
/** Smaller overlaps are rounding, not a mistake (m²). */
const MIN_OVERLAP = 0.01;
/** An opening moved or cut by less is drawn as set (m). */
const SLACK = 0.02;
/** Wider gaps between two rooms are a shaft or a chimney, not a wall (m). */
const MAX_GAP = 0.3;
/** Further than this from every room and outdoor area an item is lost (m). */
const FAR = 12;

const round = (v: number, digits = 2): number => Math.round(v * 10 ** digits) / 10 ** digits;

/** Where the vertical line at `x` is inside a polygon, as pairs of z. */
function spansAt(points: readonly Vec2[], x: number): [number, number][] {
    const zs: number[] = [];
    for (let i = 0; i < points.length; i++) {
        const [x0, z0] = points[i];
        const [x1, z1] = points[(i + 1) % points.length];
        if (x0 > x !== x1 > x) {
            zs.push(z0 + ((z1 - z0) * (x - x0)) / (x1 - x0));
        }
    }
    zs.sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < zs.length; i += 2) {
        out.push([zs[i], zs[i + 1]]);
    }
    return out;
}

/** The x at which two edges cross, null when they do not (parallel ones never do). */
function crossingX(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | null {
    const rx = b[0] - a[0];
    const rz = b[1] - a[1];
    const sx = d[0] - c[0];
    const sz = d[1] - c[1];
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-12) {
        return null;
    }
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
    const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? a[0] + rx * t : null;
}

/** The area two polygons of any shape share (m²): between their corners and crossings it changes linearly with x. */
export function overlapArea(a: readonly Vec2[], b: readonly Vec2[]): number {
    if (a.length < 3 || b.length < 3) {
        return 0;
    }
    const xs = [...a, ...b].map(p => p[0]);
    for (let i = 0; i < a.length; i++) {
        for (let j = 0; j < b.length; j++) {
            const x = crossingX(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]);
            if (x !== null) {
                xs.push(x);
            }
        }
    }
    xs.sort((p, q) => p - q);
    let area = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
        const width = xs[i + 1] - xs[i];
        if (width < 1e-9) {
            continue;
        }
        const x = xs[i] + width / 2;
        const other = spansAt(b, x);
        for (const [z0, z1] of spansAt(a, x)) {
            for (const [y0, y1] of other) {
                area += width * Math.max(0, Math.min(z1, y1) - Math.max(z0, y0));
            }
        }
    }
    return area;
}

const areaOf = (p: readonly Vec2[]): number =>
    Math.abs(p.reduce((s, [x, z], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * z, 0)) / 2;

/** Whether the outline of a room crosses itself. */
export function crossesItself(points: readonly Vec2[]): boolean {
    const side = (a: Vec2, b: Vec2, p: Vec2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const n = points.length;
    for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) {
                continue; // neighbours over the end of the list
            }
            const [a, b, c, d] = [points[i], points[i + 1], points[j], points[(j + 1) % n]];
            if (side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9) {
                return true;
            }
        }
    }
    return false;
}

/** Fields that are no link: what the user wrote, and the item's own ID. */
const NO_LINK = new Set(['name', 'aliases', 'note', 'id', 'entity_id']);

/** The device IDs an object of the plan names anywhere, each with whether all its places can simply be emptied. */
export function linksOf(item: object): Map<string, boolean> {
    const out = new Map<string, boolean>();
    const add = (id: string, plain: boolean): void => void out.set(id, plain && out.get(id) !== false);
    const walk = (value: unknown, plain: boolean): void => {
        if (typeof value === 'string') {
            if (ENTITY.test(value)) {
                add(value, plain);
            }
        } else if (Array.isArray(value)) {
            // a plain list of devices: the one that is gone is taken out
            value.forEach(v => walk(v, plain && typeof v === 'string'));
        } else if (value && typeof value === 'object') {
            Object.values(value).forEach(v => walk(v, false));
        }
    };
    for (const [key, value] of Object.entries(item)) {
        if (!NO_LINK.has(key)) {
            walk(value, true);
        }
    }
    return out;
}

/** Empties every field of an item that names the device (only used where `linksOf` says that it is plain). */
function unlink(item: Record<string, unknown>, entity: string): void {
    for (const [key, value] of Object.entries(item)) {
        if (NO_LINK.has(key)) {
            continue;
        }
        if (value === entity) {
            item[key] = null;
        } else if (Array.isArray(value) && value.includes(entity)) {
            item[key] = value.filter(v => v !== entity);
        }
    }
}

/** A short key of a long text. */
function hash(text: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return h.toString(36);
}

const sameText = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

const between = (p: Vec2, q: Vec2): number => Math.hypot(q[0] - p[0], q[1] - p[1]);

/** What the check needs of the walls: an opening is placed on them the way the 3D view does it (viewer/build.ts). */
export function wallTools(
    geo: WallGeometry,
    settings: { wall_exterior: number; wall_interior: number },
): Pick<CheckTools, 'fit' | 'closeGaps'> {
    const cache = new Map<string, any[]>();
    const wallsOf = (f: CheckFloor): any[] => {
        let walls = cache.get(f.id);
        if (!walls) {
            const free = (f as { walls?: unknown }).walls ?? [];
            const options = { exterior: settings.wall_exterior, interior: settings.wall_interior };
            walls = geo.generateWalls(f.rooms, options, free).walls;
            cache.set(f.id, walls);
        }
        return walls;
    };
    return {
        // where three or four rooms meet one pass only brings the walls nearer: again until they are on one line
        closeGaps: rooms => {
            const first = geo.closeGaps(rooms, MAX_GAP);
            let next = first;
            for (let i = 0; i < 20 && next.gaps.length; i++) {
                next = geo.closeGaps(next.rooms, MAX_GAP);
            }
            return { rooms: next.rooms, gaps: first.gaps };
        },
        fit: (f, o) => {
            const walls = wallsOf(f);
            const host = geo.openingHost(o, f.rooms, (f as { walls?: unknown }).walls ?? []);
            if (!host) {
                return null;
            }
            const start = host.room.points[host.edge];
            const end = host.room.points[(host.edge + 1) % host.room.points.length];
            const edge = between(start, end) || 1;
            const place = (offset: number): Fit | null => {
                const hit = geo.locateOpening(walls, { ...o, offset }, host);
                if (!hit) {
                    return null;
                }
                const { wall, s } = hit;
                const len = between(wall.a, wall.b) || 1;
                // an outer wall that carries on in line takes a part of the opening
                const before = s - o.width / 2 < -1e-6 ? geo.wallContinuation(walls, wall, false) : null;
                const after = s + o.width / 2 > len + 1e-6 ? geo.wallContinuation(walls, wall, true) : null;
                const lo = before ? -between(before.a, before.b) : 0;
                const hi = len + (after ? between(after.a, after.b) : 0);
                const width = Math.min(o.width, hi - lo);
                const from = Math.max(lo, Math.min(hi - width, s - width / 2));
                // its middle, back on the edge of the room it is set on
                const k = (from + width / 2) / len;
                const x = wall.a[0] + (wall.b[0] - wall.a[0]) * k - start[0];
                const z = wall.a[1] + (wall.b[1] - wall.a[1]) * k - start[1];
                const along = (x * (end[0] - start[0]) + z * (end[1] - start[1])) / edge;
                return { wall, from, to: from + width, offset: round(along, 3), width: round(width, 3) };
            };
            const set = place(o.offset);
            if (set) {
                return set;
            }
            const near = place(Math.max(0, Math.min(edge, o.offset)));
            return near && { ...near, lost: true };
        },
    };
}

function checkRooms(f: CheckFloor, plan: CheckPlan, tools: CheckTools, out: Finding[]): void {
    const usedAreas = new Set(
        plan.floors.flatMap(x => [
            ...x.rooms.map(r => r.area_id),
            ...(x.outdoor ?? []).map(a => (a as { area_id?: string | null }).area_id ?? null),
        ]),
    );
    const sound: CheckRoom[] = [];
    for (const r of f.rooms) {
        const at = { kind: 'room' as const, id: r.id };
        // first: the parts of a crossed outline can cancel out to no area, and such a room is not to be removed
        const crossed = crossesItself(r.points);
        if (crossed) {
            out.push({
                key: `room_crossed:${r.id}`,
                kind: 'room_crossed',
                level: 'error',
                floor: f.id,
                vars: { room: r.name },
                at,
            });
        } else if (r.points.length < 3 || areaOf(r.points) < 0.05) {
            out.push({
                key: `room_empty:${r.id}`,
                kind: 'room_empty',
                level: 'error',
                floor: f.id,
                vars: { room: r.name },
                at,
                fix: { do: 'remove' },
            });
            continue;
        }
        if (!crossed) {
            sound.push(r);
        }
        if (!tools.areas.length) {
            continue;
        }
        const same = tools.areas.find(a => sameText(a.name, r.name) && !usedAreas.has(a.id));
        if (r.area_id && !tools.areas.some(a => a.id === r.area_id)) {
            out.push({
                key: `area_gone:${r.id}`,
                kind: 'area_gone',
                level: 'error',
                floor: f.id,
                vars: { room: r.name, area: r.area_id },
                at,
                fix: { do: 'area', area: same?.id ?? null },
            });
        } else if (!r.area_id && same) {
            out.push({
                key: `area_same:${r.id}`,
                kind: 'area_same',
                level: 'hint',
                floor: f.id,
                vars: { room: r.name, area: same.name },
                at,
                fix: { do: 'area', area: same.id },
            });
        }
    }
    const closed = tools.closeGaps(sound);
    const after = new Map(closed.rooms.map(r => [r.id, r]));
    const overlapping = new Set<string>();
    for (let i = 0; i < sound.length; i++) {
        for (let j = i + 1; j < sound.length; j++) {
            const [a, b] = [sound[i], sound[j]];
            const m2 = overlapArea(a.points, b.points);
            if (m2 < MIN_OVERLAP) {
                continue;
            }
            overlapping.add(a.id).add(b.id);
            const [big, small] = areaOf(a.points) < areaOf(b.points) ? [b, a] : [a, b];
            // a part of a room as a room of its own (a kitchen in the living room): allowed, both floors are drawn
            if (areaOf(small.points) - m2 < MIN_OVERLAP) {
                out.push({
                    key: `room_inside:${small.id}:${big.id}`,
                    kind: 'room_inside',
                    level: 'hint',
                    floor: f.id,
                    vars: { a: big.name, b: small.name },
                    at: { kind: 'room', id: small.id },
                });
                continue;
            }
            // a strip a few centimetres wide: pulled onto one line, else only shown
            const strip = overlapArea(after.get(a.id)!.points, after.get(b.id)!.points) < MIN_OVERLAP;
            out.push({
                key: `rooms_overlap:${a.id}:${b.id}`,
                kind: 'rooms_overlap',
                level: 'error',
                floor: f.id,
                vars: { a: a.name, b: b.name, area: round(m2) },
                at: { kind: 'room', id: small.id },
                ...(strip ? { fix: { do: 'close' as const } } : {}),
            });
        }
    }
    const gaps = closed.gaps.filter(g => g >= 0.005);
    if (gaps.length) {
        // a room at one of the gaps; closing up also moves the ones that overlap
        const all = sound.filter(r => String(r.points) !== String(after.get(r.id)!.points));
        const moved = all.find(r => !overlapping.has(r.id)) ?? all[0];
        out.push({
            key: `rooms_gap:${f.id}`,
            kind: 'rooms_gap',
            level: 'hint',
            floor: f.id,
            vars: { n: gaps.length, cm: Math.max(1, Math.round(Math.max(...gaps) * 100)) },
            ...(moved ? { at: { kind: 'room' as const, id: moved.id } } : {}),
            fix: { do: 'close' },
        });
    }
}

function checkOpenings(f: CheckFloor, tools: CheckTools, out: Finding[]): void {
    const placed: { o: CheckOpening; fit: Fit; what: string }[] = [];
    for (const o of f.openings) {
        const at = { kind: 'opening' as const, id: o.id };
        const what = tools.label('opening', o);
        const fit = tools.fit(f, o);
        if (!fit || fit.lost) {
            out.push({
                key: `opening_lost:${o.id}`,
                kind: 'opening_lost',
                level: 'error',
                floor: f.id,
                vars: { what },
                at,
                fix: fit ? { do: 'fit', offset: fit.offset, width: fit.width } : { do: 'remove' },
            });
            continue;
        }
        placed.push({ o, fit, what });
        if (o.width - fit.width > SLACK) {
            out.push({
                key: `opening_wide:${o.id}`,
                kind: 'opening_wide',
                level: 'error',
                floor: f.id,
                vars: { what, m: round(o.width), max: round(fit.width) },
                at,
                fix: { do: 'fit', offset: fit.offset, width: fit.width },
            });
        } else if (Math.abs(o.offset - fit.offset) > SLACK) {
            out.push({
                key: `opening_off:${o.id}`,
                kind: 'opening_off',
                level: 'hint',
                floor: f.id,
                vars: { what, cm: Math.round(Math.abs(o.offset - fit.offset) * 100) },
                at,
                fix: { do: 'fit', offset: fit.offset, width: o.width },
            });
        }
    }
    for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
            const [a, b] = [placed[i], placed[j]];
            const wide = Math.min(a.fit.to, b.fit.to) - Math.max(a.fit.from, b.fit.from);
            const high = Math.min(a.o.sill + a.o.height, b.o.sill + b.o.height) - Math.max(a.o.sill, b.o.sill);
            if (a.fit.wall === b.fit.wall && wide > 0.05 && high > 0.05) {
                out.push({
                    key: `openings_cross:${a.o.id}:${b.o.id}`,
                    kind: 'openings_cross',
                    level: 'error',
                    floor: f.id,
                    vars: { a: a.what, b: b.what },
                    at: { kind: 'opening', id: b.o.id },
                });
            }
        }
    }
}

function checkLinks(f: CheckFloor, tools: CheckTools, out: Finding[]): void {
    const items: { kind: NonNullable<Finding['at']>['kind']; id: string; what: string; item: object }[] = [
        ...f.rooms.map(r => ({ kind: 'room' as const, id: r.id, what: r.name, item: r })),
        ...f.openings.map(o => ({ kind: 'opening' as const, id: o.id, what: tools.label('opening', o), item: o })),
        ...f.furniture.map(m => ({ kind: 'furniture' as const, id: m.id, what: tools.label('furniture', m), item: m })),
        ...(f.outdoor ?? []).map(a => ({ kind: 'outdoor' as const, id: a.id, what: a.name?.trim() || a.id, item: a })),
        ...f.placements.map(p => ({
            kind: 'device' as const,
            id: p.entity_id,
            what: tools.name(p.entity_id),
            item: p,
        })),
    ];
    for (const { kind, id, what, item } of items) {
        if (kind === 'device' && !tools.known(id)) {
            const name = (item as CheckDevice).name?.trim();
            out.push({
                key: `device_gone:${f.id}:${id}`,
                kind: 'device_gone',
                level: 'error',
                floor: f.id,
                vars: { name: name || id },
                at: { kind, id },
                fix: { do: 'remove' },
            });
            continue;
        }
        for (const [entity, plain] of linksOf(item)) {
            if (!tools.known(entity)) {
                out.push({
                    key: `link_gone:${id}:${entity}`,
                    kind: 'link_gone',
                    level: 'error',
                    floor: f.id,
                    vars: { what, name: entity },
                    at: { kind, id },
                    ...(plain ? { fix: { do: 'unlink' as const, entity } } : {}),
                });
            }
        }
    }
}

function checkItems(f: CheckFloor, plan: CheckPlan, tools: CheckTools, out: Finding[]): void {
    const seen: CheckItem[] = [];
    for (const m of f.furniture) {
        const twin =
            m.type !== 'note' &&
            seen.find(
                s =>
                    s.type === m.type &&
                    Math.hypot(s.x - m.x, s.z - m.z) < 0.03 &&
                    Math.abs(s.rotation - m.rotation) < 1 &&
                    Math.abs(s.w - m.w) < 0.02 &&
                    Math.abs(s.d - m.d) < 0.02 &&
                    (s.mount_y ?? null) === (m.mount_y ?? null) &&
                    (!s.entity || !m.entity || s.entity === m.entity),
            );
        if (!twin) {
            seen.push(m);
            continue;
        }
        // the one that is linked with more stays
        const extra = linksOf(twin).size < linksOf(m).size ? twin : m;
        out.push({
            key: `item_twice:${twin.id}:${m.id}`,
            kind: 'item_twice',
            level: 'hint',
            floor: f.id,
            vars: { what: tools.label('furniture', extra) },
            at: { kind: 'furniture', id: extra.id },
            fix: { do: 'remove' },
        });
    }
    // everything drawn anywhere in the plan: an item far outside of it was moved there by accident
    const points = plan.floors.flatMap(x => [
        ...x.rooms.flatMap(r => r.points),
        ...(x.outdoor ?? []).flatMap(a => a.points ?? []),
    ]);
    if (points.length < 3) {
        return;
    }
    const xs = points.map(p => p[0]);
    const zs = points.map(p => p[1]);
    const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const home = f.rooms.reduce<CheckRoom | null>(
        (best, r) => (!best || areaOf(r.points) > areaOf(best.points) ? r : best),
        null,
    );
    const centre = home && {
        x: round(home.points.reduce((s, p) => s + p[0], 0) / home.points.length),
        z: round(home.points.reduce((s, p) => s + p[1], 0) / home.points.length),
    };
    const lost = (x: number, z: number): number =>
        Math.hypot(Math.max(box[0] - x, 0, x - box[1]), Math.max(box[2] - z, 0, z - box[3]));
    const things = [
        ...f.furniture.map(m => ({ kind: 'furniture' as const, id: m.id, x: m.x, z: m.z, m })),
        ...f.placements.map(p => ({ kind: 'device' as const, id: p.entity_id, x: p.x, z: p.z, m: null })),
    ];
    for (const t of things) {
        const m = lost(t.x, t.z);
        if (m > FAR) {
            out.push({
                key: `item_lost:${f.id}:${t.id}`,
                kind: 'item_lost',
                level: 'hint',
                floor: f.id,
                vars: { what: t.m ? tools.label('furniture', t.m) : tools.name(t.id), m: Math.round(m) },
                at: { kind: t.kind, id: t.id },
                ...(centre ? { fix: { do: 'back' as const, ...centre } } : {}),
            });
        }
    }
}

function checkFloors(plan: CheckPlan, out: Finding[]): void {
    const floors = [...plan.floors].sort((a, b) => a.elevation - b.elevation);
    for (let i = 0; i + 1 < floors.length; i++) {
        for (let j = i + 1; j < floors.length; j++) {
            const [low, high] = [floors[i], floors[j]];
            const into = round(low.elevation + low.height - high.elevation);
            if (into <= 0.05 || !low.rooms.some(a => high.rooms.some(b => overlapArea(a.points, b.points) > 0.5))) {
                continue;
            }
            out.push({
                key: `floors_cross:${low.id}:${high.id}`,
                kind: 'floors_cross',
                level: 'hint',
                floor: high.id,
                vars: { a: low.name, b: high.name, m: into },
                fix: { do: 'raise', by: into },
            });
        }
    }
}

/** The devices of the whole plan: those without a datapoint, those in no place, contacts at two openings. */
function checkDevices(plan: CheckPlan, tools: CheckTools, out: Finding[]): void {
    const used = new Map<string, { floor: string | null; at?: Finding['at'] }>();
    const mark = (id: string, floor: string | null, at?: Finding['at']): void => {
        if (!used.has(id)) {
            used.set(id, { floor, at });
        }
    };
    const contacts = new Map<string, { floor: string; o: CheckOpening }>();
    for (const f of plan.floors) {
        f.placements.forEach(p => mark(p.entity_id, f.id, { kind: 'device', id: p.entity_id }));
        const lists: [NonNullable<Finding['at']>['kind'], { id: string }[]][] = [
            ['furniture', f.furniture],
            ['opening', f.openings],
            ['room', f.rooms],
            ['outdoor', f.outdoor ?? []],
        ];
        for (const [kind, list] of lists) {
            for (const item of list) {
                linksOf(item).forEach((_, id) => mark(id, f.id, { kind, id: item.id }));
            }
        }
        for (const o of f.openings) {
            // "none": an opening without a contact on purpose
            const contact = o.contact && ENTITY.test(o.contact) ? o.contact : null;
            const first = contact ? contacts.get(contact) : undefined;
            if (contact && first) {
                out.push({
                    key: `contact_twice:${first.o.id}:${o.id}`,
                    kind: 'contact_twice',
                    level: 'hint',
                    floor: f.id,
                    vars: {
                        name: tools.name(contact),
                        a: tools.label('opening', first.o),
                        b: tools.label('opening', o),
                    },
                    at: { kind: 'opening', id: o.id },
                });
            } else if (contact) {
                contacts.set(contact, { floor: f.id, o });
            }
        }
    }
    for (const part of [plan.settings, plan.energy ?? {}]) {
        for (const [entity, plain] of linksOf(part)) {
            mark(entity, null);
            if (!tools.known(entity)) {
                out.push({
                    key: `setting_gone:${entity}`,
                    kind: 'setting_gone',
                    level: 'error',
                    floor: null,
                    vars: { name: entity },
                    ...(plain ? { fix: { do: 'unlink' as const, entity } } : {}),
                });
            }
        }
    }
    for (const [entity, { floor, at }] of used) {
        const id = tools.known(entity) ? tools.missing(entity) : null;
        if (id) {
            out.push({
                key: `datapoint_gone:${entity}`,
                kind: 'datapoint_gone',
                level: 'error',
                floor,
                vars: { name: tools.name(entity), id },
                at,
                fix: { do: 'datapoint', entity },
            });
        }
    }
    // a plan without a room is only being started: nothing can stand in it yet
    const begun = plan.floors.some(f => f.rooms.length);
    const nowhere = tools.devices.filter(group => group.length && !group.some(id => used.has(id)));
    if (begun && nowhere.length) {
        const names = nowhere.map(group => tools.name(group[0]));
        out.push({
            // left as it is, it counts for these devices only: one connected later is reported again
            key: `unplaced:${hash(
                nowhere
                    .map(group => group[0])
                    .sort()
                    .join(),
            )}`,
            kind: 'unplaced',
            level: 'hint',
            floor: null,
            vars: { n: names.length, names: names.slice(0, 6).join(', ') + (names.length > 6 ? ' …' : '') },
        });
    }
}

/** Everything the check finds: floor by floor, what is wrong before what is only worth a look. */
export function checkPlan(plan: CheckPlan, tools: CheckTools): Finding[] {
    const out: Finding[] = [];
    for (const f of plan.floors) {
        checkRooms(f, plan, tools, out);
        checkOpenings(f, tools, out);
        checkLinks(f, tools, out);
        checkItems(f, plan, tools, out);
    }
    checkFloors(plan, out);
    checkDevices(plan, tools, out);
    const order = new Map(plan.floors.map((f, i) => [f.id, i]));
    const rank = (x: Finding): number =>
        (x.floor === null ? plan.floors.length : (order.get(x.floor) ?? 0)) * 2 + (x.level === 'error' ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b));
}

/** Whether a repair changes the plan (the other one opens the choice of a datapoint). */
export const changesPlan = (fix: Fix): boolean => fix.do !== 'datapoint';

/** Carries out the repair of a finding on the plan. */
export function repair(plan: CheckPlan, finding: Finding, tools: Pick<CheckTools, 'closeGaps'>): void {
    const { fix, at } = finding;
    const f = plan.floors.find(x => x.id === finding.floor);
    if (!fix) {
        return;
    }
    if (!f) {
        if (fix.do === 'unlink') {
            unlink(plan.settings as Record<string, unknown>, fix.entity);
            unlink((plan.energy ?? {}) as Record<string, unknown>, fix.entity);
        }
        return;
    }
    const item = (): object | undefined =>
        at?.kind === 'room'
            ? f.rooms.find(r => r.id === at.id)
            : at?.kind === 'opening'
              ? f.openings.find(o => o.id === at.id)
              : at?.kind === 'furniture'
                ? f.furniture.find(m => m.id === at.id)
                : at?.kind === 'device'
                  ? f.placements.find(p => p.entity_id === at.id)
                  : f.outdoor?.find(a => a.id === at?.id);
    switch (fix.do) {
        case 'remove':
            if (at?.kind === 'room') {
                f.rooms = f.rooms.filter(r => r.id !== at.id);
                f.openings = f.openings.filter(o => o.room_id !== at.id || (o as { wall?: string | null }).wall);
            } else if (at?.kind === 'opening') {
                f.openings = f.openings.filter(o => o.id !== at.id);
            } else if (at?.kind === 'furniture') {
                f.furniture = f.furniture.filter(m => m.id !== at.id);
            } else if (at?.kind === 'device') {
                f.placements = f.placements.filter(p => p.entity_id !== at.id);
            }
            break;
        case 'unlink': {
            const target = item();
            if (target) {
                unlink(target as Record<string, unknown>, fix.entity);
            }
            break;
        }
        case 'fit': {
            const target = item();
            if (target) {
                Object.assign(target, { offset: fix.offset, width: fix.width });
            }
            break;
        }
        case 'back': {
            const target = item() as { x: number; z: number } | undefined;
            if (target) {
                // beside what stands there already, not on it
                const others = [...f.furniture, ...f.placements].filter(o => (o as object) !== target);
                let { x } = fix;
                for (let i = 0; i < 20 && others.some(o => Math.hypot(o.x - x, o.z - fix.z) < 0.3); i++) {
                    x = round(x + 0.4);
                }
                Object.assign(target, { x, z: fix.z });
            }
            break;
        }
        case 'area': {
            const room = f.rooms.find(r => r.id === at?.id);
            if (room) {
                room.area_id = fix.area;
            }
            break;
        }
        case 'close': {
            const closed = new Map(tools.closeGaps(f.rooms).rooms.map(r => [r.id, r]));
            f.rooms = f.rooms.map(r => ({ ...r, points: closed.get(r.id)?.points ?? r.points }));
            break;
        }
        case 'raise': {
            // the floors above it move up with it
            const from = f.elevation;
            for (const x of plan.floors) {
                if (x.elevation >= from) {
                    x.elevation = round(x.elevation + fix.by);
                }
            }
            break;
        }
    }
}
