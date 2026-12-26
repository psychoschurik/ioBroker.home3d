// A 55 mm frame on the wall (furniture type "wall_frame", patch `wallFrameMore` in tasks.ts): one to four fields beside
// or below each other, 71 mm apart, each with an insert of its own: a Schuko socket, a switch, a double switch, a
// dimmer, a network or an aerial outlet, a blind switch, a blank cover, a HmIP-BSL. In the wall or surface-mounted.
// The sizes are real measures; in a frame made smaller they shrink with it.
// Local coordinates as in viewer/furniture.ts: x across, y up, z depth with the front at +z. Pure, no DOM, no three.js.

type P3 = [x: number, y: number, z: number];

/** The inserts, in the order the editor offers them. */
export const INSERTS = [
    'schuko',
    'switch',
    'double',
    'dimmer',
    'blind',
    'lan',
    'aerial',
    'blank',
    'box',
    'hmip_bsl',
    'hmip_wrc6',
    'hmip_wth',
    'hmip_sth',
    'hmip_sthd',
] as const;
export type Insert = (typeof INSERTS)[number];

/** A field of the frame: its insert and what its keys switch; `led`, `led2`: the lights of a HmIP-BSL's keys. */
export interface FrameField {
    insert?: string | null;
    entity: string | null;
    entity2?: string | null;
    power?: string | null;
    led?: string | null;
    led2?: string | null;
    /** What a thermostat or a sensor measures. */
    temp?: string | null;
    humidity?: string | null;
}

export interface FrameItem {
    type: string;
    gangs?: FrameField[] | null;
    frame_vertical?: boolean | null;
}

export type LinkKey = 'entity' | 'entity2' | 'power' | 'led' | 'led2' | 'temp' | 'humidity';

/** What can be linked to an insert. */
export const LINKS: Record<Insert, readonly LinkKey[]> = {
    schuko: ['entity', 'power'],
    switch: ['entity'],
    double: ['entity', 'entity2'],
    dimmer: ['entity'],
    blind: ['entity'],
    lan: [],
    aerial: [],
    blank: [],
    // a relay of any make behind the plaster
    box: ['entity', 'power'],
    hmip_bsl: ['entity', 'entity2', 'led', 'led2'],
    // a remote: it presses, nothing shows on it
    hmip_wrc6: [],
    // both displays show the same: a thermostat's values, else those of the sensors
    hmip_wth: ['entity', 'temp', 'humidity'],
    hmip_sth: ['temp', 'humidity'],
    hmip_sthd: ['entity', 'temp', 'humidity'],
};

/** Metres: a frame of one field, the way to the next field, how deep a frame in the wall and a surface-mounted one is. */
export const FRAME = 0.085;
export const PITCH = 0.071;
export const FLUSH = 0.014;
export const SURFACE = 0.06;
/** A cavity wall box without a frame: flush with the wall. */
export const IN_WALL = 0.005;
export const MAX_FIELDS = 4;

export const isFrame = (f: { type: string }): boolean => f.type === 'wall_frame';
const ref = (id: string | null | undefined): string | null => (id && id !== 'none' ? id : null);
const mm = (v: number): number => Math.round(v * 1e4) / 1e4;

export const insertOf = (g: Pick<FrameField, 'insert'> | undefined): Insert =>
    INSERTS.includes(g?.insert as Insert) ? (g!.insert as Insert) : 'schuko';

/** The fields of a frame, at least one: from left to right, or from the top to the bottom. */
export function fieldsOf(f: FrameItem): FrameField[] {
    const g = (f.gangs ?? []).slice(0, MAX_FIELDS);
    return g.length ? g : [{ insert: 'schuko', entity: null }];
}

/** The length of a frame of `n` fields. */
export const frameLength = (n: number): number => mm(FRAME + PITCH * (Math.max(1, Math.min(MAX_FIELDS, n)) - 1));

/** Another depth: the frame grows into the room, its back stays on the wall (rotation in degrees, front at +z). */
export function frameDepth(
    f: { x: number; z: number; d: number; rotation: number },
    d: number,
): { x: number; z: number; d: number } {
    const a = (f.rotation * Math.PI) / 180;
    const by = (d - f.d) / 2;
    return { x: mm(f.x - Math.sin(a) * by), z: mm(f.z + Math.cos(a) * by), d };
}

