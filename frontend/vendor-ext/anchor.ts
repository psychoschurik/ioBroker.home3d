// A boat's anchor (furniture type "anchor", placed at the bow roller): stowed at the roller, hanging on its chain, or
// on the seabed with the chain as a catenary from the roller down to the ground and lying on it up to the anchor. A
// label with the chain length and the depth, a sandy patch on the seabed and the alarm circle on the water. Three kinds
// of anchor: a spade with a roll-bar (Rocna, 25 kg, after the maker's dimension drawing), a plough (Delta, 25 kg) and
// the classic stock anchor.
import {
    BufferGeometry,
    CanvasTexture,
    CatmullRomCurve3,
    CircleGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    ExtrudeGeometry,
    Float32BufferAttribute,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Path,
    RingGeometry,
    Shape,
    SphereGeometry,
    SRGBColorSpace,
    Sprite,
    SpriteMaterial,
    TorusGeometry,
    TubeGeometry,
    Vector3,
    type Material,
    type Texture,
} from 'three';

/** The kinds of anchor, the first the usual one: a spade with a roll-bar, a plough, the classic stock anchor. */
export const ANCHOR_KINDS = ['rocna', 'delta', 'stock'] as const;
export type AnchorKind = (typeof ANCHOR_KINDS)[number];

/** One anchor as the 3D view reports it. */
export interface AnchorState {
    id: string;
    /** Its kind (`anchor_kind` of the item); null or missing: a Rocna. */
    kind?: AnchorKind | null;
    /** The floor it stands on (the deck). */
    floor: string;
    x: number;
    z: number;
    /** The item's rotation in degrees; its back (local −z) is where the chain leads out: the bow. */
    rotation: number;
    /** The item's length (m): the roller is at its back end. */
    length: number;
    /** Height of the roller's top over the deck (m, the item's mounting height); null or missing: a usual one. */
    rollerY?: number | null;
    /** Chain out (m); null: no sensor, the anchor shows stowed. */
    chain: number | null;
    /** Water depth (m, below the waterline); null: unknown. */
    depth: number | null;
    /** Horizontal distance boat → anchor (m, e.g. from the GPS); null: a chain with a little slack. */
    distance: number | null;
    /** Radius of the anchor alarm (m): a circle on the water; null: none. */
    radius: number | null;
    /** The anchor alarm has gone off. */
    alarm: boolean;
    /** The text over the bow; empty: none. */
    label: string;
}

/** Where the anchor is in the scene. */
export interface AnchorScene {
    /** Height of the floor the anchor stands on. */
    deckY: number;
    /** Height of the water surface. */
    waterY: number;
    /** A light look (day theme, natural style). */
    light: boolean;
}

/** Below this much chain the anchor counts as stowed. */
export const STOWED_CHAIN = 0.3;
/** Assumed depth without a sensor (m). */
const DEFAULT_DEPTH = 5;
/** Height of the roller over the deck unless set. */
const ROLLER_Y = 0.12;
/** Length of the stock anchor from the crown to its ring (m). */
const STOCK_SIZE = 0.85;

/** How the chain runs: the hanging part is a catenary that touches the seabed tangentially, the rest lies on it. */
export interface ChainShape {
    /** Catenary parameter (horizontal tension per weight of a metre of chain); 0: no catenary. */
    a: number;
    /** Horizontal reach of the hanging part, roller → touchdown (m). */
    xs: number;
    /** Length of the hanging part (m). */
    s: number;
    /** Horizontal distance roller → anchor (m). */
    reach: number;
    /** The anchor lies on the seabed. */
    ground: boolean;
}

/**
 * The run of `length` m of chain from a roller `drop` m above the seabed. `target`: the wanted horizontal distance
 * to the anchor (clamped between the chain going straight down and the chain just lifting off the ground); null: in
 * between, a chain with some slack as on a calm day.
 */
