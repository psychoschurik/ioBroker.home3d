// The surroundings of the house in 3D (data: surroundings-data.ts): a round section of the map around the plot, like
// the context of an architect's model. The ground (a disc, the areas, the roads) lies just under the plot's own
// ground and fades out at its edge; the neighbours' buildings stand as plain blocks with flat or gable roofs, the
// trees as simple crowns in the season's colours. The map's building on the plan is the house itself: not drawn.
// Three looks: the dark neon looks (dark blocks, blue edges), the light looks (a white model) and real materials.
// Every part is one draw: a handful for the whole section.
import {
    BufferGeometry,
    Color,
    ConeGeometry,
    CustomBlending,
    CylinderGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    IcosahedronGeometry,
    LineBasicMaterial,
    LineSegments,
    Mesh,
    MeshBasicMaterial,
    type Object3D,
    OneFactor,
    OneMinusSrcAlphaFactor,
    ShapeUtils,
    SrcAlphaFactor,
    Vector2,
    Vector3,
} from 'three';
import {
    acrossRidge,
    clipHalf,
    insidePolygon,
    mapToPlan,
    onPlan,
    orientedBox,
    pairs,
    seeded,
    signedArea,
    woodTrees,
    type AreaKind,
    type RoadKind,
    type SurBuilding,
    type SurPart,
    type Surroundings,
    type Vec2,
} from './surroundings-data';
import { NEON_BARK, type Season } from './trees';

export type SurLook = 'dark' | 'light' | 'natural';

export interface SurroundView {
    /** North of the plan (° clockwise from up). */
    north: number;
    look: SurLook;
    /** The plan's rooms (every floor, plan coordinates): a building of the map on them is the house itself. */
    rooms: Vec2[][];
    /** The plot: rooms and areas outside (no trees of the map in it). */
    box: { x0: number; x1: number; z0: number; z1: number } | null;
    season: Season;
}

interface Palette {
    base: number;
    areas: Record<AreaKind, number>;
    roads: Record<RoadKind, number>;
    wall: number;
    roof: number;
    flat: number;
    /** Lines along the edges of the buildings (null: none). */
    edge: number | null;
    edgeAlpha: number;
    crown: number;
    autumn: number;
    bare: number;
    needle: number;
    trunk: number;
    /** How much of a colour given in the map shows (0: the look's own). */
    own: number;
}

const PALETTES: Record<SurLook, Palette> = {
    natural: {
        base: 0xb9c3a2,
        areas: {
            farm: 0xc2c487,
            grass: 0x93b874,
            pitch: 0x84b563,
            wood: 0x6d9356,
            sand: 0xdac99a,
            paved: 0xa6a7a3,
            water: 0x6c9ec4,
        },
        roads: { water: 0x6c9ec4, rail: 0x786d63, major: 0x787c82, minor: 0x8b8f95, path: 0xc6b898 },
        wall: 0xe2dccf,
        roof: 0xa35c45,
        flat: 0x9b9a95,
        edge: null,
        edgeAlpha: 0,
        crown: 0x5a8a44,
        autumn: 0xc2782e,
        bare: 0x8f897f,
        needle: 0x3e683b,
        trunk: 0x6b4f3a,
        own: 0.75,
    },
    light: {
        base: 0xeae8e3,
        areas: {
            farm: 0xe3e5ca,
            grass: 0xd3e3c6,
            pitch: 0xcde1bf,
            wood: 0xc4d9b6,
            sand: 0xeae0c7,
            paved: 0xdad9d5,
            water: 0xc0d7e8,
        },
        roads: { water: 0xc0d7e8, rail: 0xc6c0b9, major: 0xc7cbd0, minor: 0xd1d4d8, path: 0xe0dbd0 },
        wall: 0xf6f4f0,
        roof: 0xe6e1d9,
        flat: 0xebe8e2,
        edge: 0x9aa6ba,
        edgeAlpha: 0.45,
        crown: 0xb3cf9f,
        autumn: 0xe2c79c,
        bare: 0xc8c0b4,
        needle: 0x9dbd90,
        trunk: 0xb0a596,
        own: 0,
    },
    dark: {
        base: 0x060b17,
        areas: {
            farm: 0x18210f,
            grass: 0x0b2519,
            pitch: 0x0d281b,
            wood: 0x092015,
            sand: 0x242010,
            paved: 0x131927,
            water: 0x091c38,
        },
        roads: { water: 0x0a2143, rail: 0x201a2a, major: 0x1c2640, minor: 0x171f38, path: 0x1d1b31 },
        wall: 0x0e1426,
        roof: 0x131b31,
        flat: 0x10172b,
        edge: 0x31479e,
        edgeAlpha: 0.4,
        crown: 0x175a41,
        autumn: 0x6c5a28,
        bare: 0x232c44,
        needle: 0x165a43,
        trunk: NEON_BARK,
        own: 0,
    },
};