/** Other fields or another direction: the new size; its middle stays at its height. */
export function frameShape(
    f: { h: number; mount_y?: number | null },
    fields: FrameField[],
    vertical: boolean,
): { gangs: FrameField[]; frame_vertical: boolean | null; w: number; h: number; mount_y?: number } {
    const long = frameLength(fields.length);
    const h = vertical ? long : FRAME;
    return {
        gangs: fields,
        frame_vertical: vertical || null,
        w: vertical ? FRAME : long,
        h,
        ...(typeof f.mount_y === 'number' ? { mount_y: mm(Math.max(0, f.mount_y + (f.h - h) / 2)) } : {}),
    };
}

/** A key of a frame: its field and what it switches. A HmIP-BSL has one relay: a key without a link switches the other's. */
export interface FrameKey {
    field: number;
    key: 1 | 2;
    insert: Insert;
    entity: string;
}

export function frameKeys(f: FrameItem): FrameKey[] {
    return fieldsOf(f).flatMap((g, field) => {
        const insert = insertOf(g);
        const links = LINKS[insert];
        const one = links.includes('entity') ? ref(g.entity) : null;
        const two = links.includes('entity2') ? ref(g.entity2) : null;
        const pair = insert === 'hmip_bsl' ? [one ?? two, two ?? one] : [one, two];
        return pair.flatMap((entity, i) => (entity ? [{ field, key: (i + 1) as 1 | 2, insert, entity }] : []));
    });
}

/** Everything a frame shows or switches, each once. */
export function frameEntities(f: FrameItem): string[] {
    const all = fieldsOf(f).flatMap(g => LINKS[insertOf(g)].map(k => ref(g[k])));
    return [...new Set(all.filter((id): id is string => !!id))];
}

/** Whether a frame is only boxes flush with the wall: nothing of a frame is seen. */
export const isBare = (inserts: readonly Insert[], d: number): boolean =>
    d < 2 * IN_WALL && inserts.every(i => i === 'box');

/** How deep a frame that is not surface-mounted is with these fields. */
export const flushDepth = (fields: readonly FrameField[]): number =>
    fields.every(g => insertOf(g) === 'box') ? IN_WALL : FLUSH;

/** What the menu tells beside the keys: the sensors of a field, the power of what sits in a box. */
export function fieldInfos(g: FrameField): string[] {
    const power = insertOf(g) === 'box' ? ref(g.power) : null;
    return [...Object.values(fieldSensors(g)), power].filter((id): id is string => !!id);
}

/** Whether an insert has a display, whose `entity` is a thermostat. */
export const hasDisplay = (insert: Insert): boolean => insert === 'hmip_wth' || insert === 'hmip_sthd';

/** The sensors of a field: temperature and humidity. */
export function fieldSensors(g: FrameField): { temp: string | null; humidity: string | null } {
    const links = LINKS[insertOf(g)];
    return {
        temp: links.includes('temp') ? ref(g.temp) : null,
        humidity: links.includes('humidity') ? ref(g.humidity) : null,
    };
}

/**
 * Whether a tap opens the menu even with one key: a dimmer and a thermostat are set, a blind is moved up or down, a
 * button pressed; a sensor shows its values; what sits in a box is not switched by accident.
 */
export function opensMenu(f: FrameItem): boolean {
    return (
        isFrame(f) &&
        (frameKeys(f).some(
            k => k.insert === 'dimmer' || k.insert === 'box' || !/^(light|switch|input_boolean|fan)\./.test(k.entity),
        ) ||
            fieldsOf(f).some(g => fieldInfos(g).length > 0))
    );
}

interface StateLike {
    state: string;
    attributes: Record<string, unknown>;
}

const num = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
};

/** What a field measures: the temperature, the one a thermostat is set to, the humidity; null: not known. */
export function fieldValues(
    g: FrameField,
    states: Record<string, StateLike | undefined>,
): { temp: number | null; target: number | null; humidity: number | null } {
    const { temp, humidity } = fieldSensors(g);
    const own = hasDisplay(insertOf(g)) ? states[ref(g.entity) ?? ''] : undefined;
    return {
        temp: num(own?.attributes.current_temperature) ?? num(states[temp ?? '']?.state),
        target: own ? num(own.attributes.temperature) : null,
        humidity: num(states[humidity ?? '']?.state) ?? (own ? num(own.attributes.current_humidity) : null),
    };
}

