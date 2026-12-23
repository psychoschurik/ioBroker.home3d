// What differs between a saved plan version and the plan as it is now (⚙ Settings → 💾 Backup → Plan versions):
// floor by floor, every floor, room, opening, outdoor area, free wall, piece of furniture and device that is new, gone,
// renamed, reshaped, moved, turned or set otherwise, with the shape it had and has, so the editor can draw the old state
// over the plan (plan-versions-form.ts). Pure: things are matched by their IDs (a device by its entity), the net area
// of a room and the labels come from the editor (`DiffTools`, patch `planVersions` in tasks.ts).

export type Vec2 = [number, number];

export type Change = 'added' | 'removed' | 'renamed' | 'reshaped' | 'moved' | 'turned' | 'changed';
export type Thing = 'floor' | 'room' | 'opening' | 'outdoor' | 'wall' | 'furniture' | 'device' | 'house' | 'energy';

/** A shape of the plan, as it was or is: drawn over the plan by the editor. */
export type Shape =
    | { kind: 'poly'; points: Vec2[] }
    | { kind: 'line'; a: Vec2; b: Vec2 }
    | { kind: 'box'; x: number; z: number; w: number; d: number; rotation: number }
    | { kind: 'dot'; x: number; z: number };

export interface Difference {
    /** Stable for one thing and one kind of change. */
    key: string;
    thing: Thing;
    change: Change;
    /** The floor it is on now, or was on when it is gone; null for the whole house. */
    floor: string | null;
    /** The thing's ID (a device: its entity). */
    id: string;
    /** What it is called now, or was called when it is gone. */
    label: string;
    /** What it was called, when renamed. */
    was?: string;
    /** Numbers or sizes before and after (m², m, °, "1.00 × 2.10"). */
    before?: number | Vec2 | [number, number, number];
    after?: number | Vec2 | [number, number, number];
    /** How far it moved (m) or turned (°). */
    by?: number;
    /** Its shape before and now. */
    old?: Shape;
    now?: Shape;
}

export interface DiffRoom {
    id: string;
    name: string;
    points: Vec2[];
    outdoor?: boolean;
}
export interface DiffOpening {
    id: string;
    room_id: string;
    edge: number;
    offset: number;
    wall?: string | null;
    width: number;
    height: number;
    sill: number;
    type: string;
}
export interface DiffItem {
    id: string;
    type: string;
    x: number;
    z: number;
    rotation: number;
    w: number;
    d: number;
    h: number;
    name?: string | null;
}
export interface DiffDevice {
    entity_id: string;
    x: number;
    z: number;
}
export interface DiffArea {
    id: string;
    type: string;
    points: Vec2[];
}
export interface DiffWall {
    id: string;
    a: Vec2;
    b: Vec2;
}
export interface DiffFloor {
    id: string;
    name: string;
    rooms: DiffRoom[];
    openings: DiffOpening[];
    furniture: DiffItem[];
    placements: DiffDevice[];
    outdoor?: DiffArea[];
    walls?: DiffWall[];
}
export interface DiffPlan {
    floors: DiffFloor[];
    settings: object;
    energy?: object;
    presence?: unknown;
    card_templates?: unknown;
}

/** What the comparison needs from the editor. */
export interface DiffTools {
    /** A room's net floor area (m²) on its floor. */
    area(room: DiffRoom, floor: DiffFloor): number;
    /** What an opening, outdoor area or piece of furniture is called (an opening by the room it is in on that floor). */
    label(kind: 'opening' | 'outdoor' | 'furniture', item: unknown, floor: DiffFloor): string;
    /** A device's name. */
    name(entity: string): string;
    /** Where an opening is drawn: its two ends; null when it has no wall. */
    segment(opening: DiffOpening, floor: DiffFloor): [Vec2, Vec2] | null;
    /** The plan's living area as living-area.ts counts it (m²); without: the rooms' net area. */
    living?(plan: DiffPlan): number;
}

