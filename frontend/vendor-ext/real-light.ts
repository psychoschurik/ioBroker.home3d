// The style "Homely real": nothing is brightened. Every room is only as light as the sky outside, its windows, blinds and
// open doors and its lamps make it, down to a least brightness. tasks.ts (realLight) patches it into the 3D view.
//
// A small picture per floor (the light map, seen from above) holds the light at every spot; the shader of the natural
// materials multiplies floors, walls and furniture with it. It is drawn anew when the sky, a lamp, a blind or a door
// changes, never per frame. Colours are linear.
import {
    type Color,
    DataTexture,
    LinearFilter,
    type Material,
    type Mesh,
    type Object3D,
    RGBAFormat,
    Vector3,
    Vector4,
} from 'three';

export type V3 = [number, number, number];
type Vec2 = readonly [number, number];

/** The light no spot falls below: a dark room at night can still be made out. */
export const LEAST: V3 = [0.03, 0.035, 0.05];
/** The brightest value the light map holds. */
const MOST = 1.3;
/** Glass per floor area: with a tenth of it a room is as good as daylit. */
const GLASS = 11;

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number): number => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const mix = (a: V3, b: V3, t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];

export interface RealDay {
    /** The light outside. */
    light: V3;
    /** 0 by day … 1 at night (in steps of a tenth). */
    night: number;
    /** Sky behind the house: top and bottom. */
    bg: [string, string];
}

/** Sky colours by the height of the sun (degrees): clear and overcast, top and bottom (sRGB 0 … 255). The bottom is
 * the same hue as the top, only lighter: blue running into a warm tone looks wrong behind the house. */
const SKY: { el: number; clear: [V3, V3]; grey: [V3, V3] }[] = [
    {
        el: -10,
        clear: [
            [10, 14, 25],
            [20, 25, 39],
        ],
        grey: [
            [13, 15, 20],
            [28, 30, 35],
        ],
    },
    {
        el: -4,
        clear: [
            [31, 38, 66],
            [50, 55, 82],
        ],
        grey: [
            [36, 40, 50],
            [62, 66, 76],
        ],
    },
    {
        el: 1,
        clear: [
            [104, 118, 150],
            [146, 150, 170],
        ],
        grey: [
            [104, 112, 124],
            [142, 147, 155],
        ],
    },
    {
        el: 7,
        clear: [
            [176, 201, 224],
            [204, 217, 230],
        ],
        grey: [
            [158, 167, 178],
            [188, 193, 199],
        ],
    },
    {
        el: 14,
        clear: [
            [197, 219, 238],
            [220, 232, 243],
        ],
        grey: [
            [186, 194, 203],
            [208, 212, 216],
        ],
    },
];

function skyAt(elevation: number, cloud: number): [string, string] {
    const i = Math.max(
        1,
        SKY.findIndex(s => s.el >= elevation),
    );
    const [a, b] =
        elevation >= SKY[SKY.length - 1].el ? [SKY[SKY.length - 1], SKY[SKY.length - 1]] : [SKY[i - 1], SKY[i]];
    const t = a === b ? 0 : clamp((elevation - a.el) / (b.el - a.el));
    const css = (k: 0 | 1): string =>
        `#${mix(mix(a.clear[k], b.clear[k], t), mix(a.grey[k], b.grey[k], t), cloud)
            .map(v => Math.round(v).toString(16).padStart(2, '0'))
            .join('')}`;
    return [css(0), css(1)];
}

/**
 * The light outside for a height of the sun (degrees; null: unknown, taken as day) and a cloud cover (0 … 1): warm in
 * the morning and the evening, neutral by day, cold and weaker under clouds, a dark blue at night.
 */
export function realDay(elevation: number | null, cloud: number): RealDay {
    // steps small enough not to be seen, large enough that not every new value redraws the light
    const el = elevation === null ? 40 : Math.round(clamp(elevation, -12, 40) * 2) / 2;
    const c = Math.round(clamp(cloud) * 20) / 20;
    const seen = 0.42 * smooth(-7, 3, el) + 0.58 * smooth(-1, 18, el);
    const level = Math.pow(seen, 2.2) * (1 - 0.5 * c);
    const dusk = mix([0.55, 0.66, 1], [1, 0.7, 0.44], smooth(-5, 1, el));
    const clear = mix(dusk, [1, 0.985, 0.95], smooth(2, 13, el));
    const tint = mix(clear, [0.84, 0.93, 1.04], c * 0.9);
    return {
        light: tint.map((v, i) => Math.max(LEAST[i] * 0.9, v * level)) as V3,
        night: Math.round((1 - smooth(-6, 6, el)) * 10) / 10,
        bg: skyAt(el, c),
    };
}