export function chainShape(length: number, drop: number, target: number | null): ChainShape {
    if (drop <= 0.01) {
        return { a: 0, xs: 0, s: 0, reach: length, ground: true };
    }
    if (length <= drop) {
        return { a: 0, xs: 0, s: length, reach: 0, ground: false };
    }
    const xsOf = (a: number): number => a * Math.acosh(1 + drop / a);
    const sOf = (a: number): number => Math.sqrt(drop * drop + 2 * a * drop);
    const reachOf = (a: number): number => xsOf(a) + length - sOf(a);
    // the most tension that still leaves the chain on the ground at the anchor
    const aMax = (length * length - drop * drop) / (2 * drop);
    const lo = length - drop;
    const hi = xsOf(aMax);
    const want =
        target === null || !Number.isFinite(target) ? lo + 0.55 * (hi - lo) : Math.min(hi, Math.max(lo, target));
    // the reach grows with the tension: bisection
    let a0 = 1e-6;
    let a1 = aMax;
    for (let i = 0; i < 80; i++) {
        const m = (a0 + a1) / 2;
        if (reachOf(m) < want) {
            a0 = m;
        } else {
            a1 = m;
        }
    }
    const a = (a0 + a1) / 2;
    return { a, xs: xsOf(a), s: sOf(a), reach: reachOf(a), ground: true };
}

/** Points of the chain in the vertical plane of the bow: [h forward of the roller, v relative to the roller]. */
export function chainPoints(shape: ChainShape, length: number, drop: number): [number, number][] {
    if (!shape.ground) {
        return [0, 0.25, 0.5, 0.75, 1].map(k => [0, -length * k]);
    }
    const out: [number, number][] = [];
    if (shape.a > 0) {
        const n = 48;
        for (let i = 0; i <= n; i++) {
            // from the roller (q = xs) to the touchdown (q = 0), denser near the bottom where it bends
            const q = shape.xs * (1 - i / n) ** 1.3;
            out.push([shape.xs - q, -drop + shape.a * (Math.cosh(q / shape.a) - 1)]);
        }
    } else {
        out.push([0, 0], [0, -drop]);
    }
    const rest = shape.reach - shape.xs;
    const steps = Math.max(1, Math.ceil(rest / 2));
    for (let i = 1; i <= steps; i++) {
        out.push([shape.xs + (rest * i) / steps, -drop]);
    }
    return out;
}

const UP = new Vector3(0, 1, 0);
const LIGHT = new Vector3(0.35, 0.85, 0.4).normalize();
const FILL = new Vector3(-0.75, 0.1, -0.65).normalize();

/**
 * Colours by the light of a fixed sun (the scene uses unlit materials): a vertex colour per normal. `light`: where the
 * sun stands as the geometry sees it, for one that is turned afterwards.
 */
export function shade(
    geo: BufferGeometry,
    base: Color,
    stripe?: (vertex: number) => number,
    light: Vector3 = LIGHT,
): BufferGeometry {
    const n = geo.getAttribute('normal');
    const colors = new Float32Array(n.count * 3);
    const v = new Vector3();
    for (let i = 0; i < n.count; i++) {
        v.fromBufferAttribute(n, i);
        const k = (0.5 + 0.5 * Math.max(0, v.dot(light))) * (stripe ? stripe(i) : 1);
        colors[i * 3] = base.r * k;
        colors[i * 3 + 1] = base.g * k;
        colors[i * 3 + 2] = base.b * k;
    }
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return geo;
}

// The anchor is measured in the maker's drawing (side view as it lies in the bow roller, the shank level, the shackle
// left): [px right, px down]. Its overall length there is 1355 px, 971 mm on the anchor of 25 kg.
const PX = 0.971 / 1355;
/** The forward end of the slot for the shackle: the model's origin, there the chain ends. */
const SHACKLE: [number, number] = [102, 111];
/** Where the shank rests on the roller when stowed: its lower edge, just behind the bend. */
const ON_ROLLER: [number, number] = [640, 197];
/** The lower edge of the shank falls towards the fluke by this angle (rad): stowed, it lies flat on the roller. */
const SHANK_EDGE = Math.atan2(63, 583);
/** Hanging on the shackle, the centre of gravity (in the fluke) is this far below the line of the shank (rad). */
const HANG = Math.atan2(329, 1028);
/** Set in the ground, the shank points down to the chain by this angle (rad): the fluke digs in at a good 30°. */
const DUG_IN = 0.35;

/** A point of the drawing in the model: x up, y along the shank to the shackle (the boat), z across. */
function at(px: number, py: number, z = 0): Vector3 {
    return new Vector3((SHACKLE[1] - py) * PX, (SHACKLE[0] - px) * PX, z);
}