export interface PlanDiff {
    list: Difference[];
    /** The living area before and now, m² (`DiffTools.living`, else the net area of the rooms not outside). */
    area: [number, number];
}

/** Below this a length differs by nothing that can be seen (m). */
const NEAR = 0.01;
/** A piece of furniture or a device counts as moved from here (m). */
const MOVE = 0.02;
/** And as turned from here (°). */
const TURN = 0.5;
/** Settings that are not part of the house: the plan check's „Leave it“. */
const NOT_HOUSE = new Set(['check_ok']);

const round = (v: number, digits = 2): number => {
    const f = 10 ** digits;
    return Math.round(v * f) / f;
};
const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR + 1e-9;
const middle = (p: readonly Vec2[]): Vec2 => [
    p.reduce((s, q) => s + q[0], 0) / (p.length || 1),
    p.reduce((s, q) => s + q[1], 0) / (p.length || 1),
];
/** Everything of an object but the keys given, for "set otherwise". */
function rest(o: object, skip: readonly string[]): string {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o).sort()) {
        const v = (o as Record<string, unknown>)[k];
        // a field that is missing and one that is null or false mean the same here
        if (!skip.includes(k) && v !== undefined && v !== null && v !== false) {
            out[k] = v;
        }
    }
    return JSON.stringify(out);
}
/** How a list of points changed: not, by the same shift for all (moved, how far), or in its shape. */
function pointsChange(was: readonly Vec2[], now: readonly Vec2[]): null | { moved: number } | 'reshaped' {
    if (was.length !== now.length) {
        return 'reshaped';
    }
    if (was.every((p, i) => near(p[0], now[i][0]) && near(p[1], now[i][1]))) {
        return null;
    }
    const dx = now[0][0] - was[0][0];
    const dz = now[0][1] - was[0][1];
    if (was.every((p, i) => near(p[0] + dx, now[i][0]) && near(p[1] + dz, now[i][1]))) {
        return { moved: round(Math.hypot(dx, dz)) };
    }
    return 'reshaped';
}
/** The angle between two rotations, 0…180°. */
function turned(a: number, b: number): number {
    const d = (((b - a) % 360) + 360) % 360;
    return d > 180 ? 360 - d : d;
}
const box = (m: DiffItem): Shape => ({ kind: 'box', x: m.x, z: m.z, w: m.w, d: m.d, rotation: m.rotation });
const dot = (p: DiffDevice): Shape => ({ kind: 'dot', x: p.x, z: p.z });
const poly = (points: Vec2[]): Shape => ({ kind: 'poly', points });

/** The net area of the rooms inside, m² (one decimal). */
export function livingArea(plan: DiffPlan, tools: Pick<DiffTools, 'area'>): number {
    let sum = 0;
    for (const f of plan.floors) {
        for (const r of f.rooms) {
            if (!r.outdoor && r.points.length >= 3) {
                sum += tools.area(r, f);
            }
        }
    }
    return round(sum, 1);
}

/** Everything that differs from `was` (the version) to `now` (the plan), in the order of the plan. */
export function diffPlans(was: DiffPlan, now: DiffPlan, tools: DiffTools): PlanDiff {
    const list: Difference[] = [];
    const add = (d: Omit<Difference, 'key'>): void => {
        list.push({ ...d, key: `${d.thing}:${d.id}:${d.change}` });
    };
    const oldFloors = new Map(was.floors.map(f => [f.id, f]));
    const nowIds = new Set(now.floors.map(f => f.id));
    for (const f of now.floors) {
        const before = oldFloors.get(f.id);
        if (!before) {
            add({ thing: 'floor', change: 'added', floor: f.id, id: f.id, label: f.name });
            continue;
        }
        diffFloor(before, f, tools, add);
    }
    for (const f of was.floors) {
        if (!nowIds.has(f.id)) {
            add({ thing: 'floor', change: 'removed', floor: f.id, id: f.id, label: f.name });
        }
    }
    const settings = (p: DiffPlan): string => rest(p.settings ?? {}, [...NOT_HOUSE]);
    if (
        settings(was) !== settings(now) ||
        JSON.stringify(was.presence ?? []) !== JSON.stringify(now.presence ?? []) ||
        JSON.stringify(was.card_templates ?? []) !== JSON.stringify(now.card_templates ?? [])
    ) {
        add({ thing: 'house', change: 'changed', floor: null, id: 'house', label: '' });
    }
    if (rest(was.energy ?? {}, []) !== rest(now.energy ?? {}, [])) {
        add({ thing: 'energy', change: 'changed', floor: null, id: 'energy', label: '' });
    }
    const living = (plan: DiffPlan): number => (tools.living ? round(tools.living(plan), 1) : livingArea(plan, tools));
    return { list, area: [living(was), living(now)] };
}

