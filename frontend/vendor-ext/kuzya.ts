/** Домовёнок Кузя: a half-metre house spirit. All animation is decorative; no device services are called. */
import type * as THREE from 'three';

export type Point = [number, number];
export interface KuzyaFurniture {
    id: string;
    type: string;
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotation: number;
}
export interface KuzyaFloor {
    id: string;
    rooms: { points: Point[] }[];
    furniture: KuzyaFurniture[];
}
export interface KuzyaBuilding {
    floors: KuzyaFloor[];
    settings: { kuzya?: { on?: boolean } | null };
}
export interface KuzyaMap {
    blocked(p: Point, radius?: number): boolean;
    wallAt?(p: Point): boolean;
    roomAt(p: Point): unknown;
    freeNear(p: Point): Point;
    path(a: Point, b: Point): Point[] | null;
}
export type KuzyaLib = Pick<
    typeof THREE,
    'Group' | 'Mesh' | 'MeshBasicMaterial' | 'Color' | 'BufferGeometry' | 'Float32BufferAttribute'
>;
export interface KuzyaViewer {
    floorMap: Map<string, { group: THREE.Group; floor: { id: string } }>;
    low: boolean;
    resting: boolean;
    animate(): void;
    invalidate(): void;
}
export interface KuzyaClock {
    now(): number;
    frame(fn: (now: number) => void): number;
    cancel(id: number): void;
    delay(fn: () => void, ms: number): ReturnType<typeof setTimeout>;
    clear(id: ReturnType<typeof setTimeout>): void;
}
export interface KuzyaContext {
    lib: KuzyaLib;
    viewer: KuzyaViewer;
    building: KuzyaBuilding;
    makeMap(floorId: string): KuzyaMap;
    base(floorId: string, itemId: string): number;
    random?: () => number;
    clock?: KuzyaClock;
    hidden?: () => boolean;
    reducedMotion?: () => boolean;
}
export type KuzyaPose = 'idle' | 'walk' | 'climb' | 'sweep';
export const KUZYA_HEIGHT = 0.5;