/** Plane faces with hard edges; each a convex outline and the direction it looks to (roughly). */
function plates(faces: [Vector3[], Vector3][]): BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const n = new Vector3();
    for (const [outline, out] of faces) {
        for (let i = 2; i < outline.length; i++) {
            const a = outline[0];
            let b = outline[i - 1];
            let c = outline[i];
            n.crossVectors(b.clone().sub(a), c.clone().sub(a));
            if (n.dot(out) < 0) {
                [b, c] = [c, b];
                n.negate();
            }
            n.normalize();
            for (const p of [a, b, c]) {
                pos.push(p.x, p.y, p.z);
                nor.push(n.x, n.y, n.z);
            }
        }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    return geo;
}

/** The shank: a plate, bent forward over the tip, with the slot for the shackle and the hole for a trip line. */
function shankGeometry(): BufferGeometry {
    const p = (px: number, py: number): [number, number] => {
        const v = at(px, py);
        return [v.x, v.y];
    };
    const s = new Shape();
    s.moveTo(...p(988, 550));
    s.lineTo(...p(1033, 415));
    s.bezierCurveTo(...p(1043, 380), ...p(1025, 338), ...p(987, 322));
    s.lineTo(...p(690, 205));
    s.lineTo(...p(678, 201));
    s.lineTo(...p(95, 138));
    s.bezierCurveTo(...p(62, 132), ...p(62, 86), ...p(98, 84));
    s.lineTo(...p(705, 87));
    s.lineTo(...p(720, 89));
    s.lineTo(...p(1115, 195));
    s.quadraticCurveTo(...p(1144, 203), ...p(1152, 230));
    s.lineTo(...p(1250, 497));
    const slot = new Path();
    slot.moveTo(...p(100, 101));
    slot.lineTo(...p(149, 104));
    slot.bezierCurveTo(...p(164, 105), ...p(164, 126), ...p(149, 126));
    slot.lineTo(...p(100, 122));
    slot.bezierCurveTo(...p(85, 121), ...p(85, 101), ...p(100, 101));
    const hole = new Path();
    const c = p(1112, 234);
    hole.absarc(c[0], c[1], 13 * PX, 0, Math.PI * 2, true);
    s.holes.push(slot, hole);
    const thick = 0.016;
    return new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -thick / 2);
}

/** The fluke: two halves folded up along the keel (concave), the heel turned up, the tip filled with ballast below. */
function flukeGeometry(): BufferGeometry {
    // from the tip to the heel: the keel, the outer edge and its distance from the middle (m)
    const rows: [[number, number], [number, number], number][] = [
        [[664, 624], [664, 623], 0.006],
        [[1160, 522], [1160, 463], 0.18],
        [[1300, 493], [1300, 396], 0.232],
        [[1365, 480], [1345, 383], 0.232],
        [[1422, 432], [1407, 357], 0.205],
    ];
    const up = new Vector3(1, 0, 0);
    const down = new Vector3(-1, 0, 0);
    const aft = new Vector3(0, -1, 0);
    const plate = new Vector3(-0.008, 0, 0);
    const faces: [Vector3[], Vector3][] = [];
    for (const side of [-1, 1]) {
        const out = new Vector3(0, 0, side);
        const keel = rows.map(([k]) => at(...k));
        const edge = rows.map(([, e, w]) => at(...e, side * w));
        const under = (v: Vector3): Vector3 => v.clone().add(plate);
        for (let i = 0; i + 1 < rows.length; i++) {
            const top = [keel[i], edge[i], edge[i + 1], keel[i + 1]];
            faces.push([top, up], [top.map(under), down]);
            faces.push([[edge[i], edge[i + 1], under(edge[i + 1]), under(edge[i])], out]);
        }
        const h = rows.length - 1;
        faces.push([[keel[h], edge[h], under(edge[h]), under(keel[h])], aft]);
        // the ballast: a wedge below the tip
        const [tip, b0, b1] = [at(664, 624), at(732, 635, side * 0.016), at(1177, 545, side * 0.06)];
        const [m0, m1] = [at(732, 635), at(1177, 545)];
        const [t0, t1] = [at(732, 602, side * 0.026), at(1177, 499, side * 0.066)];
        faces.push([[tip, m0, b0], down], [[m0, b0, b1, m1], down]);
        faces.push([[tip, b0, t0], out], [[b0, b1, t1, t0], out], [[m1, b1, t1, at(1177, 519)], aft]);
    }
    return plates(faces);
}

