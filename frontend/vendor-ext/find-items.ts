// Finding a piece in the plan: ⚙ Settings → 📍 Find of the editor lists every piece of furniture and every device of
// all floors, with the room it stands in, and narrows them down by words (find-form.ts shows them). Pure, so that the
// test reads it without the editor; patch `findItems` in tasks.ts puts it into the editor, which then switches to the
// floor, selects the piece and lets it blink in the plan.

type Point = [number, number];

export interface FindFloor {
    id: string;
    name: string;
    elevation: number;
    rooms: { name?: string | null; points: Point[] }[];
    furniture: {
        id: string;
        type: string;
        x: number;
        z: number;
        width?: number | null;
        depth?: number | null;
        name?: string | null;
        entity?: string | null;
    }[];
    placements: { entity_id: string; x: number; z: number }[];
}

/** The words a piece is known by. */
export interface FindNames {
    /** The name of a furniture type ("Saugroboter"). */
    type(type: string): string;
    /** The name of a device ("Dreame Wohnzimmer"). */
    entity(id: string): string;
}

export interface FindRow {
    kind: 'furniture' | 'device';
    /** The furniture's ID, the device's entity. */
    id: string;
    floor: string;
    floorName: string;
    name: string;
    /** What it is beside its name: its type when it has a name of its own, the device linked to it. */
    what: string;
    /** The room it stands in, '' outside every room. */
    room: string;
    x: number;
    z: number;
    /** Half its larger side in metres, for the mark around it. */
    size: number;
    /** Everything it can be found by, in lower case. */
    search: string;
}

/** Ray casting: whether a point lies in a polygon. */
function inside(p: Point, poly: Point[]): boolean {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i];
        const [xj, zj] = poly[j];
        if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) {
            hit = !hit;
        }
    }
    return hit;
}

function area(poly: Point[]): number {
    let a = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
    }
    return Math.abs(a / 2);
}

/** The name of the room a point lies in; of rooms inside rooms the smallest. */
export function roomOf(floor: Pick<FindFloor, 'rooms'>, p: Point): string {
    const hits = floor.rooms.filter(r => r.points.length > 2 && inside(p, r.points));
    hits.sort((a, b) => area(a.points) - area(b.points));
    return hits[0]?.name?.trim() ?? '';
}

const linked = (id: string | null | undefined): id is string => !!id && id !== 'none';

/** Every piece of furniture and every device of the plan, floor by floor from the bottom, by name within a floor. */
export function findRows(floors: FindFloor[], names: FindNames): FindRow[] {
    const rows: FindRow[] = [];
    const sorted = [...floors].sort((a, b) => a.elevation - b.elevation);
    for (const floor of sorted) {
        const own: FindRow[] = [];
        for (const f of floor.furniture) {
            const type = names.type(f.type);
            const name = f.name?.trim() || type;
            const device = linked(f.entity) ? names.entity(f.entity) : '';
            const what = [name === type ? '' : type, device === name ? '' : device].filter(Boolean).join(' · ');
            const room = roomOf(floor, [f.x, f.z]);
            own.push({
                kind: 'furniture',
                id: f.id,
                floor: floor.id,
                floorName: floor.name,
                name,
                what,
                room,
                x: f.x,
                z: f.z,
                size: Math.max(f.width ?? 0, f.depth ?? 0) / 2,
                search: [name, type, device, linked(f.entity) ? f.entity : '', room, floor.name]
                    .join(' ')
                    .toLowerCase(),
            });
        }
        for (const p of floor.placements) {
            const name = names.entity(p.entity_id) || p.entity_id;
            const room = roomOf(floor, [p.x, p.z]);
            own.push({
                kind: 'device',
                id: p.entity_id,
                floor: floor.id,
                floorName: floor.name,
                name,
                what: p.entity_id,
                room,
                x: p.x,
                z: p.z,
                size: 0,
                search: [name, p.entity_id, room, floor.name].join(' ').toLowerCase(),
            });
        }
        own.sort((a, b) => a.name.localeCompare(b.name) || a.what.localeCompare(b.what));
        rows.push(...own);
    }
    return rows;
}

/** The rows that have every word of the query (in any order, any part of a word). */
export function matchRows(rows: FindRow[], query: string): FindRow[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? rows.filter(r => words.every(w => r.search.includes(w))) : rows;
}
