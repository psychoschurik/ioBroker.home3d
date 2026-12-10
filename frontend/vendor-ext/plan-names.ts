/**
 * The names given to devices in the plan: a placed device's "Name", else the name of the furniture it drives (a lamp
 * named "Leselampe"). Every place of the 3D view that names an entity (`entityName` of devices.ts: the room's panel,
 * the quick menu, the room bar, the warnings, the editor's lists) takes them first, not only the labels in 3D. Each
 * bundle keeps its own copy, set from the building it shows (view3d) or edits (editor). Patch `deviceNames` in tasks.ts.
 */
interface Named {
    entity_id?: string;
    entity?: string | null;
    name?: string | null;
}
interface FloorNames {
    placements?: Named[];
    furniture?: Named[];
}

const own = (id: string | null | undefined, name: string | null | undefined): [string, string] | null => {
    const n = typeof name === 'string' ? name.trim() : '';
    return id && id !== 'none' && n ? [id, n] : null;
};

/** Entity → its name in the plan: placed devices first, then furniture; the first name given wins. */
export function planNames(building: { floors?: FloorNames[] } | null | undefined): Map<string, string> {
    const out = new Map<string, string>();
    const floors = building?.floors ?? [];
    const pairs = [
        ...floors.flatMap(f => (f.placements ?? []).map(p => own(p.entity_id, p.name))),
        ...floors.flatMap(f => (f.furniture ?? []).map(m => own(m.entity, m.name))),
    ];
    for (const pair of pairs) {
        if (pair && !out.has(pair[0])) {
            out.set(pair[0], pair[1]);
        }
    }
    return out;
}

let names = new Map<string, string>();

export function setPlanNames(building: { floors?: FloorNames[] } | null | undefined): void {
    names = planNames(building);
}

/** The name given to this entity in the plan; undefined: none. */
export function planName(entityId: string): string | undefined {
    return names.get(entityId);
}