/** The roll-bar: a hoop of tube over the heel from one edge of the fluke to the other. */
function rollBar(): BufferGeometry[] {
    const r = 16 * PX;
    const points: Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
        const t = (Math.PI * i) / 24;
        const h = Math.sin(t);
        points.push(at(1303 + 54 * h, 455 - 370 * h, 0.231 * Math.cos(t)));
    }
    const ends = [points[0], points[24]].map(p => new SphereGeometry(r, 10, 6).translate(p.x, p.y, p.z));
    return [new TubeGeometry(new CatmullRomCurve3(points), 40, r, 10, false), ...ends];
}

/** The bow of the shackle the chain ends in, through the hole at the front of the shank. */
function shackleBow(): BufferGeometry {
    return new TorusGeometry(0.026, 0.007, 8, 20).rotateY(Math.PI / 2).translate(0, 0.02, 0);
}

// The plough (Delta, 25 kg: 0.98 m long, its fluke 0.44 m wide), in metres: u from the hole for the shackle towards the
// heel, h up from the line of the shank, w across. The fluke is a share with two wings falling away from its ridge.
/** A point of the plough in the model. */
function dv(u: number, h: number, w = 0): Vector3 {
    return new Vector3(h, -u, w);
}
/** The ridge of the share from the tip (forward, under the middle of the shank) to the heel: its height at `u`. */
function ridgeH(u: number): number {
    return -0.355 + ((u - 0.4) / 0.565) * 0.18;
}
/** How steeply the wings fall away from the ridge (tan). */
const WING = 0.445;

/** The plough's shank: a tapered blade, deep where it sits on the ridge of the share, with the hole for the shackle. */
function deltaShank(): BufferGeometry {
    const q = (u: number, h: number): [number, number] => [h, -u];
    const s = new Shape();
    s.moveTo(...q(0.035, 0.032));
    s.lineTo(...q(0.5, 0.036));
    s.quadraticCurveTo(...q(0.7, 0.04), ...q(0.78, 0));
    s.bezierCurveTo(...q(0.86, -0.04), ...q(0.93, -0.12), ...q(0.965, ridgeH(0.965)));
    // it sits on the rear part of the ridge and curves up from it into a slender bar
    s.lineTo(...q(0.7, ridgeH(0.7)));
    s.bezierCurveTo(...q(0.62, -0.17), ...q(0.54, -0.08), ...q(0.46, -0.065));
    s.lineTo(...q(0.035, -0.032));
    // the rounded nose around the hole
    s.absarc(0, -0.035, 0.032, Math.PI, 0, true);
    const hole = new Path();
    hole.absarc(0, -0.035, 0.013, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const thick = 0.02;
    return new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -thick / 2);
}

/** The plough's share: two flat wings falling away from the ridge (convex), the tip weighted with a toe below. */
function deltaFluke(): BufferGeometry {
    // from the tip to the heel: where on the ridge, where on the outer edge and its distance from the middle (m)
    const rows: [number, number, number][] = [
        [0.4, 0.4, 0.006],
        [0.55, 0.55, 0.1],
        [0.7, 0.7, 0.165],
        [0.85, 0.85, 0.212],
        [0.965, 0.935, 0.222],
    ];
    const up = new Vector3(1, 0, 0);
    const down = new Vector3(-1, 0, 0);
    const aft = new Vector3(0, -1, 0);
    const plate = new Vector3(-0.012, 0, 0);
    const under = (v: Vector3): Vector3 => v.clone().add(plate);
    const faces: [Vector3[], Vector3][] = [];
    for (const side of [-1, 1]) {
        const out = new Vector3(0, 0, side);
        const ridge = rows.map(([u]) => dv(u, ridgeH(u)));
        const edge = rows.map(([, u, w]) => dv(u, ridgeH(u) - w * WING, side * w));
        for (let i = 0; i + 1 < rows.length; i++) {
            const top = [ridge[i], edge[i], edge[i + 1], ridge[i + 1]];
            faces.push([top, up], [top.map(under), down]);
            faces.push([[edge[i], edge[i + 1], under(edge[i + 1]), under(edge[i])], out]);
        }
        const h = rows.length - 1;
        faces.push([[ridge[h], edge[h], under(edge[h]), under(ridge[h])], aft]);
        // the toe: a wedge of ballast below the tip
        const tip = under(ridge[0]);
        const [m0, m1] = [dv(0.46, ridgeH(0.46) - 0.05), dv(0.64, ridgeH(0.64) - 0.04)];
        const [b0, b1] = [dv(0.46, ridgeH(0.46) - 0.038, side * 0.02), dv(0.64, ridgeH(0.64) - 0.028, side * 0.055)];
        const [t0, t1] = [
            dv(0.46, ridgeH(0.46) - 0.03 * WING - 0.012, side * 0.03),
            dv(0.64, ridgeH(0.64) - 0.075 * WING - 0.012, side * 0.075),
        ];
        faces.push([[tip, m0, b0], down], [[m0, b0, b1, m1], down]);
        faces.push([[tip, b0, t0], out], [[b0, b1, t1, t0], out], [[m1, b1, t1, dv(0.64, ridgeH(0.64) - 0.012)], aft]);
    }
    return plates(faces);
}

