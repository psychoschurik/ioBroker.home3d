// What "Was ist los?" (whats-up.ts) and the counts of the adapter's process (src/counts.ts) know of a floor plan: which
// room and floor a device is in, and which of the plan's windows, doors and gates are not shut. One place for both, so
// the numbers in `home3d.0.counts` say the same as the page. Pure: the functions of the 3D view's devices.ts are handed
// in, since the page and the process each have their own copy of it in their bundle.
import type { UpInput, UpRoom, UpState } from './whats-up.js';

interface HassLike {
    states: Record<string, UpState | undefined>;
}
interface OpeningLike {
    id: string;
    type: string;
    room_id: string;
}
interface FloorLike {
    id: string;
    rooms: { id: string; name: string; area_id?: string | null }[];
    openings: OpeningLike[];
}
export interface BuildingLike {
    floors: FloorLike[];
}
/** The datapoints of a window, door or gate (`OpeningEntities` of devices.ts). */
export interface OpeningLinks {
    cover: string | null;
    contact: string | null;
    tilt: string | null;
    contact2?: string | null;
    tilt2?: string | null;
    tiltAngle?: string | null;
    position?: string | null;
}
interface OpeningStateLike {
    open: number;
    open2: number;
    tilt: number;
    tilt2: number;
    cover: number | null;
    sensed: boolean;
}
/** The functions of the 3D view's devices.ts this needs. */
export interface PlanTools<H> {
    entityAreaId(hass: H, id: string): string | null;
    entityName(hass: H, id: string, areaName?: string): string;
    openingEntities(hass: H, floors: readonly any[]): Map<string, OpeningLinks>;
    openingState(hass: H, e: any, type: any): OpeningStateLike;
}
/** Where a device stands in the plan. */
export interface UpPlace {
    id: string;
    floorId: string;
    roomId: string | null;
}

export type PlanUp = Pick<UpInput, 'states' | 'roomOf' | 'name' | 'openings' | 'planContacts'> & {
    /** The floor of a device: where it (or the window it belongs to) stands, else its room's; null when none. */
    floorOf(entity: string): string | null;
};

/** `links`: the windows' datapoints when the caller has them already. */
export function planUp<H extends HassLike>(
    hass: H,
    building: BuildingLike,
    places: readonly UpPlace[],
    tools: PlanTools<H>,
    links: ReadonlyMap<string, OpeningLinks> = tools.openingEntities(hass, building.floors),
): PlanUp {
    const rooms = new Map<string, UpRoom>();
    const byArea = new Map<string, UpRoom>();
    for (const f of building.floors) {
        for (const r of f.rooms) {
            const room = { id: r.id, floorId: f.id, name: r.name };
            rooms.set(r.id, room);
            if (r.area_id && !byArea.has(r.area_id)) {
                byArea.set(r.area_id, room);
            }
        }
    }
    // a device placed in the plan is in the room it stands in, else in the room of its ioBroker room
    const placed = new Map<string, string>();
    const floors = new Map<string, string>();
    for (const p of places) {
        if (p.roomId && !placed.has(p.id)) {
            placed.set(p.id, p.roomId);
        }
        if (!floors.has(p.id)) {
            floors.set(p.id, p.floorId);
        }
    }
    const roomOf = (id: string): UpRoom | null => {
        const r = placed.get(id);
        const room = r && rooms.get(r);
        if (room) {
            return room;
        }
        const area = tools.entityAreaId(hass, id);
        return (area && byArea.get(area)) || null;
    };
    const known = (id: string | null | undefined): id is string => {
        const st = id ? hass.states[id] : undefined;
        return !!st && st.state !== 'unavailable' && st.state !== 'unknown';
    };
    const openings: UpInput['openings'] = [];
    const planContacts = new Set<string>();
    for (const f of building.floors) {
        for (const o of f.openings) {
            const e = links.get(o.id);
            if (!e) {
                continue;
            }
            const sensors = [e.contact, e.tilt, e.contact2, e.tilt2].filter((x): x is string => !!x);
            for (const s of sensors) {
                planContacts.add(s);
                floors.set(s, f.id);
            }
            const kind = o.type === 'garage' ? 'garage' : o.type === 'door' ? 'door' : 'window';
            // the gate's or door's own drive closes it (a blind over a window does not)
            const cls = e.cover ? hass.states[e.cover]?.attributes.device_class : undefined;
            const drives =
                kind === 'garage' ||
                (kind === 'door' && typeof cls === 'string' && ['garage', 'gate', 'door'].includes(cls));
            const drive = e.cover?.startsWith('cover.') && drives ? e.cover : null;
            if (drive) {
                planContacts.add(drive);
                floors.set(drive, f.id);
            }
            // a door without a sensor is only drawn open; a sensor without a value says nothing
            if (!sensors.some(known) && !known(drive) && !known(e.tiltAngle)) {
                continue;
            }
            const s = tools.openingState(hass, e, o.type);
            if (!s.sensed) {
                continue;
            }
            const open = kind === 'garage' ? s.cover !== null && s.cover < 0.5 : s.open > 0 || s.open2 > 0;
            const tilted = !open && (s.tilt > 0 || s.tilt2 > 0);
            if (!open && !tilted) {
                continue;
            }
            const entity = sensors.find(known) ?? drive ?? e.tiltAngle ?? sensors[0];
            floors.set(entity, f.id);
            openings.push({ entity, kind, tilted, close: drive, room: rooms.get(o.room_id) ?? null });
        }
    }
    return {
        states: hass.states,
        roomOf,
        floorOf: id => floors.get(id) ?? roomOf(id)?.floorId ?? null,
        // without the room's name in front: "Fenster" in the Küche
        name: (id, room) => tools.entityName(hass, id, (room ?? roomOf(id))?.name),
        openings,
        planContacts,
    };
}
