// A round air purifier standing on the floor (furniture type "air_purifier_round", home-view.ts, home-fx.ts), as a
// Levoit Core: a white cylinder, its intake slots all around below, the dark outlet grille on top with a ring in the
// lid. The ring is dark while it is off and shows the air quality (PM2.5) while it runs, as the device does; clean
// air rises from the top, faster and higher with its fan's stage.
import type { Object3D } from 'three';
import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import { shade } from './anchor';
import { ventRate } from './air-vent';

/** Width, depth, height (m): a Levoit Core 300S, Ø 22 × 36 cm. */
export const PURIFIER_SIZE: [number, number, number] = [0.22, 0.22, 0.36];

/** The ring while the purifier is off. */
export const RING_OFF = 0x15171a;

/** The ring while it runs without a known air quality. */
export const RING_ON = 0x2f8cff;

/** The air quality by PM2.5 (µg/m³), in the steps of the US AQI (12 / 35.4 / 55.4): its ring's colour. */
const QUALITY: [number, number][] = [
    [12, 0x2f8cff],
    [35.4, 0x2fc65a],
    [55.4, 0xff9a1f],
    [Infinity, 0xf0392b],
];

interface StateLike {
    state: string;
    attributes: Record<string, unknown>;
}

const DEAD = /^(unavailable|unknown|)$/i;

/** The PM2.5 of a sensor (µg/m³), null: none or not a number. */
export function pm25(st: StateLike | null | undefined): number | null {
    if (!st) {
        return null;
    }
    const raw = String(st.state ?? '').trim();
    if (DEAD.test(raw)) {
        return null;
    }
    const n = Number(raw.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
}

/** The colour of the ring: dark while off, else by the air quality, blue without one. */
export function ringColor(running: boolean, pm: number | null): number {
    if (!running) {
        return RING_OFF;
    }
    return pm === null ? RING_ON : QUALITY.find(([max]) => pm <= max)![1];
}

/** How hard the fan runs, 0 (off) … 1: as a ventilation's fan (on/off, percentage, stage, mode by name, power). */
export function purifierRate(st: StateLike | null | undefined): number {
    return ventRate(st);
}

function part(g: Object3D, geo: CylinderGeometry | TorusGeometry, color: number): Mesh {
    const m = new Mesh(shade(geo, new Color(color)), new MeshBasicMaterial({ vertexColors: true }));
    g.add(m);
    return m;
}

/**
 * A purifier with its bottom at the origin: a white cylinder on a dark foot, grey intake slots all around its lower
 * half, the dark outlet grille on top and the white lid in its middle. The ring in the lid is the mesh in
 * `userData.ring` (its colour set by ringColor, without shading).
 */
export function buildAirPurifier(w: number, d: number, h: number, light = true): Group {
    const g = new Group();
    g.name = 'fp3dAirPurifier';
    const white = light ? 0xf2f3f4 : 0xb4bcc4;
    const slot = light ? 0x80838a : 0x4a4f56;
    const dark = light ? 0x1b1d20 : 0x101215;
    const r = Math.min(w, d) / 2;
    const seg = 40;
    const foot = Math.min(0.012, h * 0.04);
    part(g, new CylinderGeometry(r * 0.94, r * 0.94, foot, seg), dark).position.set(0, foot / 2, 0);
    // the body: plain below and above, the intake slots between
    const a = h * 0.1;
    const b = h * 0.55;
    part(g, new CylinderGeometry(r, r, a - foot, seg), white).position.set(0, (foot + a) / 2, 0);
    const rows = 12;
    const s = (b - a) / rows;
    for (let i = 0; i < rows; i++) {
        part(g, new CylinderGeometry(r * 0.985, r * 0.985, s * 0.45, seg), slot).position.set(
            0,
            a + (i + 0.225) * s,
            0,
        );
        part(g, new CylinderGeometry(r, r, s * 0.55, seg), white).position.set(0, a + (i + 0.725) * s, 0);
    }
    const top = Math.min(0.012, h * 0.04);
    part(g, new CylinderGeometry(r * 0.97, r, h - b - top, seg), white).position.set(0, (b + h - top) / 2, 0);
    // the rim around the grille, the grille, the lid in the middle with the ring
    part(g, new TorusGeometry(r * 0.92, top * 0.6, 8, seg).rotateX(Math.PI / 2), white).position.set(
        0,
        h - top * 0.6,
        0,
    );
    part(g, new CylinderGeometry(r * 0.9, r * 0.9, top, seg), dark).position.set(0, h - top / 2, 0);
    const lid = r * 0.5;
    part(g, new CylinderGeometry(lid, lid, top * 0.9, seg), white).position.set(0, h - top * 0.45 + 0.001, 0);
    const ring = new Mesh(
        new TorusGeometry(lid * 0.72, Math.max(0.003, lid * 0.11), 6, seg).rotateX(Math.PI / 2),
        new MeshBasicMaterial({ color: RING_OFF }),
    );
    ring.position.set(0, h + 0.0015, 0);
    g.add(ring);
    g.userData.ring = ring;
    return g;
}