/**
 * The classic stock anchor: the crown `STOCK_SIZE` below the ring at its top, the arms in the x/y plane (upright when
 * stowed), the stock across them along z.
 */
function stockParts(): BufferGeometry[] {
    const s = STOCK_SIZE;
    const r = s * 0.38;
    const parts: BufferGeometry[] = [
        new CylinderGeometry(0.03, 0.034, s * 0.94, 10).translate(0, s * 0.47, 0),
        new TorusGeometry(s * 0.08, 0.016, 8, 24).translate(0, s * 1.02, 0),
        new CylinderGeometry(0.022, 0.022, s * 0.6, 8).rotateX(Math.PI / 2).translate(0, s * 0.86, 0),
        ...[-1, 1].map(z => new SphereGeometry(0.04, 10, 8).translate(0, s * 0.86, z * s * 0.3)),
        // the arms: half a ring below the crown's centre, the crown at its lowest point
        new TorusGeometry(r, 0.032, 8, 32, Math.PI).rotateZ(Math.PI).translate(0, r, 0),
        new SphereGeometry(0.05, 12, 10),
        // the flukes: flat blades at the tips of the arms
        ...[-1, 1].map(x =>
            new ConeGeometry(0.1, 0.24, 4)
                .scale(1, 1, 0.3)
                .rotateZ(-x * 0.5)
                .translate(x * (r + 0.03), r + 0.08, 0),
        ),
    ];
    // the chain ends at the top of the ring
    return parts.map(p => p.translate(0, -s * 1.1, 0));
}

/** How a kind of anchor is built and how it lies. */
interface KindModel {
    /** Its parts in the model: the shackle at the origin, y along the shank to the shackle, x up, z across. */
    parts: () => BufferGeometry[];
    /** Stowed: the point of it that rests on the roller. */
    onRoller: Vector3;
    /** Stowed: the shank falls towards the fluke by this angle (rad), so that it lies on the roller. */
    edge: number;
    /** Hanging on the shackle: the line of the shank leans this far from the vertical (rad), its weight below. */
    hang: number;
    /** Set: the shank points down to the chain by this angle (rad), below 0 up to it. */
    dugIn: number;
}

const KINDS: Record<AnchorKind, KindModel> = {
    rocna: {
        parts: () => [shankGeometry(), flukeGeometry(), ...rollBar(), shackleBow()],
        onRoller: at(...ON_ROLLER),
        edge: SHANK_EDGE,
        hang: HANG,
        dugIn: DUG_IN,
    },
    delta: {
        parts: () => [deltaShank(), deltaFluke(), shackleBow()],
        // the lower edge of the shank just before it bends down to the share
        onRoller: dv(0.4, -0.06),
        edge: Math.atan2(0.033, 0.425),
        // its weight lies in the share, towards the toe
        hang: Math.atan2(0.23, 0.61),
        dugIn: 0.35,
    },
    stock: {
        parts: stockParts,
        // the shank's lower side, the crown hanging out over the stem
        onRoller: new Vector3(-0.033, -STOCK_SIZE * 1.1 + 0.22, 0),
        edge: 0,
        hang: 0,
        // on the ground the ring is a little up, one fluke dug in
        dugIn: -Math.atan(0.22),
    },
};

/** The kind of an anchor: a known one, else the usual Rocna. */
export function anchorKind(kind: string | null | undefined): AnchorKind {
    return (ANCHOR_KINDS as readonly string[]).includes(kind ?? '') ? (kind as AnchorKind) : 'rocna';
}

/**
 * The anchor of a kind with its shackle at `shackle`, the shank along `shank` (fluke → shackle) and its upper side (where
 * a Rocna has its roll-bar) towards `upper`.
 */
