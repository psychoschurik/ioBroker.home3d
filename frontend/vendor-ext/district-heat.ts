// A district heating transfer station ("Fernwärme-Übergabestation", furniture type added in tasks.ts,
// districtHeating): the cabinet where the heat network meets the house. Its glass card (device-cards.ts, kind
// "district") shows the network side — flow and return temperature, the flow rate, the heat taken now and the meter
// reading — and the house side the station hands over to, both as far as their datapoints are linked.
// Built with the low-poly furniture builder of viewer/furniture.ts (local coordinates: x across, z depth with the
// front at +z, y up); its own colours come in a neon and a natural twin, like the house items'.

import type { Color } from 'three';

/** Width, depth, height (m) of a compact transfer station standing on the floor. */
export const DISTRICT_SIZE: [number, number, number] = [0.6, 0.4, 1.85];

/** Width, depth, height (m) of the shaft cover where the pipes meet the network. */
export const HEAT_POINT_SIZE: [number, number, number] = [0.6, 0.6, 0.06];

/** From this much heat the station counts as delivering (kW). */
export const DISTRICT_ON_KW = 0.2;

const DEAD = /^(unavailable|unknown|)$/i;

/** The datapoints a transfer station can be given, in the order its card lists them. */
export const DISTRICT_POINTS = [
    'heat_flow',
    'heat_return',
    'heat_rate',
    'heat_power',
    'heat_energy',
    'house_flow',
    'house_return',
    'heat_store',
] as const;

export type DistrictRole = (typeof DISTRICT_POINTS)[number];

/** A number from a datapoint, its decimal comma and a unit in the state tolerated; null: none or unknown. */
function value(st: { state: string } | null | undefined): number | null {
    if (!st || DEAD.test(String(st.state).trim())) {
        return null;
    }
    const m = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(String(st.state).replace(',', '.'));
    const n = m ? Number(m[0]) : Number.NaN;
    return Number.isFinite(n) ? n : null;
}

const unitOf = (st: { attributes: Record<string, unknown> } | null | undefined): string =>
    typeof st?.attributes.unit_of_measurement === 'string' ? st.attributes.unit_of_measurement.trim() : '';

export interface HeatState {
    state: string;
    attributes: Record<string, unknown>;
}

/** A temperature in °C, °F converted; null: none. */
export function heatTemp(st: HeatState | null | undefined): number | null {
    const n = value(st);
    return n === null ? null : /°?F$/i.test(unitOf(st)) ? ((n - 32) * 5) / 9 : n;
}

/** A flow rate in m³/h, from m³/h, l/h, l/min or l/s; null: none. */
export function heatRate(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st).toLowerCase().replace('³', '3').replace('　', '');
    if (/^l\/?min$/.test(u) || u === 'lpm') {
        return (n * 60) / 1000;
    }
    if (/^l\/?s$/.test(u)) {
        return (n * 3600) / 1000;
    }
    if (/^l\/?h$/.test(u)) {
        return n / 1000;
    }
    return n;
}

/** The heat taken now in kW, from W, kW or MW; null: none. */
export function heatPower(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st);
    if (/^W$/i.test(u)) {
        return n / 1000;
    }
    if (/^MW$/i.test(u)) {
        return n * 1000;
    }
    return n;
}

/** The meter reading in kWh, from Wh, kWh, MWh or GJ; null: none. */
export function heatEnergy(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st);
    if (/^Wh$/i.test(u)) {
        return n / 1000;
    }
    if (/^MWh$/i.test(u)) {
        return n * 1000;
    }
    if (/^GJ$/i.test(u)) {
        return n * (1000 / 3.6);
    }
    return n;
}

/** The spread between flow and return (K); null: one of them missing. */
export function heatSpread(flow: number | null, back: number | null): number | null {
    return flow === null || back === null ? null : flow - back;
}