/** What a display shows: large the temperature, below it what a thermostat is set to and the humidity; null: nothing. */
export function displayText(insert: Insert, v: ReturnType<typeof fieldValues>): { big: string; small: string } | null {
    if (!hasDisplay(insert)) {
        return null;
    }
    const big = v.temp === null ? '' : `${v.temp.toFixed(1)}°`;
    const small = [
        v.target === null ? '' : `>${v.target.toFixed(1)}`,
        v.humidity === null ? '' : `${Math.round(v.humidity)}%`,
    ];
    return big || small.some(t => t) ? { big, small: small.filter(t => t).join(' ') } : null;
}

/** The middle of each field in a frame of w × h, and the scale of its insert. */
export function frameCells(w: number, h: number, n: number, vertical: boolean): { x: number; y: number; k: number }[] {
    const k = Math.min(1, (vertical ? h : w) / frameLength(n), (vertical ? w : h) / FRAME);
    return Array.from({ length: n }, (_, i) => {
        const at = (i - (n - 1) / 2) * PITCH * k;
        return vertical ? { x: 0, y: h / 2 - at, k } : { x: at, y: h / 2, k };
    });
}

// --- the model ---

/** What is needed of the furniture builder; `face`: a flat polygon, its corners counter-clockwise seen from its front. */
export interface FrameDraw {
    box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, side: number, top?: number): void;
    face(points: P3[], color: number): void;
    line(a: P3, b: P3, strong: boolean): void;
}

export interface FrameColors {
    white: number;
    whiteTop: number;
    metal: number;
    dark: number;
}

/** Half an insert; it lies back behind the frame; the bottom of a recess stands on the wall. */
const COVER = 0.0275;
const COVER_BACK = 0.0008;
const BOTTOM = 0.002;
/** A recess in a surface-mounted frame is no deeper than a real one. */
const DEEPEST = 0.0175;
/** A face lies this far in front of what it covers. */
const SKIN = 0.0002;
/** The edge of an insert is drawn this far inside it, so that the frame does not hide it. */
const EDGE = 0.0006;
/** Half a rocker, and how far its lower and its upper edge stand out of the cover. */
const ROCKER = 0.0265;
const LOW = 0.0032;
const HIGH = 0.0016;
/** The Schuko socket: its recess, a hole and its distance from the middle, an earth contact, a guide. */
const RECESS = 0.0205;
const HOLE = 0.0028;
const HOLE_AT = 0.0095;
const CLIP = { w: 0.005, in: 0.005 };
const GUIDE = { h: 0.0055, in: 0.0025 };
/** A dimmer's knob. */
const KNOB = { r: 0.0185, out: 0.012 };
/** A cavity wall box: its rim, its opening, the screws and the device inside. */
const BOX = { rim: 0.0345, r: 0.0315, screw: 0.029, device: 0.0175 };
/** How far a device with its own housing stands out of the frame: with the frame it is 22 or 25 mm deep. */
const OUT = { hmip_wrc6: 0.0088, hmip_wth: 0.0118, hmip_sth: 0.0118, hmip_sthd: 0.0118 };
/** The display of a thermostat, from the insert's middle. */
const DISPLAY = { x: 0.0195, y0: 0.0015, y1: 0.0215 };
/** Corners of a circle; a multiple of 8, so that corners of the cover fall on them. */
const STEPS = 32;

interface Cell {
    b: FrameDraw;
    c: FrameColors;
    x: number;
    y: number;
    k: number;
    cover: number;
    floor: number;
}

const circle = (x: number, y: number, r: number, z: number, n: number): P3[] =>
    Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    });

/** The edges of a polygon. */
function outline(b: FrameDraw, p: P3[], strong: boolean): void {
    p.forEach((q, i) => b.line(q, p[(i + 1) % p.length], strong));
}

const quad = (x0: number, x1: number, y0: number, y1: number, z: number): P3[] => [
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
];

/** A closed cover, the ground of most inserts. */
function plate({ b, c, x, y, k, cover, floor }: Cell): void {
    const s = COVER * k;
    b.box(x - s, x + s, y - s, y + s, floor, cover - SKIN, c.white, c.whiteTop);
    b.face(quad(x - s, x + s, y - s, y + s, cover), c.white);
    outline(b, quad(x - s + EDGE, x + s - EDGE, y - s + EDGE, y + s - EDGE, cover + SKIN), false);
}