function anchorModel(kind: KindModel, color: Color, shackle: Vector3, shank: Vector3, upper: Vector3): Group {
    const g = new Group();
    const y = shank.clone().normalize();
    const x = upper.clone().addScaledVector(y, -upper.dot(y)).normalize();
    const z = new Vector3().crossVectors(x, y);
    g.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    g.position.copy(shackle);
    const local = (v: Vector3): Vector3 => new Vector3(v.dot(x), v.dot(y), v.dot(z));
    const light = local(LIGHT);
    // a weak second light from the side the sun does not reach, else the plates there run into each other
    const fill = local(FILL);
    const mat = new MeshBasicMaterial({ vertexColors: true });
    for (const geo of kind.parts()) {
        const n = geo.getAttribute('normal');
        const glow = (i: number): number =>
            1 + 0.4 * Math.max(0, n.getX(i) * fill.x + n.getY(i) * fill.y + n.getZ(i) * fill.z);
        g.add(new Mesh(shade(geo, color, glow, light), mat));
    }
    return g;
}

/** The chain as a tube along the points, its links as alternating light and dark rings. */
function chainMesh(points: Vector3[], color: Color): Mesh {
    const curve = new CatmullRomCurve3(points, false, 'centripetal');
    const length = curve.getLength();
    const segments = Math.max(8, Math.min(1200, Math.round(length / 0.1)));
    const radial = 6;
    const geo = new TubeGeometry(curve, segments, 0.03, radial, false);
    shade(geo, color, i => (Math.floor(i / (radial + 1)) % 2 ? 0.62 : 1));
    return new Mesh(geo, new MeshBasicMaterial({ vertexColors: true }));
}

/** A label as a sprite that always faces the camera, drawn over everything. */
export function labelSprite(
    text: string,
    light: boolean,
    tone: 'alarm' | 'warn' | null = null,
    height = 0.032,
): Sprite {
    const alarm = tone === 'alarm';
    const warn = tone === 'warn';
    const font = '600 46px system-ui, -apple-system, "Segoe UI", sans-serif';
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 56;
    const h = 76;
    canvas.width = w;
    canvas.height = h;
    ctx.font = font;
    ctx.fillStyle = alarm
        ? 'rgba(200,40,40,0.92)'
        : warn
          ? 'rgba(230,150,20,0.92)'
          : light
            ? 'rgba(255,255,255,0.9)'
            : 'rgba(12,22,36,0.86)';
    ctx.strokeStyle = alarm ? '#ff8a80' : warn ? '#ffd27a' : light ? 'rgba(20,60,90,0.35)' : 'rgba(110,200,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(2, 2, w - 4, h - 4, 18);
    } else {
        ctx.rect(2, 2, w - 4, h - 4);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = alarm || warn ? '#fff' : light ? '#123' : '#e6f4ff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 28, h / 2 + 2);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    // the same size on the screen at every distance, like the other labels (about 30 px high)
    const sprite = new Sprite(
        new SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false }),
    );
    sprite.scale.set((height * w) / h, height, 1);
    sprite.renderOrder = 20;
    return sprite;
}