/** An opening daylight comes through; x, z on the room's side of it. */
export interface RealWindow {
    x: number;
    z: number;
    /** Glass that is not covered (m²). */
    area: number;
    zone: number;
}

export interface RealDoor {
    x: number;
    z: number;
    a: number;
    b: number;
    /** 0 … 1 */
    open: number;
    /** Along the wall (unit vector), and how wide the opening is (m). */
    axis: Vec2;
    width: number;
}

export interface RealLamp {
    x: number;
    z: number;
    color: V3;
    level: number;
    zone: number;
    /** A spot: a narrow beam that hardly lights the rest of the room. */
    beam?: boolean;
}

/**
 * How strong a lamp is beside a ceiling lamp for the whole room (some 1500 lm): a spot in the ceiling has a quarter of
 * its light, a table lamp or one on the wall about half.
 */
const POWER: Record<string, number> = { ceiling: 1, pendant: 0.9, omni: 0.6, up: 0.6, wall: 0.45, spot: 0.35 };

/** The strength of a lamp as the light map takes it: by its brightness (0 … 1) and its kind. */
export const lampPower = (kind: string, level: number): number => level * (POWER[kind] ?? 0.6);

export interface RealIn {
    /** Rooms with their light zone (rooms joined without a wall share one). */
    rooms: { points: readonly Vec2[]; zone: number }[];
    windows: RealWindow[];
    doors: RealDoor[];
    lamps: RealLamp[];
    /** The light outside. */
    out: V3;
    /** Size of a spot of the map (m). */
    cell: number;
}

/** What does not change with the light: which zone every spot of the map belongs to. */
export interface RealGrid {
    x0: number;
    z0: number;
    w: number;
    h: number;
    cell: number;
    /** Zone per spot, -1 outside. */
    zone: Int16Array;
    /** Floor area per zone (m²). */
    area: Map<number, number>;
}

const MARGIN = 1;
/** Spots this close to a room count as part of it: the edges of its walls. */
const NEAR = 0.21;

function inside(x: number, z: number, p: readonly Vec2[]): boolean {
    let hit = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) {
            hit = !hit;
        }
    }
    return hit;
}

function edgeDistance(x: number, z: number, p: readonly Vec2[]): number {
    let best = Infinity;
    for (let i = 0; i < p.length; i++) {
        const [ax, az] = p[i];
        const [bx, bz] = p[(i + 1) % p.length];
        const dx = bx - ax;
        const dz = bz - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
}

function areaOf(p: readonly Vec2[]): number {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length];
        a += p[i][0] * q[1] - q[0] * p[i][1];
    }
    return Math.abs(a / 2);
}

export function realGrid(rooms: RealIn['rooms'], cell: number): RealGrid | null {
    const real = rooms.filter(r => r.points.length >= 3);
    if (!real.length) {
        return null;
    }
    const xs = real.flatMap(r => r.points.map(p => p[0]));
    const zs = real.flatMap(r => r.points.map(p => p[1]));
    const x0 = Math.min(...xs) - MARGIN;
    const z0 = Math.min(...zs) - MARGIN;
    const spanX = Math.max(...xs) + MARGIN - x0;
    const spanZ = Math.max(...zs) + MARGIN - z0;
    // a very large plan gets coarser spots instead of a huge map
    const size = Math.max(cell, spanX / 512, spanZ / 512);
    const w = Math.ceil(spanX / size);
    const h = Math.ceil(spanZ / size);
    const zone = new Int16Array(w * h).fill(-1);
    const dist = new Float32Array(w * h).fill(NEAR);
    const area = new Map<number, number>();
    for (const r of real) {
        area.set(r.zone, (area.get(r.zone) ?? 0) + areaOf(r.points));
        const px = r.points.map(p => p[0]);
        const pz = r.points.map(p => p[1]);
        const i0 = Math.max(0, Math.floor((Math.min(...px) - NEAR - x0) / size));
        const i1 = Math.min(w - 1, Math.ceil((Math.max(...px) + NEAR - x0) / size));
        const j0 = Math.max(0, Math.floor((Math.min(...pz) - NEAR - z0) / size));
        const j1 = Math.min(h - 1, Math.ceil((Math.max(...pz) + NEAR - z0) / size));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const x = x0 + (i + 0.5) * size;
                const z = z0 + (j + 0.5) * size;
                const n = j * w + i;
                const d = inside(x, z, r.points) ? -1 : edgeDistance(x, z, r.points);
                if (d < dist[n]) {
                    dist[n] = d;
                    zone[n] = r.zone;
                }
            }
        }
    }
    return { x0, z0, w, h, cell: size, zone, area };
}