/** Low-poly ellipsoids with baked shading: the warm puppet colours remain visible in every house look. */
export function buildKuzya(lib: KuzyaLib): {
    root: THREE.Group;
    pose(kind: KuzyaPose, t: number): void;
    fade(value: number): void;
    dispose(): void;
} {
    const root = new lib.Group();
    root.name = 'Домовёнок Кузя';
    const materials: THREE.MeshBasicMaterial[] = [];
    const material = (color: string): THREE.MeshBasicMaterial => {
        const m = new lib.MeshBasicMaterial({ color, vertexColors: true, transparent: true });
        materials.push(m);
        return m;
    };
    const skin = material('#dba979'),
        red = material('#b54c40'),
        cream = material('#ead6af'),
        brown = material('#615042');
    const hair = [material('#78654e'), material('#a58c6c'), material('#c0a584'), material('#8c775d')];
    const white = material('#fff3d5'),
        green = material('#719b80'),
        black = material('#252623'),
        wood = material('#835d35'),
        straw = material('#c7a359');
    const positions: number[] = [],
        colors: number[] = [];
    const point = (u: number, v: number): number[] => [
        Math.sin(v) * Math.cos(u) * 0.5,
        Math.cos(v) * 0.5,
        Math.sin(v) * Math.sin(u) * 0.5,
    ];
    for (let j = 0; j < 8; j++) {
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6,
                b = ((i + 1) * Math.PI) / 6,
                c = (j * Math.PI) / 8,
                d = ((j + 1) * Math.PI) / 8;
            for (const p of [...[point(a, c), point(b, d), point(a, d)], ...[point(a, c), point(b, c), point(b, d)]]) {
                positions.push(...p);
                const shade = 0.72 + 0.28 * (p[1] + 0.5);
                colors.push(shade, shade, shade);
            }
        }
    }
    const geometry = new lib.BufferGeometry();
    geometry.setAttribute('position', new lib.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new lib.Float32BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    function ellipsoid(
        parent: THREE.Group,
        mat: THREE.MeshBasicMaterial,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        rz = 0,
    ): THREE.Mesh {
        const mesh = new lib.Mesh(geometry, mat);
        mesh.position.set(x, y, z);
        mesh.scale.set(w, h, d);
        mesh.rotation.z = rz;
        parent.add(mesh);
        return mesh;
    }
    const hips = new lib.Group();
    root.add(hips);
    const legs = [-1, 1].map(side => {
        const g = new lib.Group();
        g.position.set(side * 0.043, 0.12, 0);
        hips.add(g);
        ellipsoid(g, brown, 0, -0.045, 0, 0.057, 0.1, 0.063);
        ellipsoid(g, brown, 0, -0.096, 0.022, 0.073, 0.044, 0.105);
        return g;
    });
    ellipsoid(root, red, 0, 0.222, 0, 0.185, 0.205, 0.13);
    // The reference's dotted red shirt and one big pale button.
    for (let i = 0; i < 24; i++) {
        const x = ((i % 5) - 2) * 0.031,
            y = 0.151 + Math.floor(i / 5) * 0.029;
        const z = 0.066 * Math.sqrt(Math.max(0.12, 1 - (x / 0.095) ** 2));
        ellipsoid(root, cream, x, y, z, 0.007, 0.007, 0.004);
    }
    ellipsoid(root, cream, 0.035, 0.283, 0.065, 0.022, 0.022, 0.008);
    const arms = [-1, 1].map(side => {
        const g = new lib.Group();
        g.position.set(side * 0.09, 0.286, 0);
        root.add(g);
        ellipsoid(g, red, side * 0.008, -0.055, 0, 0.05, 0.13, 0.052, side * 0.1);
        ellipsoid(g, skin, side * 0.015, -0.12, 0.006, 0.043, 0.042, 0.04);
        return g;
    });
    const head = new lib.Group();
    head.position.y = 0.384;
    root.add(head);
    ellipsoid(head, skin, 0, 0, 0, 0.218, 0.193, 0.178);
    // Large eyes, green irises, highlights, a bulbous nose and small smiling mouth.
    for (const side of [-1, 1]) {
        ellipsoid(head, brown, side * 0.043, 0.026, 0.078, 0.061, 0.06, 0.026, side * -0.12);
        ellipsoid(head, white, side * 0.043, 0.022, 0.092, 0.05, 0.05, 0.021);
        ellipsoid(head, green, side * 0.039, 0.021, 0.103, 0.03, 0.036, 0.012);
        ellipsoid(head, black, side * 0.037, 0.021, 0.109, 0.014, 0.024, 0.006);
        ellipsoid(head, white, side * 0.037 - 0.005, 0.03, 0.113, 0.006, 0.008, 0.003);
        ellipsoid(head, skin, side * 0.069, -0.025, 0.065, 0.051, 0.035, 0.035);
    }
    ellipsoid(head, skin, 0, -0.012, 0.101, 0.047, 0.035, 0.04);
    ellipsoid(head, brown, 0, -0.049, 0.082, 0.038, 0.012, 0.008);
    ellipsoid(head, red, 0, -0.054, 0.085, 0.025, 0.008, 0.006);
    // Individual rope-like locks, arranged deterministically; no textures or external model download.
    for (let i = 0; i < 48; i++) {
        const a = i * 2.39996323,
            ring = i % 3,
            px = Math.cos(a) * (0.095 + ring * 0.008),
            pz = Math.sin(a) * (0.073 + ring * 0.007);
        const front = pz > 0.035;
        const y = front ? 0.069 : 0.031;
        const lock = ellipsoid(head, hair[i % 4], px, y, pz, 0.039, front ? 0.08 : 0.151, 0.041, Math.sin(a) * 0.38);
        lock.rotation.x = Math.cos(a) * 0.35;
        ellipsoid(
            head,
            hair[(i + 1) % 4],
            px * 0.93,
            0.088 + (i % 4) * 0.004,
            pz * 0.9,
            0.058,
            0.034,
            0.052,
            Math.sin(a),
        );
    }
    const broom = new lib.Group();
    broom.position.set(0.018, -0.06, 0.055);
    arms[1].add(broom);
    ellipsoid(broom, wood, 0, -0.01, 0, 0.012, 0.3, 0.012, 0.12);
    for (let i = 0; i < 13; i++) {
        const x = (i - 6) * 0.006;
        ellipsoid(broom, straw, x, -0.169, 0.012 + (i % 3) * 0.005, 0.012, 0.105, 0.012, -x * 5);
    }
    ellipsoid(broom, brown, 0, -0.125, 0.013, 0.06, 0.012, 0.035);
    const pose = (kind: KuzyaPose, t: number): void => {
        const stride = Math.sin(t * 10);
        legs[0].rotation.x = kind === 'walk' ? stride * 0.55 : kind === 'climb' ? 0.9 + stride * 0.25 : 0;
        legs[1].rotation.x = kind === 'walk' ? -stride * 0.55 : kind === 'climb' ? 0.9 - stride * 0.25 : 0;
        arms[0].rotation.x = kind === 'walk' ? -stride * 0.45 : kind === 'climb' ? -1.8 : kind === 'sweep' ? -0.35 : 0;
        arms[1].rotation.x = kind === 'climb' ? -1.8 : kind === 'sweep' ? -0.18 : kind === 'walk' ? stride * 0.25 : 0;
        arms[1].rotation.z = kind === 'sweep' ? Math.sin(t * 5) * 0.48 : 0;
        hips.position.y = kind === 'walk' ? Math.abs(stride) * 0.007 : 0;
        head.rotation.y = kind === 'idle' ? Math.sin(t * 1.4) * 0.16 : kind === 'sweep' ? -0.16 : 0;
        broom.visible = kind !== 'climb';
    };
    root.visible = false;
    return {
        root,
        pose,
        fade: (alpha: number) => materials.forEach(m => (m.opacity = alpha)),
        dispose: () => {
            root.removeFromParent();
            geometry.dispose();
            materials.forEach(m => m.dispose());
        },
    };
}