/** A rocker, given in metres from the insert's middle: its lower edge stands out more than its upper one. */
function rocker(cell: Cell, x0: number, x1: number, y0: number, y1: number, low = LOW, high = HIGH): void {
    const { b, c, k, cover } = cell;
    const [l, r, u, o] = [cell.x + x0 * k, cell.x + x1 * k, cell.y + y0 * k, cell.y + y1 * k];
    const [zu, zo] = [cover + low, cover + high];
    const front: P3[] = [
        [l, u, zu],
        [r, u, zu],
        [r, o, zo],
        [l, o, zo],
    ];
    b.face(front, c.white);
    const back = quad(l, r, u, o, cover);
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        b.face([back[i], back[j], front[j], front[i]], i === 2 ? c.whiteTop : c.metal);
    }
    outline(b, front, true);
}

function disc(b: FrameDraw, x: number, y: number, r: number, z: number, color: number, n = 16): void {
    const p = circle(x, y, r, z, n);
    b.face(p, color);
    outline(b, p, false);
}

function schuko(cell: Cell): void {
    const { b, c, x: cx, y: cy, k, cover, floor } = cell;
    const s = COVER * k;
    const r = RECESS * k;
    const rim = circle(cx, cy, r, cover, STEPS);
    const base = circle(cx, cy, r, floor + SKIN, STEPS);
    /** The points of the cover's edge in the same directions. */
    const edge = rim.map((_, i): P3 => {
        const a = (i / STEPS) * Math.PI * 2;
        const reach = s / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        return [cx + Math.cos(a) * reach, cy + Math.sin(a) * reach, cover];
    });
    for (let i = 0; i < STEPS; i++) {
        const j = (i + 1) % STEPS;
        b.face([rim[i], edge[i], edge[j], rim[j]], c.white);
        // the wall of the recess, seen from inside
        b.face([rim[i], rim[j], base[j], base[i]], c.whiteTop);
    }
    outline(b, rim, true);
    outline(b, quad(cx - s + EDGE, cx + s - EDGE, cy - s + EDGE, cy + s - EDGE, cover + SKIN), false);
    b.face(base, c.white);
    for (const x of [-HOLE_AT * k, HOLE_AT * k]) {
        disc(b, cx + x, cy, HOLE * k, floor + 2 * SKIN, c.dark, 12);
    }
    const inner = cover - (cover - floor) * 0.2;
    for (const side of [-1, 1]) {
        const y = [cy + side * r, cy + side * (r - CLIP.in * k)].sort((p, q) => p - q);
        b.box(cx - (CLIP.w * k) / 2, cx + (CLIP.w * k) / 2, y[0], y[1], floor, inner, c.metal, c.metal);
        const x = [cx + side * r, cx + side * (r - GUIDE.in * k)].sort((p, q) => p - q);
        b.box(x[0], x[1], cy - (GUIDE.h * k) / 2, cy + (GUIDE.h * k) / 2, floor, inner, c.white, c.whiteTop);
    }
}

function dimmer(cell: Cell): void {
    const { b, c, x, y, k, cover } = cell;
    plate(cell);
    const low = circle(x, y, KNOB.r * k, cover, STEPS);
    const top = circle(x, y, KNOB.r * k * 0.94, cover + KNOB.out * k, STEPS);
    for (let i = 0; i < STEPS; i++) {
        const j = (i + 1) % STEPS;
        b.face([low[i], low[j], top[j], top[i]], c.metal);
    }
    b.face(top, c.whiteTop);
    outline(b, low, false);
    outline(b, top, true);
    // its mark
    const z = cover + KNOB.out * k + SKIN;
    b.face(quad(x - 0.0008 * k, x + 0.0008 * k, y + 0.009 * k, y + 0.016 * k, z), c.dark);
}