interface Source {
    x: number;
    z: number;
    area: number;
}

/** How much of the light outside a zone gets (0 … 1), and the openings it comes through. */
export function zoneDaylight(
    input: Pick<RealIn, 'windows' | 'doors'>,
    area: Map<number, number>,
): Map<number, { level: number; from: Source[] }> {
    const own = new Map<number, Source[]>();
    for (const w of input.windows) {
        if (w.area > 0.01 && area.has(w.zone)) {
            own.set(w.zone, [...(own.get(w.zone) ?? []), w]);
        }
    }
    const level = (zone: number, from: Source[]): number =>
        1 - Math.exp((-GLASS * from.reduce((s, f) => s + f.area, 0)) / Math.max(2, area.get(zone) ?? 2));
    let now = new Map([...area.keys()].map(z => [z, { level: level(z, own.get(z) ?? []), from: own.get(z) ?? [] }]));
    // light goes on through open doors, from the brighter room into the darker one, three rooms far
    for (let pass = 0; pass < 3; pass++) {
        const next = new Map<number, { level: number; from: Source[] }>();
        for (const zone of area.keys()) {
            const from = [...(own.get(zone) ?? [])];
            for (const d of input.doors) {
                const other = d.a === zone ? d.b : d.b === zone ? d.a : null;
                if (other === null || other === zone || d.open < 0.02) {
                    continue;
                }
                // a door to the open lets the light outside in, one to a room a part of that room's light
                const there = area.has(other) ? (now.get(other)?.level ?? 0) : 1;
                if (there > level(zone, own.get(zone) ?? [])) {
                    from.push({ x: d.x, z: d.z, area: (area.has(other) ? 0.3 : 1.6) * d.open * there });
                }
            }
            next.set(zone, { level: level(zone, from), from });
        }
        now = next;
    }
    return now;
}

/** How far the light through a door carries: half of it is left there (m). */
const CARRY = 1.4;
/** Spots this close to the middle of a door's wall are read by the wall itself (m). */
const AT_WALL = 0.45;

/**
 * The light that falls through open doors: at the sill the floor is as light as on the other side, from there it runs
 * out into the darker room as a soft fan that widens with the distance. The wall the door is in gets none of it, the
 * light comes from behind it: `wall` takes the share of the light an upright surface keeps at each spot.
 */
function spill(grid: RealGrid, input: RealIn, out: Float32Array, wall?: Float32Array): void {
    const { w, h, x0, z0, cell, zone, area } = grid;
    const base = out.slice();
    const read = (x: number, z: number, of: number): V3 | null => {
        const i = Math.floor((x - x0) / cell);
        const j = Math.floor((z - z0) / cell);
        const n = j * w + i;
        return i < 0 || j < 0 || i >= w || j >= h || zone[n] !== of
            ? null
            : [base[n * 3], base[n * 3 + 1], base[n * 3 + 2]];
    };
    for (const d of input.doors) {
        if (d.open < 0.02 || d.a === d.b) {
            continue;
        }
        const [ux, uz] = d.axis;
        // which side of the wall is whose: looked up a step away from the door
        const step = 0.4;
        for (const side of [1, -1]) {
            const nx = -uz * side;
            const nz = ux * side;
            const to = [d.a, d.b].find(r => area.has(r) && read(d.x + nx * step, d.z + nz * step, r));
            if (to === undefined) {
                continue;
            }
            const from = d.a === to ? d.b : d.a;
            const there = area.has(from) ? read(d.x - nx * step, d.z - nz * step, from) : input.out;
            if (!there) {
                continue;
            }
            const far = CARRY * 4;
            const half = d.width / 2;
            for (
                let j = Math.max(0, Math.floor((d.z - far - z0) / cell));
                j < Math.min(h, (d.z + far - z0) / cell);
                j++
            ) {
                for (
                    let i = Math.max(0, Math.floor((d.x - far - x0) / cell));
                    i < Math.min(w, (d.x + far - x0) / cell);
                    i++
                ) {
                    const n = j * w + i;
                    if (zone[n] !== to) {
                        continue;
                    }
                    const dx = x0 + (i + 0.5) * cell - d.x;
                    const dz = z0 + (j + 0.5) * cell - d.z;
                    const deep = dx * nx + dz * nz;
                    if (deep < 0 || deep > far) {
                        continue;
                    }
                    const aside = Math.abs(dx * ux + dz * uz);
                    const fan = 1 - smooth(half * 0.75 + deep * 0.3, half + 0.05 + deep * 0.95, aside);
                    const k = (fan * (1 - smooth(far * 0.6, far, deep))) / (1 + (deep / CARRY) ** 2);
                    for (let a = 0; a < 3; a++) {
                        // up to the light on the other side, never on top of it: no spot gets brighter than both rooms
                        out[n * 3 + a] += Math.max(0, Math.min(MOST, there[a]) - out[n * 3 + a]) * k * d.open;
                    }
                    if (wall && deep < AT_WALL) {
                        const all = out[n * 3] + out[n * 3 + 1] + out[n * 3 + 2];
                        wall[n] = (base[n * 3] + base[n * 3 + 1] + base[n * 3 + 2]) / all;
                    }
                }
            }
        }
    }
}

