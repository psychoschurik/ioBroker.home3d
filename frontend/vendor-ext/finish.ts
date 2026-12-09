// Colour and material of a piece of furniture (its field `finish`): the homely styles ("Wohnlich", "Hygge" …) draw its
// cover or front, its wood, its light parts (mattress, worktop, ceramics) and its metal in the colours chosen; the neon
// styles keep their own. Furniture is built from a few colour roles (viewer/furniture.ts, the packs' parts too): each
// role belongs to a group, takes the group's colour and draws its top faces a little lighter. Patch `furnitureFinish`
// in tasks.ts; the editor's fields are finish-form.ts.

export type FinishGroup = 'color' | 'wood' | 'light' | 'metal';
export type Finish = Partial<Record<FinishGroup, string | null>>;

export const FINISH_GROUPS: readonly FinishGroup[] = ['color', 'wood', 'light', 'metal'];

/** The colour roles of furniture: their group, and how much lighter than its colour they are drawn (0 … 1). */
const ROLES: Record<string, readonly [FinishGroup, number]> = {
    body: ['color', 0],
    bodyTop: ['color', 0.07],
    fabric: ['color', 0],
    fabricTop: ['color', 0.1],
    cushion: ['color', 0.14],
    wood: ['wood', 0],
    woodTop: ['wood', 0.1],
    white: ['light', 0],
    whiteTop: ['light', 0.05],
    metal: ['metal', 0],
};

/** The colour a group shows while nothing is chosen (the homely styles' own). */
export const FINISH_DEFAULTS: Record<FinishGroup, string> = {
    color: '#8e97a5',
    wood: '#a67a52',
    light: '#edebe7',
    metal: '#9da3ab',
};

/** Materials to pick per group: a text key (`finish_<name>`) and its colour. */
export const FINISH_PRESETS: Record<FinishGroup, readonly (readonly [string, string])[]> = {
    color: [
        ['linen', '#d8cfc0'],
        ['light_grey', '#b9bec5'],
        ['anthracite', '#4b5058'],
        ['navy', '#2f4466'],
        ['sage', '#8fa48b'],
        ['mustard', '#c49a3a'],
        ['terracotta', '#b0613f'],
        ['cognac', '#8b5a36'],
        ['white', '#eeebe6'],
        ['black', '#2b2c2f'],
    ],
    wood: [
        ['birch', '#dcc29a'],
        ['oak', '#b48a5c'],
        ['walnut', '#6e4a32'],
        ['wenge', '#3d2c23'],
        ['white', '#eeebe6'],
        ['grey', '#8c8f93'],
        ['black', '#2b2c2f'],
    ],
    light: [
        ['white', '#f2f0ec'],
        ['cream', '#ece2cf'],
        ['concrete', '#9b9a96'],
        ['oak', '#b48a5c'],
        ['granite', '#3b3c3f'],
        ['black', '#2b2c2f'],
    ],
    metal: [
        ['steel', '#b9bec4'],
        ['black', '#2d2f33'],
        ['brass', '#b8953f'],
        ['copper', '#b06b45'],
        ['white', '#eeebe6'],
    ],
};

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** A colour mixed towards white by k (0 … 1). */
export function lighten(c: number, k: number): number {
    if (k <= 0) {
        return c;
    }
    const ch = (s: number): number => {
        const v = (c >> s) & 255;
        return Math.round(v + (255 - v) * k) << s;
    };
    return ch(16) | ch(8) | ch(0);
}

/** The group of a colour role, null for roles that keep their colour (dark parts, glass, plants, accents). */
export function groupOf(role: string): FinishGroup | null {
    return ROLES[role]?.[0] ?? null;
}

/** The colour a role is drawn in with this finish, null: its own. */
export function finishColor(finish: Finish | null | undefined, role: string): number | null {
    const r = ROLES[role];
    const hex = r && finish ? finish[r[0]] : null;
    return isHex(hex) ? lighten(parseInt(hex.slice(1), 16), r[1]) : null;
}

/** A finish as it is kept: only the groups with a colour; null when none is left. */
export function cleanFinish(finish: Finish | null | undefined): Finish | null {
    const out: Finish = {};
    for (const g of FINISH_GROUPS) {
        const v = finish?.[g];
        if (isHex(v)) {
            out[g] = v.toLowerCase();
        }
    }
    return Object.keys(out).length ? out : null;
}

/** The finish of the item being drawn (null: none), and the roles read while recording. */
let current: Finish | null = null;
let recording: Set<string> | null = null;

/**
 * The furniture's colour table: while an item with a finish is drawn in a homely style, its roles answer with the
 * finish's colours; while recording, every role read is noted.
 */
export function finishTable<T extends object>(table: T, natural: () => boolean): T {
    return new Proxy(table, {
        get(t, k): unknown {
            if (typeof k === 'string') {
                recording?.add(k);
                if (current && natural()) {
                    const c = finishColor(current, k);
                    if (c !== null) {
                        return c;
                    }
                }
            }
            return Reflect.get(t, k);
        },
    });
}

/** A drawing function that draws its item (argument `at`) in the item's finish. */
export function withFinish<A extends unknown[], R>(fn: (...a: A) => R, at: number): (...a: A) => R {
    return (...a: A): R => {
        const before = current;
        const item = a[at] as { finish?: Finish | null } | null | undefined;
        current = item?.finish ?? null;
        try {
            return fn(...a);
        } finally {
            current = before;
        }
    };
}

/** The groups an item is drawn with: `draw` builds it once, the roles it reads are noted. */
export function recordGroups(draw: () => void): FinishGroup[] {
    const before = recording;
    const roles = new Set<string>();
    recording = roles;
    try {
        draw();
    } catch {
        // an item that cannot be drawn without its view offers nothing
    } finally {
        recording = before;
    }
    const groups = new Set([...roles].map(groupOf));
    return FINISH_GROUPS.filter(g => groups.has(g));
}