export interface KuzyaSeat {
    approach: Point;
    top: Point;
    height: number;
    itemId: string;
}
/** Only real seats, approached at their front, transformed with the furniture's rotation. */
export function kuzyaSeats(floor: KuzyaFloor, map: KuzyaMap, base: (id: string) => number): KuzyaSeat[] {
    const seats: KuzyaSeat[] = [];
    for (const f of floor.furniture) {
        if (!/^(sofa(?:_[lu])?|armchair|chair|office_chair|stool|bench)$/.test(f.type) || f.w < 0.3 || f.d < 0.3) {
            continue;
        }
        const a = (f.rotation * Math.PI) / 180,
            forward: Point = [-Math.sin(a), Math.cos(a)];
        const approach: Point = [f.x + forward[0] * (f.d / 2 + 0.32), f.z + forward[1] * (f.d / 2 + 0.32)];
        const top: Point = [f.x + forward[0] * f.d * 0.1, f.z + forward[1] * f.d * 0.1];
        const height = base(f.id) + Math.min(0.52, f.h * 0.55);
        if (
            height < 0.2 ||
            height > 0.8 ||
            map.blocked(approach) ||
            !map.roomAt(approach) ||
            !map.roomAt(top) ||
            map.wallAt?.(top)
        ) {
            continue;
        }
        seats.push({ approach, top, height, itemId: f.id });
    }
    return seats;
}