function lan(cell: Cell): void {
    const { b, c, x, y, k, cover } = cell;
    plate(cell);
    // the field for its label
    outline(b, quad(x - 0.021 * k, x + 0.021 * k, y + 0.011 * k, y + 0.019 * k, cover + SKIN), false);
    for (const at of [-0.0115, 0.0115]) {
        // an RJ45 port: the opening, its latch below, the contacts above
        const cx = x + at * k;
        const cy = y - 0.006 * k;
        const p: [number, number][] = [
            [-0.006, 0.0045],
            [-0.006, -0.0035],
            [-0.0032, -0.0035],
            [-0.0032, -0.0058],
            [0.0032, -0.0058],
            [0.0032, -0.0035],
            [0.006, -0.0035],
            [0.006, 0.0045],
        ];
        const z = cover + SKIN;
        b.face(quad(cx - 0.006 * k, cx + 0.006 * k, cy - 0.0035 * k, cy + 0.0045 * k, z), c.dark);
        b.face(quad(cx - 0.0032 * k, cx + 0.0032 * k, cy - 0.0058 * k, cy - 0.0035 * k, z), c.dark);
        b.face(quad(cx - 0.0045 * k, cx + 0.0045 * k, cy + 0.0028 * k, cy + 0.0038 * k, z + SKIN), c.metal);
        outline(
            b,
            p.map(([px, py]): P3 => [cx + px * k, cy + py * k, z]),
            true,
        );
    }
}

function aerial(cell: Cell): void {
    const { b, c, x, y, k, cover } = cell;
    plate(cell);
    // television and radio beside each other, the satellite's above
    for (const [px, py, r] of [
        [-0.0095, -0.005, 0.0058],
        [0.0095, -0.005, 0.0058],
        [0, 0.0115, 0.0045],
    ]) {
        disc(b, x + px * k, y + py * k, r * k, cover + SKIN, c.metal);
        disc(b, x + px * k, y + py * k, r * 0.72 * k, cover + 2 * SKIN, c.dark);
        disc(b, x + px * k, y + py * k, r * 0.2 * k, cover + 3 * SKIN, c.metal, 8);
    }
}

function blind(cell: Cell): void {
    const { b, c, x, y, k, cover } = cell;
    plate(cell);
    rocker(cell, -ROCKER, -0.0003, -ROCKER, ROCKER);
    rocker(cell, 0.0003, ROCKER, -ROCKER, ROCKER);
    const z = cover + LOW;
    const up = (px: number, py: number): P3 => [x + px * k, y + py * k, z];
    const arrows: P3[][] = [
        [up(-0.0182, -0.003), up(-0.0084, -0.003), up(-0.0133, 0.004)],
        [up(0.0084, 0.003), up(0.0133, -0.004), up(0.0182, 0.003)],
    ];
    for (const p of arrows) {
        b.face(p, c.dark);
        outline(b, p, true);
    }
}

function hmipBsl(cell: Cell): void {
    plate(cell);
    // one key above the other; each lights up as a whole
    rocker(cell, -ROCKER, ROCKER, 0.0003, ROCKER, HIGH, LOW);
    rocker(cell, -ROCKER, ROCKER, -ROCKER, -0.0003, LOW, HIGH);
}

/** The housing of a Homematic IP device on the insert: its front stands `out` before the cover. Gives a cell on it. */
function housing(cell: Cell, out: number): Cell {
    const { b, c, x, y, k, cover, floor } = cell;
    const s = ROCKER * k;
    const front = cover + out * k;
    b.box(x - s, x + s, y - s, y + s, floor, front - SKIN, c.white, c.whiteTop);
    const p = quad(x - s, x + s, y - s, y + s, front);
    b.face(p, c.white);
    outline(b, p, true);
    p.forEach(q => b.line(q, [q[0], q[1], cover], false));
    return { ...cell, cover: front };
}

/** A small square button or window, given from the insert's middle. */
function square(cell: Cell, y: number, r: number, color: number): void {
    const { b, x, k, cover } = cell;
    const p = quad(x - r * k, x + r * k, cell.y + (y - r) * k, cell.y + (y + r) * k, cover + SKIN);
    b.face(p, color);
    outline(b, p, false);
}

/** A thermostat or a sensor with its display, its button and the two seams below; `wheel`: the thermostat's. */
function display(cell: Cell, wheel: boolean): void {
    const on = housing(cell, OUT.hmip_wth);
    const { b, c, x, y, k, cover } = on;
    const glass = quad(x - DISPLAY.x * k, x + DISPLAY.x * k, y + DISPLAY.y0 * k, y + DISPLAY.y1 * k, cover + SKIN);
    b.face(glass, c.dark);
    outline(b, glass, true);
    square(on, -0.0035, 0.0018, c.metal);
    for (const at of [-0.0085, -0.02]) {
        b.line([x - ROCKER * k, y + at * k, cover + SKIN], [x + ROCKER * k, y + at * k, cover + SKIN], false);
    }
    if (wheel) {
        const r = 0.0088 * k;
        const cy = y - 0.0145 * k;
        const low = circle(x, cy, r, cover, STEPS / 2);
        const top = circle(x, cy, r * 0.92, cover + 0.004 * k, STEPS / 2);
        low.forEach((_, i) => {
            const j = (i + 1) % low.length;
            b.face([low[i], low[j], top[j], top[i]], c.metal);
        });
        b.face(top, c.whiteTop);
        outline(b, top, true);
    }
}

