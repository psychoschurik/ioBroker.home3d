// The furniture builder (Baukasten) of the editor: a piece described by a few measures and choices, its recipe, turned
// here into the parts of the 3D view's pack format. The recipes are kept in the project (`kit` of data.json) and served
// by the store's `packs/list` as the pack "Own furniture"; a piece in the plan has the type `pack:home3d.own:<id>`, so a
// changed recipe changes every piece of it. Pure: shared by the store and the editor, tested in test/kit-data.test.ts.

export const KIT_PACK = 'home3d.own';
/** The ID of a piece: its name in letters (freeKitId). */
export const KIT_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const KIT_MAX = 200;

export type KitKind = 'cabinet' | 'kitchen' | 'shelf' | 'table' | 'lamp' | 'device';
export type KitBase = 'none' | 'plinth' | 'legs';
export type KitHandle = 'bar' | 'knob' | 'none';
export type KitTop = 'rect' | 'round';
export type KitStand = 'legs' | 'column';
export type KitLight = 'floor' | 'table' | 'pendant' | 'wall';

export const KIT_KINDS: readonly KitKind[] = ['cabinet', 'kitchen', 'shelf', 'table', 'lamp', 'device'];
export const KIT_BASES: readonly KitBase[] = ['none', 'plinth', 'legs'];
export const KIT_HANDLES: readonly KitHandle[] = ['bar', 'knob', 'none'];
export const KIT_TOPS: readonly KitTop[] = ['rect', 'round'];
export const KIT_STANDS: readonly KitStand[] = ['legs', 'column'];
export const KIT_LIGHTS: readonly KitLight[] = ['floor', 'table', 'pendant', 'wall'];

/** Kitchen unit: under the worktop, on the wall, or a tall one. */
export type KitUnit = 'base' | 'wall' | 'tall';
/** What a row of a kitchen unit's front is: `panel` is a blind front without a handle, `open` an open compartment. */
export type KitRowKind = 'drawer' | 'door' | 'flap' | 'panel' | 'open' | 'oven' | 'dishwasher';
/** What is let into the worktop. */
export type KitInset = 'none' | 'sink' | 'hob';
export const KIT_UNITS: readonly KitUnit[] = ['base', 'wall', 'tall'];
export const KIT_ROWS: readonly KitRowKind[] = ['drawer', 'door', 'flap', 'panel', 'open', 'oven', 'dishwasher'];
export const KIT_INSETS: readonly KitInset[] = ['none', 'sink', 'hob'];
export const KIT_ROWS_MAX = 8;
/** Rows that can be split side by side, and into how many. */
export const KIT_ROW_SPLIT = 4;

/** One row of a kitchen unit's front. */
export interface KitRow {
    kind: KitRowKind;
    /** Its height (cm); 0: it shares what the rows with a height leave. */
    h: number;
    /** Fronts side by side (doors, drawers, flaps, panels). */
    n: number;
}

/** What only a kitchen unit has. Sizes in centimetres, to the millimetre. */
export interface KitKitchen {
    unit: KitUnit;
    /** The front from top to bottom. */
    rows: KitRow[];
    /** Height of the plinth (0: none) and its colour. */
    plinth: number;
    plinthColor: string;
    /** Without a plinth of its own the unit stands on a neighbour's, which goes on under it (`plinthL`, `plinthR`). */
    ownPlinth: boolean;
    plinthL: number;
    plinthR: number;
    /** Thickness of the worktop, part of the height (0: none), and how far it reaches out over the fronts. */
    worktop: number;
    overhang: number;
    topColor: string;
    /**
     * Without a worktop of its own the unit ends below the one of a neighbour, whose worktop reaches over it: `overL`
     * and `overR` at its sides, into a corner too. The height stays that of the finished worktop.
     */
    ownTop: boolean;
    overL: number;
    overR: number;
    inset: KitInset;
    /** A sink's draining board at the left and the right of its bowl, as far as the worktop reaches (0: none). */
    drainL: number;
    drainR: number;
    /** The handles of doors lie across, like those of drawers; a single door has its handle at the left. */
    gripAcross: boolean;
    gripLeft: boolean;
    /** Filler panels at the left and the right, part of the width. */
    fillL: number;
    fillR: number;
    /** Wall unit: its bottom above the floor. */
    y: number;
}
/** The colours offered: palette roles, which follow the look of the plan; an own colour is "#rrggbb". */
export const KIT_COLORS = ['white', 'wood', 'dark', 'metal', 'fabric', 'glass', 'accent'] as const;

/** What the builder's form holds. Sizes in centimetres. */
export interface KitRecipe {
    kind: KitKind;
    name: string;
    w: number;
    d: number;
    h: number;
    /** Cabinet: doors side by side above the drawers. */
    doors: number;
    /** Cabinet: drawers one above the other at the bottom (the whole front without doors). */
    drawers: number;
    /** Shelf: boards between the bottom and the top. */
    boards: number;
    /** Cabinet and shelf: what they stand on. */
    base: KitBase;
    handle: KitHandle;
    /** Shelf: a back panel. */
    back: boolean;
    /** Table: the top's shape and what carries it. */
    top: KitTop;
    stand: KitStand;
    /** Lamp: how it stands or hangs. */
    light: KitLight;
    /** Device: a screen on its front, which shows the linked media player. */
    screen: boolean;
    /** Device: hangs on a wall instead of standing on the floor. */
    wall: boolean;
    /** Colours: the body or frame, and the fronts, the top, the boards or the shade. */
    body: string;
    front: string;
    /** Kitchen unit only. */
    kitchen?: KitKitchen;
}

/** The pack format's part and item, as far as the builder makes them (see src-www/src/packs.ts). */
export interface KitPart {
    shape: 'box' | 'cyl' | 'loft';
    x: number;
    z: number;
    w: number;
    d: number;
    y: number;
    h: number;
    color: string;
    edges?: boolean | 'faint';
    glow?: boolean;
    screen?: boolean;
    tw?: number;
    td?: number;
    axis?: 'z';
}
export interface KitItem {
    id: string;
    name: Record<string, string>;
    size: [number, number, number];
    parts: KitPart[];
    electric?: boolean;
    mount?: 'surface' | 'wall' | 'ceiling';
    wall_y?: number;
    surface?: boolean;
    light?: KitLight;
    group?: string;
    /** The recipe it was built from, so that the builder can open it again (the 3D view ignores it). */
    recipe: KitRecipe;
}