/** How far the ground lies under the plot's own ground (m): the lawns and paths drawn in the plan stay on top. */
export const SUR_SINK = 0.05;

/** The fake light: faces turned towards it are brighter (x, y, z). */
const LIGHT = new Vector3(-0.45, 0.75, 0.5).normalize();

function on(sur: Surroundings, part: SurPart): boolean {
    return !(sur.off ?? []).includes(part);
}

/** What makes the section be built anew. */
export function surroundKey(sur: Surroundings | null | undefined, v: SurroundView): string {
    if (!sur || sur.show === false) {
        return '';
    }
    const r = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
    const rooms = v.rooms.reduce((s, p) => s + p.length + (p[0] ? p[0][0] + p[0][1] : 0), 0);
    const box = v.box ? [v.box.x0, v.box.x1, v.box.z0, v.box.z1].map(r).join(',') : '';
    return [
        sur.date,
        sur.lat.toFixed(6),
        sur.lon.toFixed(6),
        sur.radius,
        r(sur.dx ?? 0),
        r(sur.dz ?? 0),
        (sur.off ?? []).join('+'),
        sur.buildings.length,
        sur.roads.length,
        sur.areas.length,
        sur.trees.length,
        r(v.north),
        v.look,
        rooms.toFixed(2),
        box,
        r(v.season.leaf),
        r(v.season.autumn),
    ].join('|');
}

/** Collects triangles with their colours. */
class Tris {
    p: number[] = [];
    c: number[] = [];

    tri(a: number[], b: number[], c: number[], col: Color): void {
        this.p.push(...a, ...b, ...c);
        for (let i = 0; i < 3; i++) {
            this.c.push(col.r, col.g, col.b);
        }
    }

    quad(a: number[], b: number[], c: number[], d: number[], col: Color): void {
        this.tri(a, b, c, col);
        this.tri(a, c, d, col);
    }

    /** A flat polygon at height y (with holes). */
    fill(ring: Vec2[], holes: Vec2[][], y: number | ((q: Vec2) => number), col: Color): void {
        if (ring.length < 3) {
            return;
        }
        const hy = typeof y === 'number' ? () => y : y;
        const all = [ring, ...holes].flat();
        let faces: number[][];
        try {
            faces = ShapeUtils.triangulateShape(
                ring.map(([x, z]) => new Vector2(x, z)),
                holes.map(h => h.map(([x, z]) => new Vector2(x, z))),
            );
        } catch {
            return;
        }
        for (const [i, j, k] of faces) {
            const a = all[i];
            const b = all[j];
            const c = all[k];
            if (!a || !b || !c) {
                continue;
            }
            this.tri([a[0], hy(a), a[1]], [b[0], hy(b), b[1]], [c[0], hy(c), c[1]], col);
        }
    }

