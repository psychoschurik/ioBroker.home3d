// The furniture builder (Baukasten) of the editor: a piece described by a few measures and choices, its recipe, turned
// here into the parts of the 3D view's pack format. The recipes are kept in the project (`kit` of data.json) and served
// by the store's `packs/list` as the pack "Own furniture"; a piece in the plan has the type `pack:home3d.own:<id>`, so a
// changed recipe changes every piece of it. Pure: shared by the store and the editor, tested in test/kit-data.test.ts.

export const KIT_PACK = 'home3d.own';
/** The ID of a piece: its name in letters (freeKitId). */
export const KIT_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const KIT_MAX = 200;

export type KitKind = 'cabinet' | 'shelf' | 'table' | 'lamp' | 'device';
export type KitBase = 'none' | 'plinth' | 'legs';
export type KitHandle = 'bar' | 'knob' | 'none';
export type KitTop = 'rect' | 'round';
export type KitStand = 'legs' | 'column';
export type KitLight = 'floor' | 'table' | 'pendant' | 'wall';

export const KIT_KINDS: readonly KitKind[] = ['cabinet', 'shelf', 'table', 'lamp', 'device'];
export const KIT_BASES: readonly KitBase[] = ['none', 'plinth', 'legs'];
export const KIT_HANDLES: readonly KitHandle[] = ['bar', 'knob', 'none'];
export const KIT_TOPS: readonly KitTop[] = ['rect', 'round'];
export const KIT_STANDS: readonly KitStand[] = ['legs', 'column'];
export const KIT_LIGHTS: readonly KitLight[] = ['floor', 'table', 'pendant', 'wall'];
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
    return { kind, name, ...DEFAULTS[kind] };
}

/** Another kind: the name and the colours stay, the measures become that kind's. */
export function switchKind(r: KitRecipe, kind: KitKind): KitRecipe {
    return { ...newRecipe(kind, r.name), body: r.body, front: r.front };
}

/** Another lamp: its common measures. */
export function switchLight(r: KitRecipe, light: KitLight): KitRecipe {
    const [w, d, h] = LAMP_SIZES[light];
    return { ...r, light, w, d, h };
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

/** A recipe with every value inside what the builder makes (5 cm … 4 m, up to six fronts each); anything else as new. */
export function cleanRecipe(raw: unknown): KitRecipe {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<KitRecipe>;
    const kind = pick(r.kind, KIT_KINDS, 'cabinet');
    const def = newRecipe(kind);
    const whole = (v: unknown, lo: number, hi: number, fallback: number): number =>
        Math.round(clamp(v, lo, hi, fallback));
    return {
        kind,
        name: (typeof r.name === 'string' ? r.name : '').replace(/\s+/g, ' ').trim().slice(0, 60),
        w: whole(r.w, 5, 400, def.w),
        d: whole(r.d, 2, 200, def.d),
        h: whole(r.h, 2, 300, def.h),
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
    const [W, D, H] = [r.w / 100, r.d / 100, r.h / 100];
    const p = new Parts(W, D, H);
    const name = r.name || kindName || r.kind;
    const item: KitItem = { id, name: { de: name, en: name }, size: [W, D, H], parts: p.list, recipe: r };
    switch (r.kind) {
        case 'cabinet':
            cabinet(r, W, D, H, p);
            item.surface = true;
            item.group = 'storage';
            break;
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