export function startKuzya(ctx: KuzyaContext): { update(b: KuzyaBuilding): void; dispose(): void } {
    const clock = ctx.clock ?? {
        now: () => performance.now(),
        frame: (fn: (now: number) => void) => requestAnimationFrame(fn),
        cancel: (id: number) => cancelAnimationFrame(id),
        delay: (fn: () => void, ms: number) => setTimeout(fn, ms),
        clear: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    };
    const random = ctx.random ?? Math.random,
        hidden = ctx.hidden ?? (() => document.hidden),
        reduced = ctx.reducedMotion ?? (() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    const model = buildKuzya(ctx.lib),
        viewer = ctx.viewer;
    let plan = ctx.building,
        dead = false,
        raf = 0,
        timer: ReturnType<typeof setTimeout> | undefined,
        lastFloor = '',
        host: THREE.Group | null = null;
    type Step = {
        from: Point;
        to: Point;
        y0: number;
        y1: number;
        seconds: number;
        pose: KuzyaPose;
        fade?: 'in' | 'out';
        hop?: boolean;
    };
    let motionLess = false;
    let steps: Step[] = [],
        index = 0,
        elapsed = 0,
        last = 0,
        activeFloor = '';
    const clear = (): void => {
        clock.cancel(raf);
        if (timer !== undefined) {
            clock.clear(timer);
        }
        timer = undefined;
    };
    const hide = (): void => {
        model.root.visible = false;
        model.root.removeFromParent();
        host = null;
        viewer.invalidate();
    };
    const wait = (first = false): void => {
        clear();
        if (!dead) {
            timer = clock.delay(begin, first ? 1800 : 8000 + random() * 17000);
        }
    };
    function begin(): void {
        if (dead) {
            return;
        }
        if (hidden() || viewer.resting) {
            return wait(true);
        }
        let floors = [...viewer.floorMap.values()].filter(
            v => v.group.visible && plan.floors.some(f => f.id === v.floor.id && f.rooms.length),
        );
        if (floors.length > 1) {
            floors = floors.filter(v => v.floor.id !== lastFloor);
        }
        if (!floors.length) {
            return wait(true);
        }
        const pick = floors[Math.floor(random() * floors.length)],
            floor = plan.floors.find(f => f.id === pick.floor.id)!;
        activeFloor = floor.id;
        const map = ctx.makeMap(floor.id);
        const candidates: Point[] = [];
        for (const room of floor.rooms) {
            if (room.points.length < 3) {
                continue;
            }
            const xs = room.points.map(p => p[0]),
                zs = room.points.map(p => p[1]);
            for (let i = 0; i < 18; i++) {
                const point: Point = [
                    Math.min(...xs) + random() * (Math.max(...xs) - Math.min(...xs)),
                    Math.min(...zs) + random() * (Math.max(...zs) - Math.min(...zs)),
                ];
                if (map.roomAt(point) && !map.blocked(point)) {
                    candidates.push(point);
                }
            }
        }
        if (!candidates.length) {
            return wait();
        }
        const start = candidates[Math.floor(random() * candidates.length)];
        let current = start;
        steps = [{ from: start, to: start, y0: 0, y1: 0, seconds: 1, pose: 'idle', fade: 'in' }];
        const push = (to: Point, y0: number, y1: number, seconds: number, pose: KuzyaPose, hop = false): void => {
            steps.push({ from: current, to, y0, y1, seconds, pose, hop });
            current = to;
        };
        const walk = (goal: Point): boolean => {
            const path = map.path(current, goal);
            if (!path) {
                return false;
            }
            // A cameo should not spend minutes walking a sprawling plan.
            let from = current;
            const length = path.reduce((n, to) => {
                const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
                from = to;
                return n + d;
            }, 0);
            if (length > 10) {
                return false;
            }
            for (const to of path) {
                const length = Math.hypot(to[0] - current[0], to[1] - current[1]);
                if (length > 0.01) {
                    push(to, 0, 0, length / 0.28, 'walk');
                }
            }
            return true;
        };
        motionLess = reduced();
        if (!motionLess) {
            const seats = kuzyaSeats(floor, map, id => ctx.base(floor.id, id));
            const offset = Math.floor(random() * Math.max(1, seats.length));
            for (let i = 0; i < seats.length; i++) {
                const seat = seats[(i + offset) % seats.length];
                if (!walk(seat.approach)) {
                    continue;
                }
                push(seat.top, 0, seat.height, 2.4, 'climb', true);
                push(seat.top, seat.height, seat.height, 3, 'idle');
                push(seat.approach, seat.height, 0, 2.1, 'climb', true);
                break;
            }
            for (let i = 0; i < 8; i++) {
                if (walk(candidates[Math.floor(random() * candidates.length)])) {
                    break;
                }
            }
            push(current, 0, 0, 7, 'sweep');
        } else {
            push(current, 0, 0, 9, 'idle');
        }
        steps.push({ from: current, to: current, y0: 0, y1: 0, seconds: 1, pose: 'idle', fade: 'out' });
        host = pick.group;
        host.add(model.root);
        lastFloor = floor.id;
        model.root.position.set(start[0], 0, start[1]);
        model.root.visible = true;
        model.fade(0);
        elapsed = 0;
        index = 0;
        last = clock.now();
        raf = clock.frame(tick);
    }
    function tick(now: number): void {
        if (dead) {
            return;
        }
        if (hidden() || !host?.visible || viewer.floorMap.get(activeFloor)?.group !== host) {
            hide();
            return wait(true);
        }
        if (viewer.resting) {
            last = now;
            timer = clock.delay(() => {
                last = clock.now();
                raf = clock.frame(tick);
            }, 1000);
            return;
        }
        elapsed += Math.min(0.25, Math.max(0, (now - last) / 1000));
        last = now;
        while (index < steps.length && elapsed >= steps[index].seconds) {
            elapsed -= steps[index].seconds;
            index++;
        }
        if (index >= steps.length) {
            hide();
            return wait();
        }
        const s = steps[index],
            t = Math.min(1, elapsed / s.seconds),
            k = s.hop ? t * t * (3 - 2 * t) : t;
        model.root.position.set(
            s.from[0] + (s.to[0] - s.from[0]) * k,
            s.y0 + (s.y1 - s.y0) * k + (s.hop ? Math.sin(t * Math.PI) * 0.055 : 0),
            s.from[1] + (s.to[1] - s.from[1]) * k,
        );
        if (s.from[0] !== s.to[0] || s.from[1] !== s.to[1]) {
            model.root.rotation.y = Math.atan2(s.to[0] - s.from[0], s.to[1] - s.from[1]);
        }
        model.pose(s.pose, motionLess ? 0 : now / 1000);
        model.fade(s.fade === 'in' ? t : s.fade === 'out' ? 1 - t : 1);
        viewer.animate();
        if (viewer.low) {
            timer = clock.delay(() => {
                raf = clock.frame(tick);
            }, 120);
        } else {
            raf = clock.frame(tick);
        }
    }
    wait(true);
    return {
        update(next) {
            if (next === plan) {
                return;
            }
            plan = next;
            clear();
            hide();
            if (next.settings.kuzya?.on) {
                wait(true);
            }
        },
        dispose() {
            dead = true;
            clear();
            hide();
            model.dispose();
        },
    };
}