    geometry(): BufferGeometry | null {
        if (!this.p.length) {
            return null;
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
        g.setAttribute('color', new Float32BufferAttribute(this.c, 3));
        return g;
    }
}

/**
 * The ground's material: drawn first among the solid things (like the neon grid), each layer over the one before and
 * without depth, so whatever is drawn after it covers it at any distance (the plot's lawns, the house); it fades out
 * at the edge of the circle (blended by its own alpha, not sorted with the transparent things).
 */
function groundMaterial(r: number, c: Vec2): MeshBasicMaterial {
    const m = new MeshBasicMaterial({
        vertexColors: true,
        depthWrite: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    m.onBeforeCompile = shader => {
        shader.uniforms.uSurR = { value: r };
        shader.uniforms.uSurC = { value: new Vector2(c[0], c[1]) };
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vSurXZ;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurXZ = position.xz;');
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec2 vSurXZ;\nuniform float uSurR;\nuniform vec2 uSurC;',
            )
            .replace(
                '#include <opaque_fragment>',
                'diffuseColor.a *= 1.0 - smoothstep(uSurR * 0.8, uSurR, length(vSurXZ - uSurC));\n#include <opaque_fragment>',
            );
    };
    m.customProgramCacheKey = () => 'fp3d-sur-ground';
    return m;
}

function layer(t: Tris, mat: MeshBasicMaterial, name: string, order: number): Mesh | null {
    const g = t.geometry();
    if (!g) {
        mat.dispose();
        return null;
    }
    const m = new Mesh(g, mat);
    m.name = name;
    m.renderOrder = order;
    m.frustumCulled = false;
    return m;
}

/** A colour of the map mixed into the look's own. */
function mixed(own: number, map: string | undefined, share: number): Color {
    const c = new Color(own);
    if (map && share > 0) {
        c.lerp(new Color(map), share);
    }
    return c;
}

/** A building: its walls up to the eaves (the gables up to the ridge) and its roof, flat or gable along its length. */
function addBuilding(
    t: Tris,
    lines: number[] | null,
    b: SurBuilding,
    ring: Vec2[],
    holes: Vec2[][],
    pal: Palette,
): void {
    const y0 = b.min ?? 0;
    const eaves = Math.max(y0 + 0.3, b.h);
    const pitched = (b.roof ?? 0) > 0.2 && !holes.length;
    const box = orientedBox(ring);
    const hw = Math.max(0.5, box.wid / 2);
    const d = (q: Vec2): number => acrossRidge(box, q);
    const top = (q: Vec2): number => (pitched ? eaves + (b.roof ?? 0) * Math.max(0, 1 - Math.abs(d(q)) / hw) : eaves);
    const wall = mixed(pal.wall, b.color, pal.own);
    const ccw = signedArea(ring) > 0;
    const walls = (r: Vec2[], outward: boolean): void => {
        for (let i = 0; i < r.length; i++) {
            const a = r[i];
            const q = r[(i + 1) % r.length];
            const pts: Vec2[] = [a];
            const da = d(a);
            const dq = d(q);
            // a gable: the wall rises to the ridge where the edge crosses it
            if (pitched && da * dq < 0) {
                const k = da / (da - dq);
                pts.push([a[0] + (q[0] - a[0]) * k, a[1] + (q[1] - a[1]) * k]);
            }
            pts.push(q);
            const len = Math.hypot(q[0] - a[0], q[1] - a[1]);
            if (len < 1e-6) {
                continue;
            }
            // outward normal of the edge (x, z), for the shade
            let nx = (q[1] - a[1]) / len;
            let nz = -(q[0] - a[0]) / len;
            if (ccw !== outward) {
                nx = -nx;
                nz = -nz;
            }
            const k =
                0.74 +
                (0.2 * Math.max(0, nx * LIGHT.x + nz * LIGHT.z)) / Math.hypot(LIGHT.x, LIGHT.z) +
                (nz > 0 ? 0.04 : 0);
            const col = wall.clone().multiplyScalar(k);
            for (let j = 1; j < pts.length; j++) {
                const p0 = pts[j - 1];
                const p1 = pts[j];
                t.quad([p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], top(p1), p1[1]], [p0[0], top(p0), p0[1]], col);
                lines?.push(p0[0], top(p0), p0[1], p1[0], top(p1), p1[1]);
            }
            lines?.push(a[0], y0, a[1], a[0], top(a), a[1]);
        }
    };
    walls(ring, true);
    for (const h of holes) {
        walls(h, false);
    }
    if (!pitched) {
        const flat = mixed(pal.flat, b.roof_color, pal.own);
        t.fill(ring, holes, eaves, flat);
        if (y0 > 0.05) {
            t.fill(ring, holes, y0, flat.clone().multiplyScalar(0.6));
        }
        return;
    }
    const roof = mixed(pal.roof, b.roof_color, pal.own);
    const slope = (b.roof ?? 0) / hw;
    const v: Vec2 = [-box.u[1], box.u[0]];
    for (const side of [1, -1]) {
        const half = clipHalf(ring, q => side * d(q));
        if (half.length < 3) {
            continue;
        }
        const n = new Vector3(side * v[0] * slope, 1, side * v[1] * slope).normalize();
        const k = 0.78 + 0.24 * Math.max(0, n.dot(LIGHT));
        t.fill(half, [], top, roof.clone().multiplyScalar(k));
        if (lines && side === 1) {
            // the ridge: where the half meets the middle line
            const on = half
                .filter(q => Math.abs(d(q)) < 1e-6)
                .map(q => (q[0] - box.c[0]) * box.u[0] + (q[1] - box.c[1]) * box.u[1]);
            if (on.length >= 2) {
                const s0 = Math.min(...on);
                const s1 = Math.max(...on);
                const at = (s: number): number[] => [
                    box.c[0] + box.u[0] * s,
                    eaves + (b.roof ?? 0),
                    box.c[1] + box.u[1] * s,
                ];
                lines.push(...at(s0), ...at(s1));
            }
        }
    }
}

/** A road: a strip along its points with round joints, flat on the ground. */
function addRoad(t: Tris, line: Vec2[], w: number, col: Color): void {
    const hw = w / 2;
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-6) {
            continue;
        }
        const nx = (-(b[1] - a[1]) / len) * hw;
        const nz = ((b[0] - a[0]) / len) * hw;
        t.quad(
            [a[0] + nx, 0, a[1] + nz],
            [b[0] + nx, 0, b[1] + nz],
            [b[0] - nx, 0, b[1] - nz],
            [a[0] - nx, 0, a[1] - nz],
            col,
        );
    }
    // the joints: a disc at every bend
    for (let i = 1; i < line.length - 1; i++) {
        const [x, z] = line[i];
        const n = 10;
        for (let j = 0; j < n; j++) {
            const a0 = (j / n) * Math.PI * 2;
            const a1 = ((j + 1) / n) * Math.PI * 2;
            t.tri(
                [x, 0, z],
                [x + Math.cos(a0) * hw, 0, z + Math.sin(a0) * hw],
                [x + Math.cos(a1) * hw, 0, z + Math.sin(a1) * hw],
                col,
            );
        }
    }
}