/** A common kitchen unit of each kind. */
function newKitchen(unit: KitUnit): KitKitchen {
    return {
        unit,
        rows:
            unit === 'wall'
                ? [{ kind: 'door', h: 0, n: 1 }]
                : unit === 'tall'
                  ? [
                        { kind: 'flap', h: 40, n: 1 },
                        { kind: 'door', h: 0, n: 1 },
                        { kind: 'door', h: 0, n: 1 },
                        { kind: 'drawer', h: 30, n: 1 },
                    ]
                  : [
                        { kind: 'drawer', h: 15, n: 1 },
                        { kind: 'door', h: 0, n: 1 },
                    ],
        plinth: unit === 'wall' ? 0 : 10,
        plinthColor: 'dark',
        ownPlinth: true,
        plinthL: 0,
        plinthR: 0,
        worktop: unit === 'base' ? 4 : 0,
        overhang: unit === 'base' ? 2 : 0,
        topColor: 'dark',
        ownTop: true,
        overL: 0,
        overR: 0,
        inset: 'none',
        drainL: 0,
        drainR: 0,
        gripAcross: false,
        gripLeft: false,
        fillL: 0,
        fillR: 0,
        y: 140,
    };
}
const UNIT_SIZES: Record<KitUnit, [number, number, number]> = {
    base: [60, 60, 90],
    wall: [60, 35, 70],
    tall: [60, 60, 210],
};

const DEFAULTS: Record<KitKind, Omit<KitRecipe, 'kind' | 'name'>> = {
    cabinet: base({
        w: 120,
        d: 45,
        h: 80,
        doors: 2,
        drawers: 1,
        base: 'plinth',
        handle: 'bar',
        body: 'white',
        front: 'wood',
    }),
    kitchen: base({ w: 60, d: 60, h: 90, handle: 'bar', body: 'white', front: 'white', kitchen: newKitchen('base') }),
    shelf: base({ w: 80, d: 35, h: 180, boards: 4, back: true, body: 'wood', front: 'wood' }),
    table: base({ w: 140, d: 80, h: 75, body: 'metal', front: 'wood' }),
    lamp: base({ w: 40, d: 40, h: 160, body: 'metal', front: 'white' }),
    device: base({ w: 60, d: 60, h: 85, screen: true, body: 'white', front: 'dark' }),
};

function base(over: Partial<Omit<KitRecipe, 'kind' | 'name'>>): Omit<KitRecipe, 'kind' | 'name'> {
    return {
        w: 80,
        d: 40,
        h: 80,
        doors: 0,
        drawers: 0,
        boards: 0,
        base: 'none',
        handle: 'none',
        back: false,
        top: 'rect',
        stand: 'legs',
        light: 'floor',
        screen: false,
        wall: false,
        body: 'white',
        front: 'wood',
        ...over,
    };
}

/** The measures of a common lamp of each kind. */
const LAMP_SIZES: Record<KitLight, [number, number, number]> = {
    floor: [40, 40, 160],
    table: [25, 25, 45],
    pendant: [40, 40, 60],
    wall: [20, 15, 25],
};

/** A fresh recipe of a kind, with the measures of a common piece. */
export function newRecipe(kind: KitKind, name = ''): KitRecipe {
    return structuredClone({ kind, name, ...DEFAULTS[kind] });
}

/** Another kind: the name and the colours stay, the measures become that kind's. The kind it has changes nothing. */
export function switchKind(r: KitRecipe, kind: KitKind): KitRecipe {
    if (r.kind === kind) {
        return r;
    }
    return { ...newRecipe(kind, r.name), body: r.body, front: r.front };
}

/** Another lamp: its common measures. */
export function switchLight(r: KitRecipe, light: KitLight): KitRecipe {
    const [w, d, h] = LAMP_SIZES[light];
    return { ...r, light, w, d, h };
}