/** Six keys, three at each side of a plain middle with a small light. */
function hmipWrc6(cell: Cell): void {
    const on = housing(cell, OUT.hmip_wrc6 - HIGH);
    for (const [x0, x1] of [
        [-0.0262, -0.013],
        [0.013, 0.0262],
    ]) {
        for (let i = 0; i < 3; i++) {
            const y0 = -0.0262 + i * 0.01755;
            rocker(on, x0, x1, y0, y0 + 0.0173, HIGH, HIGH);
        }
    }
    square(on, -0.012, 0.0016, cell.c.metal);
}

/** The open box as seen from the front: flat, whatever wall it sits in. */
function boxFace({ b, c, x, y, k, cover }: Cell): void {
    disc(b, x, y, BOX.rim * k, cover, c.metal, STEPS);
    disc(b, x, y, BOX.r * k, cover + SKIN, c.dark, STEPS);
    for (const side of [-1, 1]) {
        disc(b, x + side * BOX.screw * k, y, 0.0018 * k, cover + 2 * SKIN, c.metal, 8);
    }
    // the device in it with its row of clamps
    const r = BOX.device * k;
    const p = quad(x - r, x + r, y - r, y + r, cover + 2 * SKIN);
    b.face(p, c.white);
    outline(b, p, true);
    for (let i = -2; i <= 2; i++) {
        disc(b, x + i * 0.0065 * k, y - 0.012 * k, 0.0021 * k, cover + 3 * SKIN, c.dark, 8);
    }
}

const DRAW: Record<Insert, (cell: Cell) => void> = {
    schuko,
    switch: cell => {
        plate(cell);
        rocker(cell, -ROCKER, ROCKER, -ROCKER, ROCKER);
    },
    double: cell => {
        plate(cell);
        rocker(cell, -ROCKER, -0.0003, -ROCKER, ROCKER);
        rocker(cell, 0.0003, ROCKER, -ROCKER, ROCKER);
    },
    dimmer,
    lan,
    aerial,
    blind,
    blank: plate,
    box: cell => {
        plate(cell);
        // in a frame it is seen through the insert
        boxFace({ ...cell, k: (cell.k * COVER) / BOX.rim, cover: cell.cover + SKIN });
    },
    hmip_bsl: hmipBsl,
    hmip_wrc6: hmipWrc6,
    hmip_wth: cell => display(cell, true),
    hmip_sth: cell => square(housing(cell, OUT.hmip_sth), -0.0125, 0.0024, cell.c.metal),
    hmip_sthd: cell => display(cell, false),
};

/** A frame of w × h, d deep, with its inserts. */
export function drawFrame(
    b: FrameDraw,
    c: FrameColors,
    w: number,
    d: number,
    h: number,
    vertical: boolean,
    inserts: readonly Insert[],
): void {
    if (isBare(inserts, d)) {
        for (const cell of frameCells(w, h, inserts.length, vertical)) {
            boxFace({ b, c, ...cell, cover: -d / 2 + 0.001, floor: -d / 2 });
        }
        return;
    }
    const front = d / 2;
    const cover = front - Math.min(COVER_BACK, d / 4);
    const floor = Math.max(-d / 2 + Math.min(BOTTOM, d / 4), cover - DEEPEST);
    b.box(-w / 2, w / 2, 0, h, -d / 2, floor, c.white, c.whiteTop);
    // the frame around the inserts; its front as bright as they are
    const bar = (x0: number, x1: number, y0: number, y1: number): void => {
        b.box(x0, x1, y0, y1, floor, front - SKIN, c.white, c.whiteTop);
        b.face(quad(x0, x1, y0, y1, front), c.white);
    };
    const cells = frameCells(w, h, inserts.length, vertical);
    const s = COVER * cells[0].k;
    if (vertical) {
        bar(-w / 2, -s, 0, h);
        bar(s, w / 2, 0, h);
        const edges = [h, ...cells.flatMap(p => [p.y + s, p.y - s]), 0];
        for (let i = 0; i < edges.length; i += 2) {
            bar(-s, s, edges[i + 1], edges[i]);
        }
    } else {
        bar(-w / 2, w / 2, 0, h / 2 - s);
        bar(-w / 2, w / 2, h / 2 + s, h);
        const edges = [-w / 2, ...cells.flatMap(p => [p.x - s, p.x + s]), w / 2];
        for (let i = 0; i < edges.length; i += 2) {
            bar(edges[i], edges[i + 1], h / 2 - s, h / 2 + s);
        }
    }
    const rim = quad(-w / 2, w / 2, 0, h, front);
    outline(b, rim, true);
    if (d > 2 * FLUSH) {
        // a box on the wall: its edges towards the wall
        rim.forEach(p => b.line(p, [p[0], p[1], -d / 2], true));
    }
    inserts.forEach((insert, i) => DRAW[insert]({ b, c, ...cells[i], cover, floor }));
}

