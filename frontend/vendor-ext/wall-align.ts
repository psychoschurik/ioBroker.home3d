// Where an interior wall stands on its room edge (#40, tasks.ts patches geometry/walls.ts and the editor): an interior
// wall that continues an outer wall in line sits flush with that wall's inner face, all of it in one of its two rooms.
// That suits walls meant to be flush, but a room that is only deeper than its neighbour moves the wall too. A room may
// say per edge that its wall stays centred: `wall_centered` (index = edge; true: centred, else as the rule has it).

/** The room edge a wall comes from. */
export interface EdgeSource {
    room_id: string;
    edge: number;
}

interface RoomLike {
    id: string;
    points: readonly unknown[];
    wall_centered?: (boolean | null)[] | null;
}

interface WallLike {
    left: number;
    right: number;
    exterior: boolean;
    free?: string;
    sources: readonly EdgeSource[];
}

/** Whether a wall stays centred on its room edge: one of the rooms it belongs to says so on that edge. */
export function staysCentred(sources: readonly EdgeSource[], rooms: readonly RoomLike[]): boolean {
    return sources.some(s => rooms.find(r => r.id === s.room_id)?.wall_centered?.[s.edge] === true);
}

/** An edge of a room whose interior wall is flush with an outer wall, or kept centred by hand. */
export interface AlignRow {
    centred: boolean;
    /** The room edges of its walls, the other room's too: the setting of either counts. */
    sources: EdgeSource[];
}

/** The edges of a room that have the choice: edge → what it is now. `walls`: the floor's walls as they are drawn. */
export function alignRows(
    walls: readonly WallLike[],
    roomId: string,
    rooms: readonly RoomLike[],
): Map<number, AlignRow> {
    const rows = new Map<number, AlignRow>();
    for (const w of walls) {
        if (w.exterior || w.free) {
            continue;
        }
        const centred = staysCentred(w.sources, rooms);
        if (!centred && w.left > 1e-9 && w.right > 1e-9) {
            // centred by itself: nothing to choose
            continue;
        }
        for (const s of w.sources) {
            if (s.room_id !== roomId) {
                continue;
            }
            const row = rows.get(s.edge) ?? { centred: false, sources: [] };
            row.centred ||= centred;
            for (const o of w.sources) {
                if (!row.sources.some(x => x.room_id === o.room_id && x.edge === o.edge)) {
                    row.sources.push({ room_id: o.room_id, edge: o.edge });
                }
            }
            rows.set(s.edge, row);
        }
    }
    return rows;
}

/**
 * Sets the choice on an edge of a room (`rooms` are changed): centred is kept on this edge; flush takes it away from
 * every room edge of the wall (`sources`), as the other room may have set it.
 */
export function setCentred(
    rooms: RoomLike[],
    roomId: string,
    edge: number,
    sources: readonly EdgeSource[],
    on: boolean,
): void {
    const put = (id: string, i: number, v: true | null): void => {
        const r = rooms.find(x => x.id === id);
        if (!r || i < 0 || i >= r.points.length) {
            return;
        }
        const list: (boolean | null)[] = (r.wall_centered ?? []).slice(0, r.points.length);
        while (list.length < r.points.length) {
            list.push(null);
        }
        list[i] = v;
        if (list.some(x => x === true)) {
            r.wall_centered = list.map(x => (x === true ? true : null));
        } else {
            delete r.wall_centered;
        }
    };
    if (on) {
        put(roomId, edge, true);
        return;
    }
    for (const s of [{ room_id: roomId, edge }, ...sources]) {
        put(s.room_id, s.edge, null);
    }
}