/** The texts of the card and the form, English where a language is missing. */
export const DISTRICT_TEXT: Record<string, Record<string, string>> = {
    de: {
        district: 'Fernwärme-Übergabestation',
        heat_flow: 'Netz Vorlauf',
        heat_return: 'Netz Rücklauf',
        heat_rate: 'Durchfluss',
        heat_power: 'Wärmeleistung',
        heat_energy: 'Zählerstand',
        house_flow: 'Haus Vorlauf',
        house_return: 'Haus Rücklauf',
        heat_store: 'Speicher (Trinkwasser)',
        district_spread: 'Spreizung',
        district_on: 'liefert Wärme',
        district_off: 'keine Abnahme',
        district_unknown: 'unbekannt',
        district_hint:
            'Die Station führt die Fernwärme ins Haus. Leer gelassene Felder werden unter demselben ioBroker-Gerät oder nach dem Namen gesucht. Viele Wärmezähler werden nur alle paar Stunden ausgelesen — ihre Werte stehen dann so lange still.',
    },
    en: {
        district: 'District heating station',
        heat_flow: 'Network flow',
        heat_return: 'Network return',
        heat_rate: 'Flow rate',
        heat_power: 'Heat now',
        heat_energy: 'Meter reading',
        house_flow: 'House flow',
        house_return: 'House return',
        heat_store: 'Store (hot water)',
        district_spread: 'Spread',
        district_on: 'delivering heat',
        district_off: 'nothing taken',
        district_unknown: 'unknown',
        district_hint:
            'The station brings the district heat into the house. A field left empty is looked for below the same ioBroker device or by its name. Many heat meters are only read every few hours — their values stand still until then.',
    },
    ru: {
        district: 'Станция теплоснабжения',
        heat_flow: 'Подача из сети',
        heat_return: 'Обратка в сеть',
        heat_rate: 'Расход',
        heat_power: 'Тепловая мощность',
        heat_energy: 'Показание счётчика',
        house_flow: 'Подача в дом',
        house_return: 'Обратка из дома',
        heat_store: 'Накопитель (горячая вода)',
        district_spread: 'Перепад',
        district_on: 'подаёт тепло',
        district_off: 'отбора нет',
        district_unknown: 'неизвестно',
        district_hint:
            'Станция передаёт тепло из сети в дом. Пустое поле ищется под тем же устройством ioBroker или по имени. Многие теплосчётчики опрашиваются раз в несколько часов — до тех пор их значения не меняются.',
    },
};

/** Its own colours. */
export interface DistrictColors {
    shell: number;
    shellTop: number;
    panel: number;
    display: number;
    flow: number;
    back: number;
    cover: number;
    coverTop: number;
}

export const DISTRICT_NEON: DistrictColors = {
    shell: 0x1b2438,
    shellTop: 0x24304a,
    panel: 0x121a2a,
    display: 0x37e0ff,
    flow: 0xff5a46,
    back: 0x3f7bd8,
    cover: 0x263048,
    coverTop: 0x30405e,
};

export const DISTRICT_NATURAL: DistrictColors = {
    shell: 0xe6e5e0,
    shellTop: 0xf0efea,
    panel: 0x6f6e6b,
    display: 0x93a96b,
    flow: 0xc0392b,
    back: 0x2e5fa3,
    cover: 0x6d6f72,
    coverTop: 0x85888c,
};

/** The builder of viewer/furniture.ts, as far as this item uses it. */
export interface StationDraw {
    box(
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        side: number,
        top?: number,
        edges?: Color | null,
    ): void;
    cyl(
        cx: number,
        cz: number,
        r: number,
        y0: number,
        y1: number,
        side: number,
        top?: number,
        n?: number,
        edges?: Color | null,
    ): void;
    seg(xa: number, ya: number, za: number, xb: number, yb: number, zb: number, color?: Color): void;
}

/** The outlines this item borrows. */
export interface StationEdges {
    furn: Color;
    faint: Color;
    glow: Color;
}

/**
 * A transfer station standing at the origin, its door at the front (+z): a slim cabinet with the joint of its two
 * covers across it, the control panel with its display on the right, and the two pipes of the network going down out
 * of it — the flow in red, the return in blue.
 */
export function districtStation(
    b: StationDraw,
    dc: DistrictColors,
    e: StationEdges,
    w: number,
    d: number,
    h: number,
): void {
    const x0 = -w / 2;
    const x1 = w / 2;
    const z0 = -d / 2;
    const z1 = d / 2;
    // the cabinet, its plinth set back a little so it looks as if it stands on feet
    const plinth = Math.min(0.06, h * 0.05);
    b.box(x0 + 0.02, x1 - 0.02, 0, plinth, z0 + 0.02, z1 - 0.02, dc.panel, dc.panel, e.faint);
    b.box(x0, x1, plinth, h, z0, z1, dc.shell, dc.shellTop, e.furn);
    // the joint between the upper and the lower cover
    const joint = plinth + (h - plinth) * 0.62;
    b.seg(x0, joint, z1, x1, joint, z1, e.faint);
    b.seg(x0, joint, z0, x1, joint, z0, e.faint);
    // the control panel with its display, on the right of the front
    const px1 = x1 - 0.02;
    const px0 = Math.max(x0 + 0.02, px1 - Math.min(0.11, w * 0.22));
    const py0 = plinth + (h - plinth) * 0.72;
    const py1 = Math.min(h - 0.03, py0 + 0.19);
    b.box(px0, px1, py0, py1, z1, z1 + 0.012, dc.panel, dc.panel, e.furn);
    b.box(px0 + 0.012, px1 - 0.012, py1 - 0.065, py1 - 0.03, z1 + 0.012, z1 + 0.016, dc.display, dc.display, e.glow);
    // the pipes of the network, out of the bottom: the flow at the left, the return at the right
    const r = Math.min(0.018, w * 0.04);
    const pz = z0 + d * 0.3;
    b.cyl(x0 + w * 0.25, pz, r, -0.1, plinth + 0.08, dc.flow, dc.flow, 10, e.faint);
    b.cyl(x1 - w * 0.25, pz, r, -0.1, plinth + 0.08, dc.back, dc.back, 10, e.faint);
}