/** A shape of the trees, made once: its points and how bright each face is. */
interface Template {
    pos: Float32Array;
    k: Float32Array;
}

function template(g: BufferGeometry): Template {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    const p = ng.getAttribute('position');
    const n = ng.getAttribute('normal');
    const pos = new Float32Array(p.count * 3);
    const k = new Float32Array(p.count);
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
        pos[i * 3] = p.getX(i);
        pos[i * 3 + 1] = p.getY(i);
        pos[i * 3 + 2] = p.getZ(i);
        v.fromBufferAttribute(n, i);
        k[i] = 0.6 + 0.4 * Math.max(0, v.dot(LIGHT));
    }
    ng.dispose();
    g.dispose();
    return { pos, k };
}

let shapes: { trunk: Template; crown: Template; cone: Template } | null = null;

function treeShapes(): { trunk: Template; crown: Template; cone: Template } {
    shapes ??= {
        trunk: template(new CylinderGeometry(0.8, 1, 1, 5).translate(0, 0.5, 0)),
        crown: template(new IcosahedronGeometry(1, 1)),
        cone: template(new ConeGeometry(1, 1, 7).translate(0, 0.5, 0)),
    };
    return shapes;
}

interface TreeAt {
    x: number;
    z: number;
    h: number;
    conifer: boolean;
    seed: number;
}

