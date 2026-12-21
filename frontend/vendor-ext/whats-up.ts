// What is going on in the house, for the phone view's "Was ist los?" and the guided house check: the warnings, windows
// and doors that are open, locks that are not locked, lights and players that are on, devices out of reach or with a
// weak battery, and the notes that are due. Each with its room, the device the view flies to and, where one tap settles it, that tap. Pure: the
// 3D view hands in what it knows (frontend/vendor-ext/phone-view.ts shows it, patch `phoneView` in tasks.ts).

/** A screen as narrow as a phone's. */
export const PHONE_QUERY = '(max-width: 600px)';

/** Whether the page shows the phone view: ?phone (or ?phone=1) forces it, ?phone=0 keeps it away, else a narrow screen. */
export function isPhone(search = typeof location === 'undefined' ? '' : location.search): boolean {
    const flag = new URLSearchParams(search).get('phone');
    if (flag !== null) {
        return flag !== '0';
    }
    return typeof matchMedia === 'function' && matchMedia(PHONE_QUERY).matches;
}

/** A state as the 3D view knows it. */
export interface UpState {
    state: string;
    attributes: Record<string, unknown>;
}

/** A room of the plan (or an outdoor area acting as one). */
export interface UpRoom {
    id: string;
    floorId: string;
    name: string;
}

export interface UpInput {
    states: Record<string, UpState | undefined>;
    /** The room of an entity: its place in the plan, else its ioBroker room; null when none. */
    roomOf(entity: string): UpRoom | null;
    /** The name an entity is shown with, without the name of its room in front ("Fenster" in the Küche). */
    name(entity: string, room: UpRoom | null): string;
    /**
     * The plan's windows, doors and gates with a sensor that are not shut; `close`: the gate's or door's own drive,
     * which closes it with one tap.
     */
    openings: {
        entity: string;
        kind: 'window' | 'door' | 'garage';
        tilted: boolean;
        close: string | null;
        room: UpRoom | null;
    }[];
    /** Every contact and drive of a window, door or gate of the plan: its opening says whether it is open (inverted …). */
    planContacts: ReadonlySet<string>;
    /** The 3D view's warnings with their text (the room is in it already). */
    alerts: { kind: string; entity: string; text: string; room: UpRoom | null }[];
    /** Devices out of reach or with a weak battery (the "Technik" report). */
    health: { entity: string; problem: 'unreach' | 'battery'; battery: number | null }[];
    /** The notes that are due (notes.ts), the longest overdue first; `done`: the user may settle them. */
    notes?: { id: string; pin: string; title: string; when: string; room: UpRoom | null; done: boolean }[];
    /** A text of the 3D view. */
    t(key: string, vars?: Record<string, string | number>): string;
}

export type UpGroup = 'alert' | 'open' | 'lock' | 'on' | 'note' | 'tech';

/**
 * What one tap does: a service on the entities (lights off, lock, pause, close), or a note done (`NOTE_DOMAIN`, its ID):
 * that is no device, the 3D view changes the plan.
 */
export interface UpFix {
    domain: string;
    service: string;
    ids: string[];
    label: string;
}

export interface UpItem {
    /** The same while the thing stays open or on: the house check follows it by this. */
    key: string;
    group: UpGroup;
    /** A Material Design icon, without "mdi:". */
    icon: string;
    /** What it is: "Küche Fenster", "3 Lichter". */
    name: string;
    /** How it is: "offen", "an"; empty for a warning (its text says it). */
    status: string;
    room: UpRoom | null;
    /** The device the view flies to (for a window: its contact, the view finds the window's room). */
    entity: string;
    fix: UpFix | null;
    /** Part of the house check: open, not locked, on. */
    check: boolean;
}

export const UP_GROUPS: readonly UpGroup[] = ['alert', 'open', 'lock', 'on', 'note', 'tech'];
export const NOTE_DOMAIN = 'home3d';

/** Contacts that tell an open window, door or gate. */
const OPENING_CLASSES: Record<string, 'window' | 'door' | 'garage'> = {
    window: 'window',
    door: 'door',
    opening: 'door',
    garage_door: 'garage',
};
const OPENING_ICON = { window: 'window-open-variant', door: 'door-open', garage: 'garage-open-variant' } as const;
const UNLOCKED = new Set(['unlocked', 'open', 'opening', 'unlocking', 'jammed']);
const GATES = new Set(['garage', 'gate']);

const domainOf = (id: string): string => id.slice(0, id.indexOf('.'));
const classOf = (st: UpState): string =>
    typeof st.attributes.device_class === 'string' ? st.attributes.device_class : '';