/** How far out of the house the connection is drawn (m). */
export const DISTRICT_REACH = 3;

/** How deep under the floor the two pipes run (m). */
export const DISTRICT_DEPTH = 0.35;

/** The two pipes side by side, half this apart (m). */
const GAP = 0.12;

export type Vec3 = [number, number, number];

/** The house as the pipes see it: the outer bounds of its rooms on that floor. */
export interface HouseBox {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}

/** The outer bounds of a floor's rooms: where its walls are, as far as the pipes need to know. */
export function houseBox(rooms: { points?: [number, number][] }[] | undefined): HouseBox | null {
    const pts = (rooms ?? []).flatMap(r => r.points ?? []);
    if (pts.length < 3) {
        return null;
    }
    const xs = pts.map(q => q[0]);
    const zs = pts.map(q => q[1]);
    return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

/** The shaft nearest to a station on its floor, if one stands there; else null. */
export function nearestShaft(
    items: { type: string; x?: number; z?: number }[] | undefined,
    x: number,
    z: number,
): [number, number] | null {
    let best: [number, number] | null = null;
    let near = Infinity;
    for (const f of items ?? []) {
        if (f.type !== 'heat_point' || typeof f.x !== 'number' || typeof f.z !== 'number') {
            continue;
        }
        const dist = Math.hypot(f.x - x, f.z - z);
        if (dist < near) {
            near = dist;
            best = [f.x, f.z];
        }
    }
    return best;
}

/** The key under which a station's pipe keeps a way laid by hand, as the energy cables do. */
export function districtKey(furnitureId: string, side: 'flow' | 'return'): string {
    return `heat:${furnitureId}:${side}`;
}

/**
 * Where the two pipes of the network run: from under the station straight to the nearest outer wall and out to the
 * street, both in the ground beside each other. The flow comes in, so its points lead towards the station; the
 * return leaves, so its points lead away — the light then runs the way the water does.
 */
export function districtRuns(
    x: number,
    z: number,
    box: HouseBox,
    reach = DISTRICT_REACH,
    shaft?: [number, number] | null,
): { flow: Vec3[]; back: Vec3[] } {
    const d = DISTRICT_DEPTH;
    // which wall is nearest: west, east, north or south
    const ways: [number, number, number][] = [
        [x - box.x0, -1, 0],
        [box.x1 - x, 1, 0],
        [z - box.z0, 0, -1],
        [box.z1 - z, 0, 1],
    ];
    const [, sx, sz] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
    // the point where they leave the house, and how far out they go
    const wallX = sx === 0 ? x : sx < 0 ? box.x0 : box.x1;
    const wallZ = sz === 0 ? z : sz < 0 ? box.z0 : box.z1;
    // with a shaft outside the pipes end there, else a few metres past the wall
    const outX = shaft ? shaft[0] : wallX + sx * reach;
    const outZ = shaft ? shaft[1] : wallZ + sz * reach;
    // the pipes lie beside each other, across the way they run
    const aX = -sz * (GAP / 2);
    const aZ = sx * (GAP / 2);
    const run = (ox: number, oz: number): Vec3[] => [
        [x + ox, 0.05, z + oz],
        [x + ox, -d, z + oz],
        [wallX + ox, -d, wallZ + oz],
        [outX + ox, -d, outZ + oz],
    ];
    return { flow: run(aX, aZ).reverse(), back: run(-aX, -aZ) };
}

/**
 * How fast the light runs in the pipes, from the flow rate (m³/h) on the scale of watts on a cable: resting without
 * a rate, a slow glow at a trickle, as fast as a strong cable at 1 m³/h.
 */
export function districtFlow(rate: number | null): number {
    if (rate === null || rate <= 0.0005) {
        return 0;
    }
    return Math.min(2500, 300 + rate * 2200);
}

/**
 * The shaft where the pipes meet the network, lying in the ground outside: a round cover in its frame, with the
 * two bars of its lid. It is the counterpart of the grid point on the electric side — moving it moves the end of
 * the pipes.
 */
export function heatShaft(b: StationDraw, dc: DistrictColors, e: StationEdges, w: number, d: number, h: number): void {
    const r = Math.min(w, d) / 2;
    b.cyl(0, 0, r, 0, h * 0.5, dc.cover, dc.coverTop, 24, e.furn);
    b.cyl(0, 0, r * 0.88, h * 0.4, h, dc.coverTop, dc.coverTop, 24, e.faint);
    for (const z of [-r * 0.3, r * 0.3]) {
        b.box(-r * 0.55, r * 0.55, h, h + 0.004, z - 0.015, z + 0.015, dc.cover, dc.cover, e.faint);
    }
}