/** The trees as one mesh: trunks and crowns, the broadleaf ones in the season's colours. */
function treesMesh(list: TreeAt[], pal: Palette, season: Season): Mesh | null {
    if (!list.length) {
        return null;
    }
    const s = treeShapes();
    const per = s.trunk.k.length + Math.max(s.crown.k.length, s.cone.k.length);
    const pos = new Float32Array(list.length * per * 3);
    const col = new Float32Array(list.length * per * 3);
    let o = 0;
    const leaf = new Color(pal.crown).lerp(new Color(pal.autumn), season.autumn * 0.85);
    const crownCol = new Color(pal.bare).lerp(leaf, Math.min(1, season.leaf * 1.2));
    const trunkCol = new Color(pal.trunk);
    const needle = new Color(pal.needle);
    const put = (tp: Template, sx: number, sy: number, sz: number, x: number, y: number, z: number, c: Color): void => {
        for (let i = 0; i < tp.k.length; i++) {
            pos[o * 3] = tp.pos[i * 3] * sx + x;
            pos[o * 3 + 1] = tp.pos[i * 3 + 1] * sy + y;
            pos[o * 3 + 2] = tp.pos[i * 3 + 2] * sz + z;
            col[o * 3] = c.r * tp.k[i];
            col[o * 3 + 1] = c.g * tp.k[i];
            col[o * 3 + 2] = c.b * tp.k[i];
            o++;
        }
    };
    const tint = new Color();
    for (const tr of list) {
        const rnd = seeded(tr.seed);
        const trunkH = tr.h * (tr.conifer ? 0.22 : 0.38);
        const rt = Math.max(0.12, tr.h * 0.022);
        put(s.trunk, rt, trunkH, rt, tr.x, 0, tr.z, trunkCol);
        const vary = 0.9 + rnd() * 0.2;
        if (tr.conifer) {
            const rc = tr.h * 0.2;
            put(s.cone, rc, tr.h - trunkH * 0.6, rc, tr.x, trunkH * 0.6, tr.z, tint.copy(needle).multiplyScalar(vary));
        } else {
            const rc = tr.h * 0.3 * (0.65 + 0.35 * season.leaf);
            put(s.crown, rc, rc * 1.08, rc, tr.x, trunkH + rc * 0.85, tr.z, tint.copy(crownCol).multiplyScalar(vary));
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos.subarray(0, o * 3), 3));
    g.setAttribute('color', new Float32BufferAttribute(col.subarray(0, o * 3), 3));
    const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true }));
    m.name = 'fp3dSurTrees';
    return m;
}

/** How many trees a section draws at most (single ones first, then the woods'). */
const MAX_DRAWN_TREES = 2500;