/** Another kitchen unit: its common measures and front; the worktop's colour stays. */
export function switchUnit(r: KitRecipe, unit: KitUnit): KitRecipe {
    if (r.kitchen?.unit === unit) {
        return r;
    }
    const [w, d, h] = UNIT_SIZES[unit];
    const kitchen = newKitchen(unit);
    return { ...r, w, d, h, kitchen: { ...kitchen, topColor: r.kitchen?.topColor ?? kitchen.topColor } };
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
    (list as readonly unknown[]).includes(v) ? (v as T) : fallback;
const color = (v: unknown, fallback: string): string =>
    typeof v === 'string' && ((KIT_COLORS as readonly string[]).includes(v) || /^#[0-9a-f]{6}$/i.test(v))
        ? v.toLowerCase()
        : fallback;

/** Centimetres to the millimetre. */
const mm = (v: unknown, lo: number, hi: number, fallback: number): number =>
    Math.round(clamp(v, lo, hi, fallback) * 10) / 10;

function cleanKitchen(raw: unknown): KitKitchen {
    const k = (raw && typeof raw === 'object' ? raw : {}) as Partial<KitKitchen>;
    const unit = pick(k.unit, KIT_UNITS, 'base');
    const def = newKitchen(unit);
    const rows = Array.isArray(k.rows) ? (k.rows as unknown[]) : def.rows;
    // only a base unit has a worktop, and may leave it to a neighbour
    const ownTop = unit !== 'base' || k.ownTop !== false;
    const top = unit === 'base' && ownTop;
    const ownPlinth = unit === 'wall' || k.ownPlinth !== false;
    const foot = unit !== 'wall' && ownPlinth;
    return {
        unit,
        rows: rows
            .filter((v): v is Partial<KitRow> => !!v && typeof v === 'object')
            .slice(0, KIT_ROWS_MAX)
            .map(v => {
                const kind = pick(v.kind, KIT_ROWS, 'door');
                const single = kind === 'oven' || kind === 'dishwasher' || kind === 'open';
                return { kind, h: mm(v.h, 0, 300, 0), n: single ? 1 : Math.round(clamp(v.n, 1, KIT_ROW_SPLIT, 1)) };
            }),
        plinth: unit === 'wall' ? 0 : mm(k.plinth, 0, 40, def.plinth),
        plinthColor: color(k.plinthColor, def.plinthColor),
        ownPlinth,
        plinthL: foot ? mm(k.plinthL, 0, 300, 0) : 0,
        plinthR: foot ? mm(k.plinthR, 0, 300, 0) : 0,
        worktop: unit === 'base' ? mm(k.worktop, 0, 15, def.worktop) : 0,
        overhang: unit === 'base' ? mm(k.overhang, 0, 40, def.overhang) : 0,
        topColor: color(k.topColor, def.topColor),
        ownTop,
        overL: top ? mm(k.overL, 0, 300, 0) : 0,
        overR: top ? mm(k.overR, 0, 300, 0) : 0,
        inset: top ? pick(k.inset, KIT_INSETS, def.inset) : 'none',
        drainL: top && k.inset === 'sink' ? mm(k.drainL, 0, 150, 0) : 0,
        drainR: top && k.inset === 'sink' ? mm(k.drainR, 0, 150, 0) : 0,
        gripAcross: k.gripAcross === true,
        gripLeft: k.gripLeft === true,
        fillL: mm(k.fillL, 0, 60, 0),
        fillR: mm(k.fillR, 0, 60, 0),
        y: mm(k.y, 0, 300, def.y),
    };
}

/**
 * A recipe with every value inside what the builder makes (5 cm … 4 m, up to six fronts each); anything else as new.
 * Whole centimetres; a kitchen unit, which has to fit its neighbours, to the millimetre.
 */
export function cleanRecipe(raw: unknown): KitRecipe {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<KitRecipe>;
    const kind = pick(r.kind, KIT_KINDS, 'cabinet');
    const def = newRecipe(kind);
    const whole = (v: unknown, lo: number, hi: number, fallback: number): number =>
        Math.round(clamp(v, lo, hi, fallback));
    const size = kind === 'kitchen' ? mm : whole;
    return {
        kind,
        name: (typeof r.name === 'string' ? r.name : '').replace(/\s+/g, ' ').trim().slice(0, 60),
        w: size(r.w, 5, 400, def.w),
        d: size(r.d, 2, 200, def.d),
        h: size(r.h, 2, 300, def.h),
        doors: whole(r.doors, 0, 6, def.doors),
        drawers: whole(r.drawers, 0, 6, def.drawers),
        boards: whole(r.boards, 0, 12, def.boards),
        base: pick(r.base, KIT_BASES, def.base),
        handle: pick(r.handle, KIT_HANDLES, def.handle),
        back: typeof r.back === 'boolean' ? r.back : def.back,
        top: pick(r.top, KIT_TOPS, def.top),
        stand: pick(r.stand, KIT_STANDS, def.stand),
        light: pick(r.light, KIT_LIGHTS, def.light),
        screen: typeof r.screen === 'boolean' ? r.screen : def.screen,
        wall: typeof r.wall === 'boolean' ? r.wall : def.wall,
        body: color(r.body, def.body),
        front: color(r.front, def.front),
        ...(kind === 'kitchen' ? { kitchen: cleanKitchen(r.kitchen) } : {}),
    };
}

/** The recipes of a project or a file that can be kept, by their ID; anything else is left out. */
export function readKit(value: unknown): Record<string, KitRecipe> {
    const out: Record<string, KitRecipe> = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return out;
    }
    for (const [id, recipe] of Object.entries(value)) {
        if (Object.keys(out).length >= KIT_MAX) {
            break;
        }
        if (KIT_ID.test(id) && recipe && typeof recipe === 'object') {
            out[id] = cleanRecipe(recipe);
        }
    }
    return out;
}

/** The furniture type of a piece in the plan. */
export const kitType = (id: string): string => `pack:${KIT_PACK}:${id}`;

/** The ID of a piece from its furniture type; null for anything else. */
export function kitIdOf(type: string): string | null {
    const prefix = `pack:${KIT_PACK}:`;
    return type.startsWith(prefix) && KIT_ID.test(type.slice(prefix.length)) ? type.slice(prefix.length) : null;
}

// ------------------------------------------------------------------------------------------------ parts

const r4 = (v: number): number => Math.round(v * 10000) / 10000;

/**
 * Collects parts given in metres inside the piece (x across from its middle, z in depth from its middle with the front
 * at +z, y up from its bottom) as fractions of its size, cut to the piece so that nothing sticks out.
 */
class Parts {
    readonly list: KitPart[] = [];
    constructor(
        private readonly W: number,
        private readonly D: number,
        private readonly H: number,
    ) {}

    add(
        shape: KitPart['shape'],
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        color: string,
        extra: Partial<KitPart> = {},
    ): void {
        const { W, D, H } = this;
        const ax = Math.max(-W / 2, Math.min(x0, x1));
        const bx = Math.min(W / 2, Math.max(x0, x1));
        const ay = Math.max(0, Math.min(y0, y1));
        const by = Math.min(H, Math.max(y0, y1));
        const az = Math.max(-D / 2, Math.min(z0, z1));
        const bz = Math.min(D / 2, Math.max(z0, z1));
        if (bx - ax < 1e-4 || by - ay < 1e-4 || bz - az < 1e-4) {
            return;
        }
        this.list.push({
            shape,
            x: r4((ax + bx) / 2 / W),
            z: r4((az + bz) / 2 / D),
            w: r4((bx - ax) / W),
            d: r4((bz - az) / D),
            y: r4(ay / H),
            h: r4((by - ay) / H),
            color,
            ...extra,
        });
    }

    box(
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        color: string,
        extra: Partial<KitPart> = {},
    ): void {
        this.add('box', x0, x1, y0, y1, z0, z1, color, { edges: true, ...extra });
    }
}

/** A cabinet: the body on a plinth or feet, doors side by side over drawers, handles in front. */
function cabinet(r: KitRecipe, W: number, D: number, H: number, p: Parts): void {
    const lift = r.base === 'none' ? 0 : Math.min(r.base === 'plinth' ? 0.08 : 0.12, H * 0.3);
    const fronts = r.doors + r.drawers > 0;
    const knob = r.handle === 'none' || !fronts ? 0 : Math.min(0.025, D * 0.15);
    const thick = fronts ? Math.min(0.02, D * 0.1) : 0;
    const face = D / 2 - knob;
    p.box(-W / 2, W / 2, lift, H, -D / 2, face - thick, r.body);
    if (r.base === 'plinth') {
        p.box(-W / 2 + 0.01, W / 2 - 0.01, 0, lift, -D / 2 + 0.01, face - thick - 0.03, 'dark', { edges: 'faint' });
    } else if (r.base === 'legs') {
        const s = Math.min(0.04, W * 0.1, D * 0.1);
        for (const x of [-W / 2 + 0.03, W / 2 - 0.03 - s]) {
            for (const z of [-D / 2 + 0.03, face - thick - 0.03 - s]) {
                p.box(x, x + s, 0, lift, z, z + s, 'metal', { edges: false });
            }
        }
    }
    if (!fronts) {
        return;
    }
    const gap = 0.003;
    const y0 = lift + gap;
    const y1 = H - gap;
    const all = y1 - y0;
    // drawers take a band at the bottom (at most half the front under doors), the doors the rest above
    const band = r.doors ? Math.min(all / 2, r.drawers * 0.2) : all;
    const drawerH = r.drawers ? band / r.drawers : 0;
    const handle = (x: number, y: number, upright: boolean, size: number): void => {
        if (r.handle === 'bar') {
            const long = Math.min(0.15, size * 0.6);
            const t = 0.012;
            if (upright) {
                p.box(x - t / 2, x + t / 2, y - long / 2, y + long / 2, face, D / 2, 'metal', { edges: false });
            } else {
                p.box(x - long / 2, x + long / 2, y - t / 2, y + t / 2, face, D / 2, 'metal', { edges: false });
            }
        } else if (r.handle === 'knob') {
            const k = 0.025;
            p.add('cyl', x - k / 2, x + k / 2, y - k / 2, y + k / 2, face, D / 2, 'metal', { axis: 'z' });
        }
    };
    for (let i = 0; i < r.drawers; i++) {
        const a = y0 + i * drawerH;
        const b = a + drawerH - gap;
        p.box(-W / 2 + gap, W / 2 - gap, a, b, face - thick, face, r.front, { edges: 'faint' });
        handle(0, b - Math.min(0.05, (b - a) / 2), false, W);
    }
    if (r.doors) {
        const a = y0 + (r.drawers ? band : 0);
        const doorW = (W - gap) / r.doors;
        for (let i = 0; i < r.doors; i++) {
            const x0 = -W / 2 + gap + i * doorW;
            const x1 = x0 + doorW - gap;
            p.box(x0, x1, a, y1, face - thick, face, r.front, { edges: 'faint' });
            // the handle near the edge where two doors meet (the right one of a single door)
            const left = r.doors > 1 && i >= r.doors / 2;
            const x = left ? x0 + Math.min(0.04, doorW / 4) : x1 - Math.min(0.04, doorW / 4);
            const y = Math.min(y1 - 0.1, a + Math.max(0.1, (y1 - a) * (y1 > 1.4 ? 0.45 : 0.75)));
            handle(x, y, true, y1 - a);
        }
    }
}

/** How far the handles stand out in front of a kitchen unit's fronts, the tap over its worktop, the hob on it (m). */
const GRIP = 0.03;
const TAP = 0.26;
const HOB = 0.006;
/** How far a sink's draining board stands out over the worktop (m). */
const DRAIN = 0.004;

/**
 * The heights (m) of a kitchen unit's rows, from top to bottom, on a front of `all` metres: as set, the rows without
 * a height share the rest. Rows that do not fit are all drawn smaller; a rest nobody takes stays free at the top.
 */
export function rowHeights(rows: readonly KitRow[], all: number): number[] {
    const auto = rows.filter(v => !v.h).length;
    const set = rows.reduce((sum, v) => sum + v.h / 100, 0);
    // a row without a height keeps at least 5 cm
    const share = auto ? Math.max(0.05, (all - set) / auto) : 0;
    const need = set + auto * share;
    const fit = need > all ? all / need : 1;
    return rows.map(v => (v.h ? v.h / 100 : share) * fit);
}

/** Plinth, worktop and what is left for the front between them (m). */
function frontRoom(r: KitRecipe, k: KitKitchen): { plinth: number; top: number; front: number } {
    const H = r.h / 100;
    const plinth = Math.min(k.plinth / 100, H * 0.5);
    const top = Math.min(k.worktop / 100, H * 0.3);
    return { plinth, top, front: H - top - plinth };
}

/**
 * How much of the front (cm) its rows take, a row without a height with the rest, and how much there is: more than
 * there is and they are drawn smaller than set, less and a strip stays free at the top.
 */
export function rowsUsed(recipe: KitRecipe): { used: number; room: number } {
    const r = cleanRecipe(recipe);
    const room = r.kitchen ? frontRoom(r, r.kitchen).front * 100 : 0;
    const rows = r.kitchen?.rows ?? [];
    const set = rows.reduce((sum, v) => sum + v.h, 0);
    const auto = rows.filter(v => !v.h).length;
    const used = auto ? Math.max(room, set + auto * 5) : set;
    return { used: Math.round(used * 10) / 10, room: Math.round(room * 10) / 10 };
}

/** How far a kitchen unit's worktop or plinth reaches past the cabinet at the left and the right (cm). */
export function reach(k: KitKitchen): [number, number] {
    return [Math.max(k.overL, k.plinthL), Math.max(k.overR, k.plinthR)];
}

/**
 * The size (m) a kitchen unit takes in the plan: its measures are those of the cabinet with its worktop, its handles
 * stand out in front of them, a sink's tap over them, the worktop at the sides.
 */
function kitchenSize(r: KitRecipe, k: KitKitchen): [number, number, number] {
    const grip = r.handle !== 'none' && k.rows.some(v => v.kind !== 'panel' && v.kind !== 'open') ? GRIP : 0;
    const bars = k.rows.some(v => v.kind === 'oven') ? GRIP : grip;
    const front = r.d / 100 - k.overhang / 100 + bars;
    const [L, R] = reach(k);
    const wide = r4((r.w + L + R) / 100);
    if (!k.ownTop) {
        return [wide, r4(front), r4(r.h / 100 - frontRoom(r, k).top)];
    }
    const over = k.inset === 'sink' ? TAP : k.inset === 'hob' ? HOB : 0;
    return [wide, r4(Math.max(r.d / 100, front)), r4(r.h / 100 + over)];
}

/**
 * A kitchen unit: the body on its plinth, the front in rows from top to bottom (drawers, doors, flaps, appliances),
 * filler panels at its sides, the worktop with a sink or a hob. `p` holds kitchenSize, the back at its back.
 */
function kitchen(r: KitRecipe, k: KitKitchen, p: Parts): void {
    const [W, depth] = kitchenSize(r, k);
    // the cabinet without what the worktop and the plinth reach further at its sides
    const left = -W / 2 + reach(k)[0] / 100;
    const right = left + r.w / 100;
    const H = r.h / 100;
    const back = -depth / 2;
    const D = r.d / 100;
    const { plinth, top, front: room } = frontRoom(r, k);
    const face = back + Math.max(D * 0.5, D - k.overhang / 100);
    const thick = Math.min(0.019, D * 0.1);
    const roof = H - top;
    // the body between the fillers
    const fill = Math.min(1, ((right - left) * 0.8) / Math.max(1e-6, (k.fillL + k.fillR) / 100));
    const x0 = left + (k.fillL / 100) * fill;
    const x1 = right - (k.fillR / 100) * fill;
    const inner = face - thick;
    const gap = 0.003;
    const heights = rowHeights(k.rows, room);

    // a sink's bowl: how deep it reaches into the body
    const sink =
        k.inset === 'sink' ? { d: Math.min(0.16, (roof - plinth) * 0.4), m: Math.min(0.06, (x1 - x0) * 0.12) } : null;
    const bodyTop = sink ? roof - sink.d : roof;
    const wall = Math.min(0.018, (x1 - x0) * 0.1);
    /** The body from y0 to y1; an open compartment leaves its front free. */
    const body = (y0: number, y1: number, open: boolean): void => {
        if (y1 <= y0) {
            return;
        }
        if (!open) {
            p.box(x0, x1, y0, y1, back, inner, r.body, { edges: 'faint' });
            return;
        }
        p.box(x0, x1, y0, y1, back, back + 0.01, r.body, { edges: 'faint' });
        p.box(x0, x0 + wall, y0, y1, back, face, r.body, { edges: 'faint' });
        p.box(x1 - wall, x1, y0, y1, back, face, r.body, { edges: 'faint' });
        p.box(x0 + wall, x1 - wall, y0, y0 + wall, back, face, r.body, { edges: 'faint' });
        p.box(x0 + wall, x1 - wall, y1 - wall, y1, back, face, r.body, { edges: 'faint' });
    };
    if (!k.rows.some(v => v.kind === 'open')) {
        body(plinth, bodyTop, false);
    } else {
        // from the bottom up: closed rows in one piece, each open one by itself
        let from = plinth;
        let y = plinth;
        for (let i = k.rows.length - 1; i >= 0; i--) {
            const next = y + heights[i];
            if (k.rows[i].kind === 'open') {
                body(from, Math.min(y, bodyTop), false);
                body(y, Math.min(next, bodyTop), true);
                from = next;
            }
            y = next;
        }
        body(from, bodyTop, false);
    }
    if (plinth && k.ownPlinth) {
        const set = Math.min(0.05, D * 0.2);
        p.box(left - k.plinthL / 100, right + k.plinthR / 100, 0, plinth, back, inner - set, k.plinthColor, {
            edges: 'faint',
        });
    }
    p.box(left, x0, plinth, roof, back, face, r.front, { edges: 'faint' });
    p.box(x1, right, plinth, roof, back, face, r.front, { edges: 'faint' });

    /** A handle in front of the fronts, its middle at x, y. */
    const handle = (x: number, y: number, upright: boolean, room: number): void => {
        if (r.handle === 'bar') {
            const long = Math.min(upright ? 0.16 : 0.32, room * 0.6) / 2;
            const t = 0.006;
            const [a, b] = upright ? [t, long] : [long, t];
            p.box(x - a, x + a, y - b, y + b, face + GRIP - 0.012, face + GRIP, 'metal', { edges: false });
            for (const s of [-1, 1]) {
                const [px, py] = upright ? [x, y + s * long * 0.85] : [x + s * long * 0.85, y];
                p.box(px - t, px + t, py - t, py + t, face, face + GRIP - 0.012, 'metal', { edges: false });
            }
        } else if (r.handle === 'knob') {
            const c = 0.0125;
            p.add('cyl', x - c, x + c, y - c, y + c, face, face + GRIP, 'metal', { axis: 'z' });
        }
    };
    let y1 = plinth + heights.reduce((a, b) => a + b, 0);
    k.rows.forEach((row, i) => {
        const hi = y1 - gap / 2;
        const lo = y1 - heights[i] + gap / 2;
        y1 -= heights[i];
        const h = hi - lo;
        const mid = (x0 + x1) / 2;
        const front = (a: number, b: number, c0: number, c1: number, c: string, extra: Partial<KitPart> = {}): void =>
            p.box(a, b, c0, c1, inner, face, c, { edges: 'faint', ...extra });
        if (row.kind === 'open' || h <= 0) {
            return;
        }
        if (row.kind === 'oven') {
            const panel = Math.min(0.1, h * 0.2);
            const [a, b] = [x0 + gap / 2, x1 - gap / 2];
            front(a, b, hi - panel, hi, 'metal');
            front(a, b, lo, hi - panel - gap, 'dark');
            // the clock, two knobs, the window with its frame and the door's bar
            const s = Math.min(0.03, panel * 0.4);
            p.box(
                mid - s * 1.6,
                mid + s * 1.6,
                hi - panel / 2 - s / 2,
                hi - panel / 2 + s / 2,
                face,
                face + 0.002,
                'dark',
            );
            for (const x of [a + (b - a) * 0.15, b - (b - a) * 0.15]) {
                p.add(
                    'cyl',
                    x - s / 2,
                    x + s / 2,
                    hi - panel / 2 - s / 2,
                    hi - panel / 2 + s / 2,
                    face,
                    face + 0.015,
                    'dark',
                    {
                        axis: 'z',
                    },
                );
            }
            const m = Math.min(0.06, (b - a) * 0.12);
            const door = hi - panel - gap;
            p.box(a + m, b - m, lo + (door - lo) * 0.18, door - (door - lo) * 0.24, face, face + 0.002, 'glass');
            const bar = door - Math.min(0.045, (door - lo) * 0.12);
            p.box(a + m, b - m, bar - 0.007, bar + 0.007, face + GRIP - 0.014, face + GRIP, 'metal', { edges: false });
            for (const x of [a + m, b - m - 0.014]) {
                p.box(x, x + 0.014, bar - 0.007, bar + 0.007, face, face + GRIP - 0.014, 'metal', { edges: false });
            }
            return;
        }
        if (row.kind === 'dishwasher') {
            // built in: the kitchen's front below the machine's own panel
            const panel = Math.min(0.1, h * 0.16);
            const [a, b] = [x0 + gap / 2, x1 - gap / 2];
            front(a, b, hi - panel, hi, 'metal');
            const s = Math.min(0.012, panel * 0.2);
            p.box(mid - s * 3, mid + s * 3, hi - panel / 2 - s, hi - panel / 2 + s, face, face + 0.002, 'dark');
            front(a, b, lo, hi - panel - gap, r.front);
            handle(mid, hi - panel - gap - Math.min(0.05, h * 0.2), false, b - a);
            return;
        }
        const each = (x1 - x0) / row.n;
        for (let c = 0; c < row.n; c++) {
            const a = x0 + c * each + gap / 2;
            const b = a + each - gap;
            front(a, b, lo, hi, r.front);
            if (row.kind === 'drawer') {
                handle((a + b) / 2, hi - Math.min(0.05, h / 2), false, b - a);
            } else if (row.kind === 'flap') {
                // opens upwards: held at its lower edge
                handle((a + b) / 2, lo + Math.min(0.05, h / 2), false, b - a);
            } else if (row.kind === 'door') {
                // near the edge where two doors meet (of a single door as set); high above the floor at its bottom
                const atLeft = row.n > 1 ? c >= row.n / 2 : k.gripLeft;
                const in4 = Math.min(0.04, (b - a) / 4);
                const off = Math.min(0.12, h / 2);
                const high = k.unit === 'wall' || (lo + hi) / 2 > 1.3;
                if (k.gripAcross) {
                    const y = Math.min(0.05, h / 2);
                    handle((a + b) / 2, high ? lo + y : hi - y, false, b - a);
                } else {
                    handle(atLeft ? a + in4 : b - in4, high ? lo + off : hi - off, true, h);
                }
            }
        }
    });

    if (sink) {
        bowl(p, x0, x1, bodyTop, roof, back, inner, sink.m, r.body);
        tap(p, (x0 + x1) / 2, H, back + 0.035);
    }
    if (top && k.ownTop && sink) {
        // the worktop around the bowl: one piece to the eye, so only its rim draws lines, not the parts it is made of
        const [a, b, c, d] = bowlEdges(x0, x1, back, inner, sink.m);
        const [l, r1, f] = [left - k.overL / 100, right + k.overR / 100, back + D];
        const e = 0.001;
        p.box(l, r1, roof, H, back, back + e, k.topColor);
        p.box(l, r1, roof, H, f - e, f, k.topColor);
        p.box(l, l + e, roof, H, back + e, f - e, k.topColor);
        p.box(r1 - e, r1, roof, H, back + e, f - e, k.topColor);
        p.box(l + e, a, roof, H, back + e, f - e, k.topColor, { edges: false });
        p.box(b, r1 - e, roof, H, back + e, f - e, k.topColor, { edges: false });
        p.box(a, b, roof, H, back + e, c, k.topColor, { edges: false });
        p.box(a, b, roof, H, d, f - e, k.topColor, { edges: false });
        // the steel of the bowl goes on up to the top of the worktop
        const s = 0.004;
        p.box(a, a + s, roof, H, c, d, 'metal', { edges: false });
        p.box(b - s, b, roof, H, c, d, 'metal', { edges: false });
        p.box(a, b, roof, H, c, c + s, 'metal', { edges: false });
        p.box(a, b, roof, H, d - s, d, 'metal', { edges: false });
        if (k.drainL || k.drainR) {
            const rim = 0.02;
            const ends: [number, number] = [left - k.overL / 100 + rim, right + k.overR / 100 - rim];
            drain(p, [a, b, c, d], H, k.drainL / 100, k.drainR / 100, ends);
        }
    } else if (top && k.ownTop) {
        p.box(left - k.overL / 100, right + k.overR / 100, roof, H, back, back + D, k.topColor);
    }
    if (k.inset === 'hob') {
        const hw = Math.min((x1 - x0) * 0.97, 0.9) / 2;
        const hd = Math.min(D * 0.85, 0.52) / 2;
        const mx = (x0 + x1) / 2;
        const mz = back + D / 2;
        p.box(mx - hw, mx + hw, H, H + HOB * 0.7, mz - hd, mz + hd, 'dark');
        for (const [sx, sz, f] of [
            [-1, -1, 0.34],
            [-1, 1, 0.42],
            [1, -1, 0.42],
            [1, 1, 0.34],
        ]) {
            const q = Math.min(hw, hd) * f;
            const [cx, cz] = [mx + sx * hw * 0.5, mz + sz * hd * 0.48];
            p.add('cyl', cx - q, cx + q, H + HOB * 0.7, H + HOB, cz - q, cz + q, 'metal');
        }
    }
}

/** Where a sink's bowl is cut out: left, right, back, front. */
function bowlEdges(x0: number, x1: number, back: number, front: number, m: number): [number, number, number, number] {
    const d = front - back;
    return [x0 + m, x1 - m, back + Math.max(d * 0.16, Math.min(0.08, d * 0.3)), front - d * 0.08];
}

/** A steel rim around a sink's bowl, at its sides the draining boards with their grooves, no further than `ends`. */
function drain(
    p: Parts,
    [a, b, c, d]: [number, number, number, number],
    y: number,
    toLeft: number,
    toRight: number,
    ends: [number, number],
): void {
    const rim = 0.02;
    const top = y + DRAIN;
    const x0 = Math.min(a, Math.max(ends[0], a - Math.max(rim, toLeft)));
    const x1 = Math.max(b, Math.min(ends[1], b + Math.max(rim, toRight)));
    p.box(x0, a, y, top, c - rim, d + rim, 'metal', { edges: 'faint' });
    p.box(b, x1, y, top, c - rim, d + rim, 'metal', { edges: 'faint' });
    p.box(a, b, y, top, c - rim, c, 'metal', { edges: false });
    p.box(a, b, y, top, d, d + rim, 'metal', { edges: false });
    for (const [from, to, on] of [
        [x0, a, toLeft],
        [b, x1, toRight],
    ]) {
        const n = on ? Math.min(20, Math.floor((to - from - 0.06) / 0.045)) : 0;
        for (let i = 0; i < n; i++) {
            const x = (from + to) / 2 + (i - (n - 1) / 2) * 0.045;
            p.box(x - 0.003, x + 0.003, top, top + 0.001, c + 0.02, d - 0.02, 'dark', { edges: false });
        }
    }
}

/** A sink's bowl of steel in the upper part of the body, open at the top. */
function bowl(
    p: Parts,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    back: number,
    front: number,
    m: number,
    body: string,
): void {
    const [a, b, c, d] = bowlEdges(x0, x1, back, front, m);
    const t = 0.004;
    // the body around it
    p.box(x0, a, y0, y1, back, front, body, { edges: 'faint' });
    p.box(b, x1, y0, y1, back, front, body, { edges: 'faint' });
    p.box(a, b, y0, y1, back, c, body, { edges: 'faint' });
    p.box(a, b, y0, y1, d, front, body, { edges: 'faint' });
    // its bottom, its sides and the drain
    p.box(a, b, y0, y0 + t, c, d, 'metal', { edges: 'faint' });
    p.box(a, a + t, y0, y1, c, d, 'metal', { edges: false });
    p.box(b - t, b, y0, y1, c, d, 'metal', { edges: false });
    p.box(a, b, y0, y1, c, c + t, 'metal', { edges: false });
    p.box(a, b, y0, y1, d - t, d, 'metal', { edges: false });
    const s = Math.min(0.03, (b - a) * 0.1);
    p.add('cyl', (a + b) / 2 - s, (a + b) / 2 + s, y0 + t, y0 + t * 2, (c + d) / 2 - s, (c + d) / 2 + s, 'dark');
}

/** A tap behind the bowl: its column, the spout over the bowl. */
function tap(p: Parts, x: number, y: number, z: number): void {
    const s = 0.011;
    p.add('cyl', x - 0.022, x + 0.022, y, y + 0.02, z - 0.022, z + 0.022, 'metal');
    p.add('cyl', x - s, x + s, y + 0.02, y + TAP, z - s, z + s, 'metal');
    p.box(x - s, x + s, y + TAP - 2 * s, y + TAP, z, z + 0.18, 'metal', { edges: false });
    p.add('cyl', x - s, x + s, y + TAP - 0.05, y + TAP - 2 * s, z + 0.18 - 2 * s, z + 0.18, 'metal');
}

/** The household appliance built into a kitchen unit, for its running time and its "Done!"; null without one. */
export function kitAppliance(item: { recipe?: KitRecipe } | null | undefined): 'dishwasher' | 'oven' | null {
    const rows = item?.recipe?.kind === 'kitchen' ? (item.recipe.kitchen?.rows ?? []) : [];
    const hit = rows.find(v => v.kind === 'dishwasher' || v.kind === 'oven');
    return hit ? (hit.kind as 'dishwasher' | 'oven') : null;
}

/** A kitchen unit with a hob: its zones glow while it cooks, whatever its name. */
export function kitHob(item: { recipe?: KitRecipe } | null | undefined): boolean {
    return item?.recipe?.kind === 'kitchen' && item.recipe.kitchen?.inset === 'hob';
}

/** Where a kitchen unit's worktop (or the neighbour's on it) is, as a fraction of its height; 1 for anything else. */
export function kitTop(item: { recipe?: KitRecipe; size?: readonly number[] } | null | undefined): number {
    const h = item?.size?.[2];
    return h && item?.recipe?.kind === 'kitchen' ? item.recipe.h / 100 / h : 1;
}

/**
 * Where a placed kitchen unit stands with a changed recipe: its back stays at the wall, its cabinet between its
 * neighbours when the worktop or the plinth reaches further at one side (0° looks to +z).
 */
export function keepPlace(
    f: { x: number; z: number; d: number; rotation?: number | null },
    d: number,
    before: KitRecipe | null | undefined,
    after: KitRecipe,
): { x: number; z: number } {
    const a = ((f.rotation ?? 0) * Math.PI) / 180;
    const off = (r: KitRecipe | null | undefined): number =>
        r?.kitchen ? (reach(r.kitchen)[0] - reach(r.kitchen)[1]) / 200 : 0;
    const side = off(before) - off(after);
    const by = (d - f.d) / 2;
    return {
        x: r4(f.x + Math.cos(a) * side - Math.sin(a) * by),
        z: r4(f.z + Math.sin(a) * side + Math.cos(a) * by),
    };
}

/** The pieces in the order the plan draws them: a worktop or a plinth that reaches to its neighbours below them, so they can be tapped. */
export function worktopsFirst<F extends { type: string }>(
    furniture: readonly F[],
    recipeOf: (type: string) => KitRecipe | null | undefined,
): F[] {
    const reaches = (f: F): boolean => {
        const k = recipeOf(f.type)?.kitchen;
        return !!k && Math.max(...reach(k)) > 0;
    };
    return [...furniture.filter(reaches), ...furniture.filter(f => !reaches(f))];
}

/** A shelf: two sides, the bottom, the top and boards between them, a back panel. */
function shelf(r: KitRecipe, W: number, D: number, H: number, p: Parts): void {
    const lift = r.base === 'none' ? 0 : Math.min(r.base === 'plinth' ? 0.06 : 0.1, H * 0.3);
    const side = Math.min(0.018, W * 0.1);
    const board = Math.min(0.018, (H - lift) / (r.boards + 2) / 2);
    const back = r.back ? Math.min(0.006, D * 0.1) : 0;
    p.box(-W / 2, -W / 2 + side, lift, H, -D / 2, D / 2, r.body);
    p.box(W / 2 - side, W / 2, lift, H, -D / 2, D / 2, r.body);
    if (back) {
        p.box(-W / 2 + side, W / 2 - side, lift, H, -D / 2, -D / 2 + back, r.body, { edges: 'faint' });
    }
    const n = r.boards + 2;
    for (let i = 0; i < n; i++) {
        const y = lift + ((H - lift - board) * i) / (n - 1);
        p.box(-W / 2 + side, W / 2 - side, y, y + board, -D / 2 + back, D / 2, r.front);
    }
    if (r.base === 'plinth') {
        p.box(-W / 2 + 0.01, W / 2 - 0.01, 0, lift, -D / 2 + 0.01, D / 2 - 0.03, 'dark', { edges: 'faint' });
    } else if (r.base === 'legs') {
        const s = Math.min(0.035, W * 0.1, D * 0.15);
        for (const x of [-W / 2 + 0.01, W / 2 - 0.01 - s]) {
            for (const z of [-D / 2 + 0.01, D / 2 - 0.01 - s]) {
                p.box(x, x + s, 0, lift, z, z + s, 'metal', { edges: false });
            }
        }
    }
}

/** A table: a square or round top on four legs or on one column with a foot. */
function table(r: KitRecipe, W: number, D: number, H: number, p: Parts): void {
    const top = Math.min(0.035, H * 0.2);
    const round = r.top === 'round';
    p.add(round ? 'cyl' : 'box', -W / 2, W / 2, H - top, H, -D / 2, D / 2, r.front, { edges: true });
    if (r.stand === 'column') {
        const foot = Math.min(W, D) * 0.6;
        const col = Math.min(0.1, Math.min(W, D) * 0.2);
        p.add('cyl', -foot / 2, foot / 2, 0, Math.min(0.03, H * 0.1), -foot / 2, foot / 2, r.body, { edges: true });
        p.add('cyl', -col / 2, col / 2, 0, H - top, -col / 2, col / 2, r.body);
        return;
    }
    const leg = Math.min(0.05, W * 0.15, D * 0.15);
    // under a round top the legs stand inside the circle
    const ix = round ? W * 0.3 : W / 2 - 0.04 - leg / 2;
    const iz = round ? D * 0.3 : D / 2 - 0.04 - leg / 2;
    for (const x of [-ix, ix]) {
        for (const z of [-iz, iz]) {
            p.box(x - leg / 2, x + leg / 2, 0, H - top, z - leg / 2, z + leg / 2, r.body, { edges: false });
        }
    }
}

/** A lamp: a floor or table lamp on its foot, a pendant from the ceiling, a wall light on its plate; the shade glows. */
function lamp(r: KitRecipe, W: number, D: number, H: number, p: Parts): void {
    const glow = { glow: true, edges: 'faint' as const };
    if (r.light === 'pendant') {
        const cord = Math.min(0.012, W * 0.1);
        const shade = Math.min(H * 0.5, Math.max(0.12, W * 0.6));
        p.add('cyl', -W * 0.15, W * 0.15, H - 0.03, H, -D * 0.15, D * 0.15, r.body);
        p.add('cyl', -cord / 2, cord / 2, shade, H - 0.03, -cord / 2, cord / 2, r.body);
        p.add('loft', -W / 2, W / 2, 0, shade, -D / 2, D / 2, r.front, { ...glow, tw: 0.35, td: 0.35 });
        return;
    }
    if (r.light === 'wall') {
        p.box(-W * 0.3, W * 0.3, H * 0.2, H * 0.8, -D / 2, -D / 2 + Math.min(0.02, D * 0.2), r.body);
        p.add('cyl', -0.008, 0.008, H * 0.45, H * 0.55, -D / 2, 0, r.body, { axis: 'z' });
        p.add('loft', -W / 2, W / 2, 0, H, -D * 0.3, D / 2, r.front, { ...glow, tw: 0.7, td: 0.7 });
        return;
    }
    const foot = Math.min(0.03, H * 0.08);
    const shade = Math.min(H * 0.45, Math.max(0.1, W * (r.light === 'table' ? 0.7 : 0.6)));
    const pole = Math.min(0.03, W * 0.15);
    p.add('cyl', -W * 0.35, W * 0.35, 0, foot, -D * 0.35, D * 0.35, r.body, { edges: true });
    p.add('cyl', -pole / 2, pole / 2, foot, H - shade * 0.6, -pole / 2, pole / 2, r.body);
    p.add('loft', -W / 2, W / 2, H - shade, H, -D / 2, D / 2, r.front, { ...glow, tw: 0.6, td: 0.6 });
}

/** A device: its body, with a screen in front. */
function device(r: KitRecipe, W: number, D: number, H: number, p: Parts): void {
    const thick = r.screen ? Math.min(0.01, D * 0.1) : 0;
    p.box(-W / 2, W / 2, 0, H, -D / 2, D / 2 - thick, r.body);
    if (r.screen) {
        const m = Math.min(0.03, W * 0.06, H * 0.06);
        p.box(-W / 2 + m, W / 2 - m, m, H - m, D / 2 - thick, D / 2, r.front, { screen: true, edges: 'faint' });
    }
}

/** The pack item of a recipe, with its ID and its name (else the kind's name). */
export function buildKitItem(id: string, recipe: KitRecipe, kindName?: string): KitItem {
    const r = cleanRecipe(recipe);
    const [W, D, H] = r.kitchen ? kitchenSize(r, r.kitchen) : [r.w / 100, r.d / 100, r.h / 100];
    const p = new Parts(W, D, H);
    const name = r.name || kindName || r.kind;
    const item: KitItem = { id, name: { de: name, en: name }, size: [W, D, H], parts: p.list, recipe: r };
    switch (r.kind) {
        case 'cabinet':
            cabinet(r, W, D, H, p);
            item.surface = true;
            item.group = 'storage';
            break;
        case 'kitchen': {
            const k = r.kitchen!;
            kitchen(r, k, p);
            item.surface = k.unit !== 'wall' && k.ownTop && k.inset === 'none';
            item.group = 'storage';
            if (k.unit === 'wall') {
                item.mount = 'wall';
                item.wall_y = k.y / 100;
            }
            if (k.inset === 'hob' || kitAppliance(item)) {
                item.electric = true;
            }
            break;
        }
        case 'shelf':
            shelf(r, W, D, H, p);
            item.surface = true;
            item.group = 'storage';
            break;
        case 'table':
            table(r, W, D, H, p);
            item.surface = true;
            item.group = 'table';
            break;
        case 'lamp':
            lamp(r, W, D, H, p);
            item.light = r.light;
            item.electric = true;
            item.group = 'lamp';
            if (r.light === 'table') {
                item.mount = 'surface';
            } else if (r.light === 'pendant') {
                item.mount = 'ceiling';
            } else if (r.light === 'wall') {
                item.mount = 'wall';
                item.wall_y = 1.6;
            }
            break;
        case 'device':
            device(r, W, D, H, p);
            item.electric = true;
            item.group = r.screen ? 'media' : 'appliance';
            if (r.wall) {
                item.mount = 'wall';
                item.wall_y = 1.1;
            }
            break;
    }
    return item;
}

/** The pack of a project's pieces, as the store serves it; null when there are none. */
export function kitPack(
    kit: Record<string, KitRecipe> | undefined,
    name: string,
    kindName: (kind: KitKind) => string,
): { id: string; name: string; publisher: string; licensee: null; release: number; items: KitItem[] } | null {
    const items = Object.entries(kit ?? {}).map(([id, r]) => buildKitItem(id, r, kindName(r.kind)));
    return items.length ? { id: KIT_PACK, name, publisher: 'ioBroker', licensee: null, release: 1, items } : null;
}

/** A free ID for a new piece: its name in letters, else its kind, numbered when taken. */
export function freeKitId(recipe: KitRecipe, taken: Iterable<string>): string {
    const used = new Set(taken);
    const slug =
        recipe.name
            .toLowerCase()
            .replace(/ä/g, 'ae')
            .replace(/ö/g, 'oe')
            .replace(/ü/g, 'ue')
            .replace(/ß/g, 'ss')
            .normalize('NFKD')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 30) || recipe.kind;
    if (!used.has(slug)) {
        return slug;
    }
    for (let n = 2; ; n++) {
        if (!used.has(`${slug}_${n}`)) {
            return `${slug}_${n}`;
        }
    }
}

/** Two recipes that build the same piece. */
export const sameRecipe = (a: KitRecipe, b: KitRecipe): boolean =>
    JSON.stringify(cleanRecipe(a)) === JSON.stringify(cleanRecipe(b));
