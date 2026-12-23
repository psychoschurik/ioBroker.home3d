// How many windows, doors and gates are open and how many lights are on, per floor and for a whole project, with their
// names. The page's own logic decides (planUp and whatsUp, the functions of the 3D view from `home3d:plan`), so the
// numbers agree with what "Was ist los?" shows. Pure: main.ts reads the projects and the datapoints.
import {
    entityAreaId,
    entityName,
    isLamp,
    normalizeBuilding,
    openingEntities,
    openingState,
    pointInPolygon,
} from 'home3d:plan';
import { entities } from '../frontend/entities.js';
import type { Building, Mapping, StateObject, StateValue, StorageData } from '../frontend/model.js';
import { setPlanNames } from '../frontend/vendor-ext/plan-names.js';
import { planUp, type PlanUp, type UpPlace } from '../frontend/vendor-ext/up-input.js';
import { whatsUp } from '../frontend/vendor-ext/whats-up.js';

export interface Counts {
    /** The names of the open windows, doors and gates, with their room ("Küche Fenster"). */
    open: string[];
    /** The names of the lights that are on. */
    lightsOn: string[];
}
export interface FloorInfo {
    plan: string;
    floor: string;
    name: string;
}
export interface PlanInfo {
    plan: string;
    /** null: no name of its own (the main plan). */
    name: string | null;
}
/** A project as the counting needs it, made once per change of its `data.json`. */
export interface Project {
    /** null: no name of its own. */
    name: string | null;
    mappings: Mapping[];
    plans: (PlanInfo & { building: Building; places: UpPlace[]; lamps: Set<string> })[];
    floors: FloorInfo[];
}
export interface ProjectCounts {
    all: Counts;
    /** By `floorKey`. */
    floors: Map<string, Counts>;
}

export const floorKey = (plan: string, floor: string): string => `${plan}/${floor}`;

const TOOLS = { entityAreaId, entityName, openingEntities, openingState };
const linked = (id: unknown): id is string => typeof id === 'string' && !!id && id !== 'none';

/** Where the plan's devices stand: those placed and those that furniture (a lamp, a TV) follows. */
function placesOf(building: Building): UpPlace[] {
    const out: UpPlace[] = [];
    for (const f of building.floors) {
        const add = (id: unknown, x: number, z: number): void => {
            if (linked(id)) {
                const room = f.rooms.find(r => r.points?.length >= 3 && pointInPolygon([x, z], r.points));
                out.push({ id, floorId: f.id, roomId: room?.id ?? null });
            }
        };
        for (const p of f.placements ?? []) {
            add(p.entity_id, p.x, p.z);
        }
        for (const m of f.furniture ?? []) {
            add(m.entity, m.x, m.z);
        }
    }
    return out;
}

/** The project from its `data.json` (plans in the trash do not count); throws when it is no such file. */
export function readProject(text: string): Project {
    const data = JSON.parse(text) as StorageData;
    if (!data?.plans || typeof data.plans !== 'object' || !Array.isArray(data.mappings)) {
        throw new Error('no floor plans in it');
    }
    const plans: Project['plans'] = [];
    const floors: FloorInfo[] = [];
    for (const [plan, p] of Object.entries(data.plans)) {
        if (p.deleted_at || !Array.isArray(p.building?.floors)) {
            continue;
        }
        const building = normalizeBuilding(p.building) as Building;
        // a lamp may follow a plain switch (a relay behind the ceiling light): it counts as a light
        const lamps = new Set<string>(
            building.floors.flatMap(f =>
                f.furniture.filter(m => isLamp(String(m.type)) && linked(m.entity)).map(m => m.entity as string),
            ),
        );
        plans.push({ plan, name: p.name ?? null, building, places: placesOf(building), lamps });
        floors.push(...building.floors.map(f => ({ plan, floor: f.id, name: String(f.name || f.id) })));
    }
    return { name: data.name ?? null, mappings: data.mappings, plans, floors };
}

type Hass = { states: ReturnType<typeof entities>; entities: Record<string, unknown>; areas: object; devices: object };

function hassOf(mappings: Mapping[], states: Record<string, StateValue>, objects: Record<string, StateObject>): Hass {
    return {
        states: entities(mappings, states, objects),
        entities: Object.fromEntries(
            mappings.map(m => [m.entity_id, { entity_id: m.entity_id, area_id: m.area_id || null, name: m.name }]),
        ),
        areas: {},
        devices: {},
    };
}