function diffFloor(was: DiffFloor, now: DiffFloor, tools: DiffTools, add: (d: Omit<Difference, 'key'>) => void): void {
    const floor = now.id;
    if (was.name !== now.name) {
        add({ thing: 'floor', change: 'renamed', floor, id: now.id, label: now.name, was: was.name });
    }
    const floorRest = (f: DiffFloor): string =>
        rest(f, ['id', 'name', 'rooms', 'openings', 'furniture', 'placements', 'outdoor', 'walls']);
    if (floorRest(was) !== floorRest(now)) {
        add({ thing: 'floor', change: 'changed', floor, id: now.id, label: now.name });
    }

    // rooms
    const oldRooms = new Map(was.rooms.map(r => [r.id, r]));
    for (const r of now.rooms) {
        const b = oldRooms.get(r.id);
        const shape = poly(r.points);
        if (!b) {
            add({
                thing: 'room',
                change: 'added',
                floor,
                id: r.id,
                label: r.name,
                after: round(tools.area(r, now), 1),
                now: shape,
            });
            continue;
        }
        if (b.name !== r.name) {
            add({ thing: 'room', change: 'renamed', floor, id: r.id, label: r.name, was: b.name, now: shape });
        }
        const how = pointsChange(b.points, r.points);
        if (how === 'reshaped') {
            add({
                thing: 'room',
                change: 'reshaped',
                floor,
                id: r.id,
                label: r.name,
                before: round(tools.area(b, was), 1),
                after: round(tools.area(r, now), 1),
                old: poly(b.points),
                now: shape,
            });
        } else if (how) {
            add({
                thing: 'room',
                change: 'moved',
                floor,
                id: r.id,
                label: r.name,
                by: how.moved,
                old: poly(b.points),
                now: shape,
            });
        }
        if (rest(b, ['id', 'name', 'points']) !== rest(r, ['id', 'name', 'points'])) {
            add({ thing: 'room', change: 'changed', floor, id: r.id, label: r.name, now: shape });
        }
    }
    const roomIds = new Set(now.rooms.map(r => r.id));
    for (const r of was.rooms) {
        if (!roomIds.has(r.id)) {
            add({
                thing: 'room',
                change: 'removed',
                floor,
                id: r.id,
                label: r.name,
                before: round(tools.area(r, was), 1),
                old: poly(r.points),
            });
        }
    }

    // openings
    const line = (o: DiffOpening, f: DiffFloor): Shape | undefined => {
        const s = tools.segment(o, f);
        return s ? { kind: 'line', a: s[0], b: s[1] } : undefined;
    };
    const oldOpenings = new Map(was.openings.map(o => [o.id, o]));
    for (const o of now.openings) {
        const b = oldOpenings.get(o.id);
        const label = tools.label('opening', o, now);
        const shape = line(o, now);
        if (!b) {
            add({ thing: 'opening', change: 'added', floor, id: o.id, label, now: shape });
            continue;
        }
        const sameWall = b.room_id === o.room_id && b.edge === o.edge && (b.wall ?? null) === (o.wall ?? null);
        if (!sameWall || !near(b.offset, o.offset)) {
            const was2 = line(b, was);
            const by =
                was2?.kind === 'line' && shape?.kind === 'line'
                    ? Math.hypot(
                          (shape.a[0] + shape.b[0] - was2.a[0] - was2.b[0]) / 2,
                          (shape.a[1] + shape.b[1] - was2.a[1] - was2.b[1]) / 2,
                      )
                    : Math.abs(o.offset - b.offset);
            add({
                thing: 'opening',
                change: 'moved',
                floor,
                id: o.id,
                label,
                by: round(by),
                old: was2,
                now: shape,
            });
        }
        if (!near(b.width, o.width) || !near(b.height, o.height) || !near(b.sill, o.sill)) {
            add({
                thing: 'opening',
                change: 'reshaped',
                floor,
                id: o.id,
                label,
                before: [round(b.width), round(b.height)],
                after: [round(o.width), round(o.height)],
                old: line(b, was),
                now: shape,
            });
        }
        const skip = ['id', 'room_id', 'edge', 'offset', 'wall', 'width', 'height', 'sill'];
        if (rest(b, skip) !== rest(o, skip)) {
            add({ thing: 'opening', change: 'changed', floor, id: o.id, label, now: shape });
        }
    }
    const openingIds = new Set(now.openings.map(o => o.id));
    for (const o of was.openings) {
        if (!openingIds.has(o.id)) {
            add({
                thing: 'opening',
                change: 'removed',
                floor,
                id: o.id,
                label: tools.label('opening', o, was),
                old: line(o, was),
            });
        }
    }

    // outdoor areas
    const oldAreas = new Map((was.outdoor ?? []).map(a => [a.id, a]));
    for (const a of now.outdoor ?? []) {
        const b = oldAreas.get(a.id);
        const label = tools.label('outdoor', a, now);
        if (!b) {
            add({ thing: 'outdoor', change: 'added', floor, id: a.id, label, now: poly(a.points) });
            continue;
        }
        const how = pointsChange(b.points, a.points);
        if (how) {
            add({
                thing: 'outdoor',
                change: how === 'reshaped' ? 'reshaped' : 'moved',
                floor,
                id: a.id,
                label,
                ...(how === 'reshaped' ? {} : { by: how.moved }),
                old: poly(b.points),
                now: poly(a.points),
            });
        }
        if (rest(b, ['id', 'points']) !== rest(a, ['id', 'points'])) {
            add({ thing: 'outdoor', change: 'changed', floor, id: a.id, label, now: poly(a.points) });
        }
    }
    const areaIds = new Set((now.outdoor ?? []).map(a => a.id));
    for (const a of was.outdoor ?? []) {
        if (!areaIds.has(a.id)) {
            add({
                thing: 'outdoor',
                change: 'removed',
                floor,
                id: a.id,
                label: tools.label('outdoor', a, was),
                old: poly(a.points),
            });
        }
    }

    // free walls
    const wallLine = (w: DiffWall): Shape => ({ kind: 'line', a: w.a, b: w.b });
    const oldWalls = new Map((was.walls ?? []).map(w => [w.id, w]));
    for (const w of now.walls ?? []) {
        const b = oldWalls.get(w.id);
        if (!b) {
            add({ thing: 'wall', change: 'added', floor, id: w.id, label: '', now: wallLine(w) });
            continue;
        }
        const how = pointsChange([b.a, b.b], [w.a, w.b]);
        if (how) {
            add({
                thing: 'wall',
                change: how === 'reshaped' ? 'reshaped' : 'moved',
                floor,
                id: w.id,
                label: '',
                ...(how === 'reshaped'
                    ? {
                          before: round(Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1])),
                          after: round(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])),
                      }
                    : { by: how.moved }),
                old: wallLine(b),
                now: wallLine(w),
            });
        }
        if (rest(b, ['id', 'a', 'b']) !== rest(w, ['id', 'a', 'b'])) {
            add({ thing: 'wall', change: 'changed', floor, id: w.id, label: '', now: wallLine(w) });
        }
    }
    const wallIds = new Set((now.walls ?? []).map(w => w.id));
    for (const w of was.walls ?? []) {
        if (!wallIds.has(w.id)) {
            add({ thing: 'wall', change: 'removed', floor, id: w.id, label: '', old: wallLine(w) });
        }
    }

    // furniture
    const oldItems = new Map(was.furniture.map(m => [m.id, m]));
    for (const m of now.furniture) {
        const b = oldItems.get(m.id);
        const label = tools.label('furniture', m, now);
        if (!b) {
            add({ thing: 'furniture', change: 'added', floor, id: m.id, label, now: box(m) });
            continue;
        }
        if ((b.name ?? '').trim() !== (m.name ?? '').trim()) {
            add({
                thing: 'furniture',
                change: 'renamed',
                floor,
                id: m.id,
                label,
                was: tools.label('furniture', b, was),
                now: box(m),
            });
        }
        const far = Math.hypot(m.x - b.x, m.z - b.z);
        if (far > MOVE) {
            add({
                thing: 'furniture',
                change: 'moved',
                floor,
                id: m.id,
                label,
                by: round(far),
                old: box(b),
                now: box(m),
            });
        }
        const angle = turned(b.rotation, m.rotation);
        if (angle > TURN) {
            add({
                thing: 'furniture',
                change: 'turned',
                floor,
                id: m.id,
                label,
                by: Math.round(angle),
                old: box(b),
                now: box(m),
            });
        }
        if (!near(b.w, m.w) || !near(b.d, m.d) || !near(b.h, m.h)) {
            add({
                thing: 'furniture',
                change: 'reshaped',
                floor,
                id: m.id,
                label,
                before: [round(b.w), round(b.d), round(b.h)],
                after: [round(m.w), round(m.d), round(m.h)],
                old: box(b),
                now: box(m),
            });
        }
        const skip = ['id', 'x', 'z', 'rotation', 'w', 'd', 'h', 'name'];
        if (rest(b, skip) !== rest(m, skip)) {
            add({ thing: 'furniture', change: 'changed', floor, id: m.id, label, now: box(m) });
        }
    }
    const itemIds = new Set(now.furniture.map(m => m.id));
    for (const m of was.furniture) {
        if (!itemIds.has(m.id)) {
            add({
                thing: 'furniture',
                change: 'removed',
                floor,
                id: m.id,
                label: tools.label('furniture', m, was),
                old: box(m),
            });
        }
    }

    // devices
    const oldDevices = new Map(was.placements.map(p => [p.entity_id, p]));
    for (const p of now.placements) {
        const b = oldDevices.get(p.entity_id);
        const label = tools.name(p.entity_id);
        if (!b) {
            add({ thing: 'device', change: 'added', floor, id: p.entity_id, label, now: dot(p) });
            continue;
        }
        const far = Math.hypot(p.x - b.x, p.z - b.z);
        if (far > MOVE) {
            add({
                thing: 'device',
                change: 'moved',
                floor,
                id: p.entity_id,
                label,
                by: round(far),
                old: dot(b),
                now: dot(p),
            });
        }
        if (rest(b, ['entity_id', 'x', 'z']) !== rest(p, ['entity_id', 'x', 'z'])) {
            add({ thing: 'device', change: 'changed', floor, id: p.entity_id, label, now: dot(p) });
        }
    }
    const deviceIds = new Set(now.placements.map(p => p.entity_id));
    for (const p of was.placements) {
        if (!deviceIds.has(p.entity_id)) {
            add({
                thing: 'device',
                change: 'removed',
                floor,
                id: p.entity_id,
                label: tools.name(p.entity_id),
                old: dot(p),
            });
        }
    }
}

/** Where a difference is to be looked at: the middle of its shape now, else as it was. */
export function placeOf(d: Difference): Vec2 | null {
    const s = d.now ?? d.old;
    if (!s) {
        return null;
    }
    switch (s.kind) {
        case 'poly':
            return middle(s.points);
        case 'line':
            return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
        default:
            return [s.x, s.z];
    }
}
