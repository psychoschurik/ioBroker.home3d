// The display of the 3D view as the house's default (#12): every browser keeps its display in localStorage
// (`home3d.<key>`: the room bar, the walls, the look, the pins …), so a new tablet or one whose browser forgot it starts
// as it comes. A user who may write saves the display of this browser in the project (`view_defaults` of data.json,
// ⚙ of the 3D view, patch `viewDefaults` in tasks.ts); every browser takes it over once when it opens the page after
// that (bridge.ts, before the 3D view reads its settings), and changes it on its own afterwards as before. The button
// "Standard des Hauses" takes it over again at once.

/** The keys of the display (without `home3d.`): the 3D view's menus ⚙ and "Anzeige", the glass cards, the flows. */
export const VIEW_KEYS = [
    'walls',
    'explode',
    'roof',
    'plain',
    'roombar',
    'quality',
    'markers',
    'pinSize',
    'heat',
    'theme',
    'clock',
    'accent',
    'floor_stack',
    'room_names',
    'controls',
    'keep_view',
    'angle_lock',
    'trail',
    'clean',
    'nav_wrap',
    'weather',
    'thumbs_compact',
    'flows',
    'holos',
] as const;

/** The saved display: each key's value as localStorage keeps it, null for none (the 3D view's own default). */
export interface ViewDefaults {
    /** When it was saved (ms): a browser takes over each saved display once. */
    stamp: number;
    prefs: Record<string, string | null>;
}

/** The part of localStorage used here (a stand-in in the tests). */
export interface PrefStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

const KEYS = new Set<string>(VIEW_KEYS);

/** A saved display as data.json may hold it; undefined: none or not one. */
export function readViewDefaults(value: unknown): ViewDefaults | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    const v = value as { stamp?: unknown; prefs?: unknown };
    if (typeof v.stamp !== 'number' || !Number.isFinite(v.stamp) || !v.prefs || typeof v.prefs !== 'object') {
        return undefined;
    }
    const prefs: Record<string, string | null> = {};
    for (const [key, val] of Object.entries(v.prefs as Record<string, unknown>)) {
        if (KEYS.has(key) && (val === null || (typeof val === 'string' && val.length <= 40))) {
            prefs[key] = val;
        }
    }
    return Object.keys(prefs).length ? { stamp: Math.round(v.stamp), prefs } : undefined;
}

/** The display of this browser, every key (null: not set here). */
export function currentPrefs(storage: Pick<PrefStorage, 'getItem'>): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const key of VIEW_KEYS) {
        try {
            out[key] = storage.getItem(`home3d.${key}`);
        } catch {
            out[key] = null;
        }
    }
    return out;
}

/** Where a browser notes the saved display it took over last, per project. */
export const appliedKey = (project: string): string => `home3d.view_defaults@${project}`;

/**
 * Takes the saved display over into this browser: once per saved display (its stamp), or now with `force`. True when
 * it did.
 */
export function applyViewDefaults(
    defaults: ViewDefaults | null | undefined,
    project: string,
    storage: PrefStorage,
    force = false,
): boolean {
    if (!defaults) {
        return false;
    }
    try {
        if (!force && storage.getItem(appliedKey(project)) === String(defaults.stamp)) {
            return false;
        }
        for (const [key, val] of Object.entries(defaults.prefs)) {
            if (!KEYS.has(key)) {
                continue;
            }
            if (val === null) {
                storage.removeItem(`home3d.${key}`);
            } else {
                storage.setItem(`home3d.${key}`, val);
            }
        }
        storage.setItem(appliedKey(project), String(defaults.stamp));
        return true;
    } catch {
        // storage unavailable (private mode): the 3D view starts as it comes
        return false;
    }
}