/** The light at every spot of the map (linear r, g, b). */
export function realLight(grid: RealGrid, input: RealIn, wall?: Float32Array): Float32Array {
    const { w, h, x0, z0, cell, zone, area } = grid;
    const day = zoneDaylight(input, area);
    const lamps = new Map<number, RealLamp[]>();
    const add = (z: number, l: RealLamp): void => void lamps.set(z, [...(lamps.get(z) ?? []), l]);
    for (const l of input.lamps) {
        if (l.level > 0.004 && area.has(l.zone)) {
            add(l.zone, l);
        }
    }
    const direct = new Map(lamps);
    for (const d of input.doors) {
        for (const [from, to] of [
            [d.a, d.b],
            [d.b, d.a],
        ]) {
            if (from === to || d.open < 0.02 || !area.has(to)) {
                continue;
            }
            for (const l of direct.get(from) ?? []) {
                const k = (0.24 * d.open) / (1 + (Math.hypot(l.x - d.x, l.z - d.z) / 2.5) ** 2);
                add(to, { x: d.x, z: d.z, color: l.color, level: l.level * k, zone: to });
            }
        }
    }
    const out = new Float32Array(w * h * 3);
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const n = j * w + i;
            const mine = zone[n];
            if (mine < 0) {
                out.set(input.out, n * 3);
                continue;
            }
            const x = x0 + (i + 0.5) * cell;
            const z = z0 + (j + 0.5) * cell;
            const c: V3 = [LEAST[0], LEAST[1], LEAST[2]];
            const d = day.get(mine);
            if (d && d.level > 0.002) {
                // brighter towards the window, darker at the back of the room
                let near = 0;
                let all = 0;
                for (const s of d.from) {
                    near += s.area / (1 + ((x - s.x) ** 2 + (z - s.z) ** 2) / 5);
                    all += s.area;
                }
                const k = d.level * (0.5 + 0.7 * (all > 0 ? near / all : 0));
                for (let a = 0; a < 3; a++) {
                    c[a] += input.out[a] * k;
                }
            }
            const spread = Math.min(1.4, 14 / Math.max(4, area.get(mine) ?? 14));
            for (const l of lamps.get(mine) ?? []) {
                const far = (x - l.x) ** 2 + (z - l.z) ** 2;
                const k =
                    l.level *
                    (l.beam ? 0.08 * spread + 0.42 / (1 + far / 0.9) : 0.14 * spread + 0.36 / (1 + far / 1.9));
                for (let a = 0; a < 3; a++) {
                    c[a] += l.color[a] * k;
                }
            }
            for (let a = 0; a < 3; a++) {
                // several lamps add up softly instead of washing the colours out
                out[n * 3 + a] = c[a] <= 0.7 ? c[a] : 0.7 + (MOST - 0.7) * (1 - Math.exp(-(c[a] - 0.7) / (MOST - 0.7)));
            }
        }
    }
    spill(grid, input, out, wall);
    return out;
}

/** The light map of a floor as its materials see it. */
export class RealMap {
    readonly uniforms = {
        uFp3dRealMap: { value: null as DataTexture | null },
        /** x0, z0 (world) and 1 / width, 1 / depth; a width of 0: no map, the light outside. */
        uFp3dRealBox: { value: new Vector4(0, 0, 0, 0) },
    };
    private grid: RealGrid | null = null;
    private sig = '';
    private light: Float32Array | null = null;
    /** Counts the drawings: what is lit by `at` looks again when it changes. */
    version = 0;