// --- what glows ---

/** A triangle of light on the front: x, y from the frame's lower middle, z from its front; `at`: 1 bright … 0 dark. */
export type Glow = [x: number, y: number, z: number, at: number][];

/** The place a light comes from: around the recess, along a rocker's rim, the keys of a HmIP-BSL, around a knob. */
export type GlowPart = 'key1' | 'key2' | 'led' | 'led2';

function band(inner: P3[], outer: P3[], a: number, b: number, closed: boolean): Glow[] {
    const out: Glow[] = [];
    const n = inner.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        out.push(
            [
                [...inner[i], a],
                [...outer[i], b],
                [...outer[j], b],
            ],
            [
                [...inner[i], a],
                [...outer[j], b],
                [...inner[j], a],
            ],
        );
    }
    return out;
}

/** The light of a part of an insert as triangles; `level` (0 … 1): how far a dimmer is turned up. */
export function frameGlow(
    cell: { x: number; y: number; k: number },
    insert: Insert,
    part: GlowPart,
    level = 1,
): Glow[] {
    const { x, y, k } = cell;
    const ring = (r: number, z: number, from: number, to: number, n: number): P3[] =>
        Array.from({ length: n + 1 }, (_, i) => {
            const a = from + ((to - from) * i) / n;
            return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, z];
        });
    if (insert === 'schuko') {
        const at = (r: number): P3[] => ring(r, 0.0008, 0, Math.PI * 2, STEPS);
        return [
            ...band(at(RECESS * 1.03), at(RECESS * 1.18), 1, 1, false),
            ...band(at(RECESS * 1.18), at(RECESS * 1.6), 0.5, 0, false),
        ];
    }
    if (insert === 'box') {
        const at = (r: number): P3[] => ring(r, 0.0008, 0, Math.PI * 2, STEPS);
        return [...band(at(BOX.r), at(BOX.rim), 1, 1, false), ...band(at(BOX.rim), at(BOX.rim * 1.25), 0.5, 0, false)];
    }
    if (insert === 'dimmer') {
        // from the lower left over the top to the lower right, as far as it is turned up
        const from = (Math.PI * 5) / 4;
        const to = from - ((Math.PI * 3) / 2) * Math.max(0.04, Math.min(1, level));
        const at = (r: number): P3[] => ring(r, 0.0008, from, to, STEPS).reverse();
        return [
            ...band(at(KNOB.r * 1.08), at(KNOB.r * 1.24), 1, 1, false),
            ...band(at(KNOB.r * 1.24), at(KNOB.r * 1.6), 0.5, 0, false),
        ];
    }
    const rect = (x0: number, x1: number, y0: number, y1: number, z: number, by: number): P3[] =>
        quad(x + (x0 - by) * k, x + (x1 + by) * k, y + (y0 - by) * k, y + (y1 + by) * k, z);
    const [x0, x1, y0, y1] =
        insert === 'hmip_bsl'
            ? part === 'key1' || part === 'led'
                ? [-ROCKER, ROCKER, 0.0003, ROCKER]
                : [-ROCKER, ROCKER, -ROCKER, -0.0003]
            : insert === 'double' || insert === 'blind'
              ? part === 'key1'
                  ? [-ROCKER, -0.0003, -ROCKER, ROCKER]
                  : [0.0003, ROCKER, -ROCKER, ROCKER]
              : [-ROCKER, ROCKER, -ROCKER, ROCKER];
    const box = (by: number): P3[] => rect(x0, x1, y0, y1, 0.0028, by);
    if (part === 'led' || part === 'led2') {
        // the whole key
        const p = box(-0.0006).map((q): Glow[number] => [...q, 1]);
        // its shine ends at the other key, which has a colour of its own
        const shine = box(0.007).map(([px, py, z]): P3 => [px, part === 'led' ? Math.max(y, py) : Math.min(y, py), z]);
        return [[p[0], p[1], p[2]], [p[0], p[2], p[3]], ...band(box(0), shine, 0.4, 0, true)];
    }
    return [...band(box(-0.0018), box(0), 1, 1, true), ...band(box(0), box(0.007), 0.4, 0, true)];
}