const CONTACTS = new Set(['window', 'door', 'opening', 'garage_door']);
const GATES = new Set(['garage', 'gate']);

/** The datapoints whose changes can change a count: only these are subscribed, never all mapped ones. */
export function neededIds(project: Project, objects: Record<string, StateObject>): string[] {
    const hass = hassOf(project.mappings, {}, objects);
    const wanted = new Set<string>();
    for (const p of project.plans) {
        for (const id of p.lamps) {
            wanted.add(id);
        }
        for (const e of openingEntities(hass, p.building.floors).values()) {
            for (const id of [e.contact, e.contact2, e.tilt, e.tilt2, e.tiltAngle, e.cover, e.position]) {
                if (id) {
                    wanted.add(id);
                }
            }
        }
    }
    const ids = new Set<string>();
    for (const m of project.mappings) {
        const domain = m.entity_id.slice(0, m.entity_id.indexOf('.'));
        const cls = String(hass.states[m.entity_id].attributes.device_class ?? '');
        if (
            !wanted.has(m.entity_id) &&
            domain !== 'light' &&
            !(domain === 'binary_sensor' && CONTACTS.has(cls)) &&
            !(domain === 'cover' && GATES.has(cls))
        ) {
            continue;
        }
        ids.add(m.state);
        if (m.when?.id) {
            ids.add(m.when.id);
        }
        for (const value of Object.values(m.attributes ?? {})) {
            for (const b of Array.isArray(value) ? value : [value]) {
                if (b && typeof b === 'object' && typeof b.id === 'string') {
                    ids.add(b.id);
                }
            }
        }
    }
    return [...ids];
}

/** A device with its room in front, unless its name says the room already: "Küche Fenster". */
function spoken(name: string, room: string | undefined): string {
    return room && !name.toLowerCase().includes(room.toLowerCase()) ? `${room} ${name}` : name;
}

/** Counts a project; a device that stands in several of its plans counts in each of them, for the project once. */
export function countProject(
    project: Project,
    states: Record<string, StateValue>,
    objects: Record<string, StateObject>,
): ProjectCounts {
    const hass = hassOf(project.mappings, states, objects);
    const floors = new Map<string, Counts>(
        project.floors.map(f => [floorKey(f.plan, f.floor), { open: [], lightsOn: [] }]),
    );
    const ups: [Project['plans'][number], PlanUp][] = project.plans.map(p => [
        p,
        planUp(hass, p.building as any, p.places, TOOLS),
    ]);
    // a contact of a window in one plan is no loose contact for the others: its window knows whether it is inverted
    const planContacts = new Set(ups.flatMap(([, up]) => [...up.planContacts]));
    const lamps = new Set(project.plans.flatMap(p => [...p.lamps]));
    const on = Object.values(hass.states)
        .filter(st => st.state === 'on' && (st.entity_id.startsWith('light.') || lamps.has(st.entity_id)))
        .map(st => st.entity_id);
    const all: Record<keyof Counts, Map<string, { name: string; placed: boolean }>> = {
        open: new Map(),
        lightsOn: new Map(),
    };
    for (const [p, up] of ups) {
        // the names given in this plan (entityName asks them), also those of named windows and doors for their sensors
        const links = openingEntities(hass, p.building.floors as any);
        setPlanNames(p.building, () => links);
        const add = (what: keyof Counts, id: string, name: string): void => {
            const floor = up.floorOf(id);
            const counts = floor === null ? undefined : floors.get(floorKey(p.plan, floor));
            counts?.[what].push(name);
            // the name of the plan it stands in wins
            const known = all[what].get(id);
            if (!known || (!known.placed && counts)) {
                all[what].set(id, { name, placed: !!counts });
            }
        };
        for (const i of whatsUp({ ...up, planContacts, alerts: [], health: [], t: key => key })) {
            if (i.group === 'open') {
                add('open', i.entity, spoken(i.name, i.room?.name));
            }
        }
        for (const id of on) {
            const room = up.roomOf(id);
            add('lightsOn', id, spoken(up.name(id, room), room?.name));
        }
    }
    setPlanNames(null);
    const sorted = (names: Iterable<string>): string[] => [...names].sort((a, b) => a.localeCompare(b));
    for (const c of floors.values()) {
        c.open = sorted(c.open);
        c.lightsOn = sorted(c.lightsOn);
    }
    return {
        all: {
            open: sorted([...all.open.values()].map(v => v.name)),
            lightsOn: sorted([...all.lightsOn.values()].map(v => v.name)),
        },
        floors,
    };
}