/** A soft round patch of sand (a radial gradient) for the seabed around the anchor. */
function sandTexture(light: boolean): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    const sand = light ? '214,196,150' : '120,110,84';
    g.addColorStop(0, `rgba(${sand},0.95)`);
    g.addColorStop(0.6, `rgba(${sand},0.55)`);
    g.addColorStop(1, `rgba(${sand},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
}

/** What decides the look of an anchor: rebuilt when this changes. */
export function anchorKey(a: AnchorState, scene: AnchorScene): string {
    const r = (v: number | null): string => (v === null ? '-' : v.toFixed(2));
    return [
        a.id,
        r(a.x),
        r(a.z),
        a.rotation,
        anchorKind(a.kind),
        r(a.length),
        r(a.rollerY ?? null),
        r(a.chain),
        r(a.depth),
        r(a.distance),
        r(a.radius),
        a.alarm,
        a.label,
        r(scene.deckY),
        r(scene.waterY),
        scene.light,
    ].join(':');
}

/** Builds one anchor with its chain, label, sand and alarm circle, in plan coordinates (the viewer's root). */
export function buildAnchor(a: AnchorState, scene: AnchorScene): Group {
    const g = new Group();
    g.userData.fp3dAnchor = a.id;
    const rad = (a.rotation * Math.PI) / 180;
    // the item's back (local −z) is the bow: there the roller is and the chain leads out
    const dir = new Vector3(Math.sin(rad), 0, -Math.cos(rad));
    const aft = dir.clone().negate();
    const roller = new Vector3(a.x, scene.deckY + (a.rollerY ?? ROLLER_Y), a.z).addScaledVector(dir, a.length / 2);
    // galvanized steel
    const steel = new Color(a.alarm ? 0xd84a3a : scene.light ? 0xaeb6bd : 0x9fb3c8);
    const chainColor = new Color(scene.light ? 0x5d6670 : 0x7f93a8);
    const kind = KINDS[anchorKind(a.kind)];
    const chain = a.chain ?? 0;
    const stowed = a.chain === null || chain < STOWED_CHAIN;
    const depth = a.depth !== null && a.depth > 0 ? a.depth : DEFAULT_DEPTH;
    const seabed = scene.waterY - depth;
    let anchorAt = roller.clone();
    if (stowed) {
        // in the roller: the shank lies on it with its lower edge, the fluke hangs out over the stem, its tip looks aft
        const shank = aft.clone().multiplyScalar(Math.cos(kind.edge)).addScaledVector(UP, -Math.sin(kind.edge));
        const model = anchorModel(kind, steel, roller, shank, UP);
        model.position.sub(kind.onRoller.clone().applyQuaternion(model.quaternion));
        g.add(model);
    } else {
        const drop = Math.max(0, roller.y - seabed);
        const shape = chainShape(chain, drop, a.distance);
        const pts = chainPoints(shape, chain, drop).map(([h, v]) =>
            roller
                .clone()
                .addScaledVector(dir, h)
                .add(new Vector3(0, v + (shape.ground && v <= -drop + 1e-6 ? 0.03 : 0), 0)),
        );
        g.add(chainMesh(pts, chainColor));
        const end = pts[pts.length - 1];
        anchorAt = end;
        if (shape.ground) {
            // set: the shackle on the ground towards the boat, the tip dug in, the heel above the sand
            const shank = aft.clone().multiplyScalar(Math.cos(kind.dugIn)).addScaledVector(UP, -Math.sin(kind.dugIn));
            g.add(anchorModel(kind, steel, end, shank, UP));
            // the sand around it
            const r = Math.max(2.5, Math.min(30, shape.reach * 0.55 + 1.5));
            const sand = new Mesh(
                new CircleGeometry(r, 48).rotateX(-Math.PI / 2),
                new MeshBasicMaterial({ map: sandTexture(scene.light), transparent: true, depthWrite: false }),
            );
            sand.position.set(end.x - (dir.x * shape.reach) / 3, seabed + 0.01, end.z - (dir.z * shape.reach) / 3);
            sand.renderOrder = 2;
            g.add(sand);
        } else {
            // hanging on the shackle: the fluke at the bottom, its weight below the chain
            const shank = UP.clone().multiplyScalar(Math.cos(kind.hang)).addScaledVector(dir, -Math.sin(kind.hang));
            g.add(anchorModel(kind, steel, end, shank, dir));
        }
    }
    if (a.radius !== null && a.radius > 0) {
        // the alarm circle on the water around the anchor
        const r = a.radius;
        const w = Math.max(0.12, r * 0.012);
        const ring = new Mesh(
            new RingGeometry(r - w, r, 160).rotateX(-Math.PI / 2),
            new MeshBasicMaterial({
                color: a.alarm ? 0xff3b30 : 0xffb300,
                transparent: true,
                opacity: 0.85,
                depthWrite: false,
            }),
        );
        ring.position.set(anchorAt.x, scene.waterY + 0.04, anchorAt.z);
        ring.renderOrder = 5;
        g.add(ring);
    }
    if (a.label) {
        const label = labelSprite(a.label, scene.light, a.alarm ? 'alarm' : null);
        label.position.copy(roller).add(new Vector3(0, 1.3, 0));
        g.add(label);
    }
    return g;
}

/** Frees the geometries, materials and textures of an anchor group (not the geometry all sprites share). */
export function disposeAnchor(g: Group): void {
    g.traverse(o => {
        const m = o as Partial<Mesh> & { isSprite?: boolean };
        if (!m.isSprite) {
            m.geometry?.dispose();
        }
        for (const mat of m.material ? ([] as Material[]).concat(m.material) : []) {
            (mat as MeshBasicMaterial).map?.dispose();
            mat.dispose();
        }
    });
}