/** The seven segments of a digit: top, upper right, lower right, bottom, lower left, upper left, middle. */
const DIGITS = [
    '1111110',
    '0110000',
    '1101101',
    '1111001',
    '0110011',
    '1011011',
    '1011111',
    '1110000',
    '1111111',
    '1111011',
];
/** What is no digit: strokes from one corner to another in a box of 1 × 2, and how wide it is. */
const SIGNS: Record<string, { w: number; strokes: [number, number, number, number][] }> = {
    '.': { w: 0.35, strokes: [[0.1, 0, 0.3, 0]] },
    '-': { w: 1, strokes: [[0, 1, 1, 1]] },
    ' ': { w: 0.6, strokes: [] },
    '°': {
        w: 0.6,
        strokes: [
            [0, 2, 0.5, 2],
            [0.5, 2, 0.5, 1.5],
            [0.5, 1.5, 0, 1.5],
            [0, 1.5, 0, 2],
        ],
    },
    '%': {
        w: 1.1,
        strokes: [
            [0, 0, 1, 2],
            [0, 1.75, 0.3, 1.75],
            [0.7, 0.25, 1, 0.25],
        ],
    },
    // the temperature a thermostat is set to
    '>': {
        w: 0.8,
        strokes: [
            [0, 1.6, 0.6, 1],
            [0.6, 1, 0, 0.4],
        ],
    },
};
const SEGMENTS: [number, number, number, number][] = [
    [0, 2, 1, 2],
    [1, 2, 1, 1],
    [1, 1, 1, 0],
    [0, 0, 1, 0],
    [0, 1, 0, 0],
    [0, 2, 0, 1],
    [0, 1, 1, 1],
];
const signOf = (c: string): (typeof SIGNS)[string] =>
    SIGNS[c] ?? { w: 1, strokes: SEGMENTS.filter((_, i) => DIGITS[Number(c)]?.[i] === '1') };
const GAP = 0.45;

/** A line of a display as triangles: its middle at x, its lower edge at y, `size`: half its height. */
function writing(text: string, x: number, y: number, z: number, size: number, width: number): Glow[] {
    const signs = [...text].map(signOf);
    const long = signs.reduce((sum, s) => sum + s.w + GAP, -GAP);
    const u = Math.min(size, width / Math.max(1, long));
    const t = Math.max(size * 0.11, 0.0004);
    const out: Glow[] = [];
    let at = x - (long * u) / 2;
    for (const s of signs) {
        for (const [xa, ya, xb, yb] of s.strokes) {
            const a = [at + xa * u, y + ya * size];
            const b = [at + xb * u, y + yb * size];
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const [dx, dy] = [((b[0] - a[0]) / l) * t, ((b[1] - a[1]) / l) * t];
            const p = [
                [a[0] - dx + dy, a[1] - dy - dx],
                [b[0] + dx + dy, b[1] + dy - dx],
                [b[0] + dx - dy, b[1] + dy + dx],
                [a[0] - dx - dy, a[1] - dy + dx],
            ].map(([px, py]): Glow[number] => [px, py, z, 1]);
            out.push([p[0], p[1], p[2]], [p[0], p[2], p[3]]);
        }
        at += (s.w + GAP) * u;
    }
    return out;
}

/** What the display of a thermostat or a sensor shows, as light. */
export function displayGlow(cell: { x: number; y: number; k: number }, text: { big: string; small: string }): Glow[] {
    const { x, y, k } = cell;
    const z = OUT.hmip_wth * k;
    const width = (DISPLAY.x * 2 - 0.005) * k;
    return [
        ...writing(text.big, x, y + 0.0105 * k, z, 0.0045 * k, width),
        ...writing(text.small, x, y + 0.0035 * k, z, 0.0022 * k, width),
    ];
}