/** The section around the house, in plan coordinates; y = 0 is the plot's ground (the group is placed there). */
export function buildSurroundings(sur: Surroundings, v: SurroundView): Group {
    const g = new Group();
    g.name = 'fp3dSurroundings';
    const pal = PALETTES[v.look];
    const dx = sur.dx ?? 0;
    const dz = sur.dz ?? 0;
    const toPlan = (flat: number[]): Vec2[] => pairs(flat).map(([e, n]) => mapToPlan(e, n, v.north, dx, dz));
    const r = sur.radius;
    const middle: Vec2 = [dx, dz];
    // the ground: a disc, the areas, then the roads, each painted over the one before
    const disc = new Tris();
    const discRing: Vec2[] = [];
    for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        discRing.push([dx + Math.cos(a) * r, dz + Math.sin(a) * r]);
    }
    disc.fill(discRing, [], -SUR_SINK - 0.01, new Color(pal.base));
    const parts: (Object3D | null)[] = [layer(disc, groundMaterial(r, middle), 'fp3dSurBase', -40)];
    const woods: Vec2[] = [];
    if (on(sur, 'areas')) {
        const t = new Tris();
        for (const a of sur.areas) {
            const ring = toPlan(a.p);
            t.fill(ring, (a.holes ?? []).map(toPlan), -SUR_SINK, new Color(pal.areas[a.k]));
            if (a.k === 'wood') {
                woods.push(...woodTrees(a).map(([e, n]) => mapToPlan(e, n, v.north, dx, dz)));
            }
        }
        parts.push(layer(t, groundMaterial(r, middle), 'fp3dSurAreas', -30));
    }
    if (on(sur, 'roads')) {
        const t = new Tris();
        for (const road of sur.roads) {
            addRoad(t, toPlan(road.p), road.w, new Color(pal.roads[road.k]));
        }
        parts.push(layer(t, groundMaterial(r, middle), 'fp3dSurRoads', -20));
    }
    const drawn: Vec2[][] = [];
    if (on(sur, 'buildings')) {
        const t = new Tris();
        const lines: number[] | null = pal.edge !== null ? [] : null;
        for (const b of sur.buildings) {
            if (onPlan(b, v.rooms, v.north, dx, dz)) {
                continue;
            }
            const ring = toPlan(b.p);
            const holes = (b.holes ?? []).map(toPlan);
            addBuilding(t, lines, b, ring, holes, pal);
            drawn.push(ring);
        }
        const geo = t.geometry();
        if (geo) {
            const m = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
            m.name = 'fp3dSurBuildings';
            m.position.y = -SUR_SINK;
            parts.push(m);
        }
        if (lines?.length) {
            const lg = new BufferGeometry();
            lg.setAttribute('position', new Float32BufferAttribute(lines, 3));
            const l = new LineSegments(
                lg,
                new LineBasicMaterial({
                    color: pal.edge ?? 0,
                    transparent: true,
                    opacity: pal.edgeAlpha,
                    depthWrite: false,
                }),
            );
            l.name = 'fp3dSurEdges';
            l.position.y = -SUR_SINK;
            parts.push(l);
        }
    }
    if (on(sur, 'trees')) {
        const box = v.box;
        const free = (x: number, z: number): boolean =>
            !box || x < box.x0 - 0.5 || x > box.x1 + 0.5 || z < box.z0 - 0.5 || z > box.z1 + 0.5;
        const list: TreeAt[] = [];
        const single = toPlan(sur.trees);
        const conifers = new Set(sur.conifers ?? []);
        single.forEach(([x, z], i) => {
            if (free(x, z)) {
                const seed = Math.round(x * 1000) ^ Math.round(z * 7919);
                list.push({ x, z, h: 8 + seeded(seed)() * 6, conifer: conifers.has(i), seed });
            }
        });
        // a wood's trees: not in a building nor on the plot, not too many
        const boxes = drawn.map(ring => {
            const xs = ring.map(q => q[0]);
            const zs = ring.map(q => q[1]);
            return { ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
        });
        for (const [x, z] of woods) {
            if (list.length >= MAX_DRAWN_TREES) {
                break;
            }
            if (!free(x, z) || Math.hypot(x - dx, z - dz) > r * 0.9) {
                continue;
            }
            if (
                boxes.some(bb => x >= bb.x0 && x <= bb.x1 && z >= bb.z0 && z <= bb.z1 && insidePolygon([x, z], bb.ring))
            ) {
                continue;
            }
            const seed = Math.round(x * 1000) ^ Math.round(z * 7919);
            const rnd = seeded(seed);
            list.push({ x, z, h: 13 + rnd() * 8, conifer: rnd() < 0.4, seed });
        }
        const m = treesMesh(list.slice(0, MAX_DRAWN_TREES), pal, v.season);
        if (m) {
            m.position.y = -SUR_SINK;
            parts.push(m);
        }
    }
    for (const p of parts) {
        if (p) {
            g.add(p);
        }
    }
    g.userData.fp3dSurRadius = r;
    return g;
}

export function disposeSurroundings(g: Object3D): void {
    g.traverse(o => {
        const m = o as Mesh;
        m.geometry?.dispose();
        const mat = m.material as MeshBasicMaterial | MeshBasicMaterial[] | undefined;
        if (Array.isArray(mat)) {
            mat.forEach(x => x.dispose());
        } else {
            mat?.dispose();
        }
    });
}
