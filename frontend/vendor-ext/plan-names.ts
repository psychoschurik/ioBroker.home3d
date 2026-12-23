/**
 * The names given to devices in the plan: a placed device's "Name", else the name of the furniture it drives (a lamp
 * named "Leselampe"). Every place of the 3D view that names an entity (`entityName` of devices.ts: the room's panel,
 * the quick menu, the room bar, the warnings, the editor's lists) takes them first, not only the labels in 3D. Each
 * bundle keeps its own copy, set from the building it shows (view3d) or edits (editor). Patch `deviceNames` in tasks.ts.
 * A window, door or roof window with a name gives it to its sensors (contact, tilt, the second leaf with " 2"), also
 * to those assigned automatically by room (`links`: the openingEntities of the 3D view), so that a contact named
 * "is open" in ioBroker shows as "Fenster Küche links" (#13).
 */
interface Named {
    entity_id?: string;
    entity?: string | null;
    name?: string | null;
}
/** A window or door of the plan, with the sensors set by hand. */
interface OpeningNamed {
    id: string;
    name?: string | null;
    contact?: string | null;
    tilt?: string | null;
    contact2?: string | null;
    tilt2?: string | null;
    tilt_angle?: string | null;
}
interface FloorNames {
    placements?: Named[];
    furniture?: Named[];
    openings?: OpeningNamed[];
}
interface BuildingNames {
    floors?: FloorNames[];
    settings?: { roof?: { windows?: OpeningNamed[] | null } | null } | null;
}
/** The sensors of an opening as the 3D view assigns them (by hand or by room). */
export interface OpeningLinks {
    contact?: string | null;
    tilt?: string | null;
    contact2?: string | null;
    tilt2?: string | null;
    tiltAngle?: string | null;
}

const own = (id: string | null | undefined, name: string | null | undefined): [string, string] | null => {
    const n = typeof name === 'string' ? name.trim() : '';
    return id && id !== 'none' && n ? [id, n] : null;
};

/** The sensors of a named opening with the name each gets. */
function openingPairs(o: OpeningNamed, links: OpeningLinks | undefined): ([string, string] | null)[] {
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name) {
        return [];
    }
    const l: OpeningLinks = links ?? {
        contact: o.contact,
        tilt: o.tilt,
        contact2: o.contact2,
        tilt2: o.tilt2,
        tiltAngle: o.tilt_angle,
    };
    return [
        own(l.contact, name),
        own(l.tilt, name),
        own(l.tiltAngle, name),
        own(l.contact2, `${name} 2`),
        own(l.tilt2, `${name} 2`),
    ];
}

/**
 * Entity → its name in the plan: placed devices first, then furniture, then the sensors of named windows and doors;
 * the first name given wins. `links`: the sensors of the openings as the 3D view assigns them (else those set by hand).
 */
export function planNames(
    building: BuildingNames | null | undefined,
    links?: ReadonlyMap<string, OpeningLinks> | null,
): Map<string, string> {
    const out = new Map<string, string>();
    const floors = building?.floors ?? [];
    const pairs = [
        ...floors.flatMap(f => (f.placements ?? []).map(p => own(p.entity_id, p.name))),
        ...floors.flatMap(f => (f.furniture ?? []).map(m => own(m.entity, m.name))),
        ...floors.flatMap(f => (f.openings ?? []).flatMap(o => openingPairs(o, links?.get(o.id)))),
        ...(building?.settings?.roof?.windows ?? []).flatMap(w => openingPairs(w, undefined)),
    ];
    for (const pair of pairs) {
        if (pair && !out.has(pair[0])) {
            out.set(pair[0], pair[1]);
        }
    }
    return out;
}

let source: {
    building: BuildingNames | null | undefined;
    links?: () => ReadonlyMap<string, OpeningLinks> | null | undefined;
} = {
    building: null,
};
let names: Map<string, string> | null = null;
let namedLinks: ReadonlyMap<string, OpeningLinks> | null | undefined = null;

/**
 * The building whose names count; `links` gives the sensors of its openings as the 3D view assigns them now (asked
 * when a name is wanted: the names are worked out again when it gives another map).
 */
export function setPlanNames(
    building: BuildingNames | null | undefined,
    links?: () => ReadonlyMap<string, OpeningLinks> | null | undefined,
): void {
    source = { building, links };
    names = null;
}

/** True while `links` is asked: what it does may ask for names again (the 3D view sorts the devices of a room by them). */
let asking = false;

/** The name given to this entity in the plan; undefined: none (also while the sensors of the openings are worked out). */
export function planName(entityId: string): string | undefined {
    if (asking) {
        return undefined;
    }
    asking = true;
    try {
        const links = source.links?.() ?? null;
        if (!names || links !== namedLinks) {
            names = planNames(source.building, links);
            namedLinks = links;
        }
    } finally {
        asking = false;
    }
    return names.get(entityId);
}