    /** Draws the map anew when something changed; true when it did. */
    update(sig: string, input: () => RealIn): boolean {
        if (sig === this.sig) {
            return false;
        }
        this.sig = sig;
        const now = input();
        this.grid ??= realGrid(now.rooms, now.cell);
        const g = this.grid;
        if (!g) {
            return false;
        }
        const wall = new Float32Array(g.w * g.h).fill(1);
        const light = realLight(g, now, wall);
        this.light = light;
        this.version++;
        let tex = this.uniforms.uFp3dRealMap.value;
        if (!tex) {
            tex = new DataTexture(new Uint8Array(g.w * g.h * 4), g.w, g.h, RGBAFormat);
            tex.minFilter = LinearFilter;
            tex.magFilter = LinearFilter;
            this.uniforms.uFp3dRealMap.value = tex;
        }
        const data = tex.image.data as Uint8Array;
        for (let i = 0; i < g.w * g.h; i++) {
            for (let a = 0; a < 3; a++) {
                // the square root keeps the dark tones in fine steps
                data[i * 4 + a] = Math.round(Math.sqrt(clamp(light[i * 3 + a] / MOST)) * 255);
            }
            // what a wall keeps of it (its own door's light comes from behind)
            data[i * 4 + 3] = Math.round(Math.sqrt(clamp(wall[i])) * 255);
        }
        tex.needsUpdate = true;
        return true;
    }

    /** The light at a spot of the floor (plan coordinates); null outside the map. */
    at(x: number, z: number): V3 | null {
        const g = this.grid;
        if (!g || !this.light) {
            return null;
        }
        const i = Math.floor((x - g.x0) / g.cell);
        const j = Math.floor((z - g.z0) / g.cell);
        if (i < 0 || j < 0 || i >= g.w || j >= g.h) {
            return null;
        }
        const n = (j * g.w + i) * 3;
        return [this.light[n], this.light[n + 1], this.light[n + 2]];
    }

    /** Where the floor lies now (floors move when the view pulls them apart). */
    place(x: number, z: number): void {
        const g = this.grid;
        if (g) {
            this.uniforms.uFp3dRealBox.value.set(x + g.x0, z + g.z0, 1 / (g.w * g.cell), 1 / (g.h * g.cell));
        }
    }

    dispose(): void {
        this.uniforms.uFp3dRealMap.value?.dispose();
        this.uniforms.uFp3dRealMap.value = null;
        this.sig = '';
    }
}

/** For materials that belong to no floor: the light outside. */
const OUTSIDE = new RealMap();

/** The light map a material reads: its floor's, or none (it is shared per material through `userData`). */
export function realUniforms(material: { userData: Record<string, unknown> }): RealMap['uniforms'] {
    return ((material.userData.fp3dReal as RealMap | undefined) ?? OUTSIDE).uniforms;
}

/** The light outside and the switch, per view (together with the numbers of its style). */
export function realStyleUniforms(): { uStReal: { value: number }; uStRealOut: { value: Vector3 } } {
    return { uStReal: { value: 0 }, uStRealOut: { value: new Vector3(1, 1, 1) } };
}

type Tinted = Material & { color?: Color };

/**
 * An object with materials of its own (a model file) in the light of its room. The materials are shared between objects,
 * so each one gets copies, freed with `unlight`.
 */
export function lightObject(root: Object3D, light: V3): void {
    root.traverse(o => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) {
            return;
        }
        const ud = mesh.userData as { fp3dUnlit?: Tinted };
        if (!ud.fp3dUnlit) {
            ud.fp3dUnlit = mesh.material;
            mesh.material = mesh.material.clone();
        }
        const base = ud.fp3dUnlit.color;
        if (base) {
            (mesh.material as Tinted).color?.setRGB(base.r * light[0], base.g * light[1], base.b * light[2]);
        }
    });
}

/** Frees the copies `lightObject` made and puts the shared materials back. */
export function unlight(root: Object3D): void {
    root.traverse(o => {
        const mesh = o as Mesh;
        const ud = mesh.userData as { fp3dUnlit?: Tinted };
        if (ud.fp3dUnlit) {
            (mesh.material as Material).dispose();
            mesh.material = ud.fp3dUnlit;
            delete ud.fp3dUnlit;
        }
    });
}

export const REAL_GLSL = /* glsl */ `
uniform float uStReal;
uniform vec3 uStRealOut;
uniform sampler2D uFp3dRealMap;
uniform vec4 uFp3dRealBox;
// the light at a surface: read a little in front of it, so both sides of a wall get the light of their own room
vec3 fp3dRealLight(vec3 n) {
  if (uFp3dRealBox.z <= 0.0) return uStRealOut;
  vec2 uv = (vFp3dWorld.xz + n.xz * 0.09 - uFp3dRealBox.xy) * uFp3dRealBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return uStRealOut;
  vec4 t = texture2D(uFp3dRealMap, uv);
  vec3 l = t.rgb * mix(1.0, t.a, min(1.0, length(n.xz)));
  return l * l * ${MOST.toFixed(2)};
}
`;