/** Everything worth a look, warnings first, then open, not locked, on, the due notes and the devices' problems. */
export function whatsUp(input: UpInput): UpItem[] {
    const { states, t } = input;
    const out: UpItem[] = [];
    for (const a of input.alerts) {
        out.push({
            key: `alert:${a.kind}:${a.entity}`,
            group: 'alert',
            icon: 'alert',
            name: a.text,
            status: '',
            room: a.room,
            entity: a.entity,
            fix: null,
            check: false,
        });
    }
    const listed = new Set<string>();
    const open = (
        entity: string,
        kind: 'window' | 'door' | 'garage',
        tilted: boolean,
        room: UpRoom | null,
        close: string | null,
    ): void => {
        if (listed.has(entity)) {
            return;
        }
        listed.add(entity);
        out.push({
            key: `open:${entity}`,
            group: 'open',
            icon: OPENING_ICON[kind],
            name: input.name(entity, room),
            status: t(tilted ? 'up_tilted' : 'up_open'),
            room,
            entity,
            fix: close ? { domain: 'cover', service: 'close_cover', ids: [close], label: t('up_close') } : null,
            check: true,
        });
    };
    for (const o of input.openings) {
        open(o.entity, o.kind, o.tilted, o.room, o.close);
    }
    // the lights on, one item per room (all off with one tap); a light without a room stands alone
    const lights = new Map<string, { room: UpRoom | null; ids: string[] }>();
    for (const [id, st] of Object.entries(states)) {
        if (!st) {
            continue;
        }
        const domain = domainOf(id);
        if (domain === 'binary_sensor') {
            const kind = OPENING_CLASSES[classOf(st)];
            if (kind && st.state === 'on' && !input.planContacts.has(id)) {
                open(id, kind, false, input.roomOf(id), null);
            }
        } else if (domain === 'cover') {
            // a garage door or a gate standing open (blinds and awnings are no worry); one of the plan is there already
            const gate = GATES.has(classOf(st));
            if (gate && !input.planContacts.has(id) && (st.state === 'open' || st.state === 'opening')) {
                open(id, 'garage', false, input.roomOf(id), id);
            }
        } else if (domain === 'lock') {
            if (UNLOCKED.has(st.state)) {
                out.push({
                    key: `lock:${id}`,
                    group: 'lock',
                    icon: 'lock-open-variant',
                    name: input.name(id, input.roomOf(id)),
                    status: t(st.state === 'jammed' ? 'up_jammed' : 'up_unlocked'),
                    room: input.roomOf(id),
                    entity: id,
                    fix:
                        st.state === 'jammed'
                            ? null
                            : { domain: 'lock', service: 'lock', ids: [id], label: t('up_lock') },
                    check: true,
                });
            }
        } else if (domain === 'light') {
            if (st.state === 'on') {
                const room = input.roomOf(id);
                const key = room ? room.id : `#${id}`;
                const g = lights.get(key) ?? { room, ids: [] };
                g.ids.push(id);
                lights.set(key, g);
            }
        } else if (domain === 'media_player') {
            if (st.state === 'playing') {
                out.push({
                    key: `on:media:${id}`,
                    group: 'on',
                    icon: 'play-circle',
                    name: input.name(id, input.roomOf(id)),
                    status: t('up_playing'),
                    room: input.roomOf(id),
                    entity: id,
                    fix: { domain: 'media_player', service: 'media_pause', ids: [id], label: t('up_pause') },
                    check: true,
                });
            }
        }
    }
    for (const [key, g] of lights) {
        out.push({
            key: `on:light:${key}`,
            group: 'on',
            icon: 'lightbulb-on',
            name: g.ids.length === 1 ? input.name(g.ids[0], g.room) : t('up_lights', { n: g.ids.length }),
            status: t('up_on'),
            room: g.room,
            entity: g.ids[0],
            fix: { domain: 'light', service: 'turn_off', ids: g.ids, label: t('up_off') },
            check: true,
        });
    }
    for (const n of input.notes ?? []) {
        out.push({
            key: `note:${n.id}`,
            group: 'note',
            icon: 'pin',
            name: n.title,
            status: n.when,
            room: n.room,
            entity: n.pin,
            fix: n.done ? { domain: NOTE_DOMAIN, service: 'note_done', ids: [n.id], label: t('note_done') } : null,
            // a task, nothing to settle before leaving the house
            check: false,
        });
    }
    for (const h of input.health) {
        out.push({
            key: `tech:${h.entity}`,
            group: 'tech',
            icon: h.problem === 'unreach' ? 'wifi-off' : 'battery-alert-variant-outline',
            name: input.name(h.entity, input.roomOf(h.entity)),
            status:
                h.problem === 'unreach'
                    ? t('up_unreach')
                    : h.battery !== null
                      ? t('up_battery', { n: h.battery })
                      : t('up_battery_low'),
            room: input.roomOf(h.entity),
            entity: h.entity,
            fix: null,
            check: false,
        });
    }
    // per group by room, then by name; warnings and notes keep their order
    const rank = (g: UpGroup): number => UP_GROUPS.indexOf(g);
    const where = (i: UpItem): string => i.room?.name ?? '￿';
    return out.sort((a, b) =>
        a.group !== b.group
            ? rank(a.group) - rank(b.group)
            : a.group === 'alert' || a.group === 'note'
              ? 0
              : where(a).localeCompare(where(b)) || a.name.localeCompare(b.name),
    );
}

/** The taps of several items at once ("Alle aus"): one per service, with all their entities. */
export function fixAll(items: readonly UpItem[]): UpFix[] {
    const by = new Map<string, UpFix>();
    for (const i of items) {
        if (!i.fix) {
            continue;
        }
        const key = `${i.fix.domain}.${i.fix.service}`;
        const f = by.get(key);
        if (f) {
            f.ids = [...new Set([...f.ids, ...i.fix.ids])];
        } else {
            by.set(key, { ...i.fix, ids: [...i.fix.ids] });
        }
    }
    return [...by.values()];
}

/** The house check's steps: what is open, not locked or on, in the order of the list. */
export function checkItems(items: readonly UpItem[]): UpItem[] {
    return items.filter(i => i.check);
}

/** A running house check: the steps it started with, where it is, and which of them are settled now. */
export interface CheckRun {
    steps: UpItem[];
    index: number;
}

/** Whether a step is settled: closed, locked or off since the check started (it left the list). */
export function settled(step: UpItem, now: readonly UpItem[]): boolean {
    return !now.some(i => i.key === step.key);
}

/** The step as it is now: the live item (its count of lights may have changed), else the one the check began with. */
export function stepNow(step: UpItem, now: readonly UpItem[]): UpItem {
    return now.find(i => i.key === step.key) ?? step;
}
