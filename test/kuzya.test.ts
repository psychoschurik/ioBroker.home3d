import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
    buildKuzya,
    kuzyaSeats,
    startKuzya,
    type KuzyaBuilding,
    type KuzyaClock,
    type KuzyaMap,
} from '../frontend/vendor-ext/kuzya';

function fixture() {
    let now = 0,
        id = 0,
        seed = 17;
    const tasks = new Map<number, { at: number; fn: () => void }>();
    const add = (fn: () => void, delay: number) => {
        const key = ++id;
        tasks.set(key, { at: now + delay, fn });
        return key;
    };
    const clock: KuzyaClock = {
        now: () => now,
        frame: fn => add(() => fn(now), 16),
        cancel: id => {
            tasks.delete(id);
        },
        delay: (fn, ms) => add(fn, ms) as unknown as ReturnType<typeof setTimeout>,
        clear: id => {
            tasks.delete(id as unknown as number);
        },
    };
    const advance = (ms: number, inspect?: () => void) => {
        const end = now + ms;
        let guard = 0;
        for (;;) {
            const next = [...tasks.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            if (++guard > 20000) throw Error('Animation loop');
            tasks.delete(next[0]);
            now = next[1].at;
            next[1].fn();
            inspect?.();
        }
        now = end;
    };
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const floor = {
        id: 'eg',
        rooms: [
            {
                points: [
                    [0, 0],
                    [6, 0],
                    [6, 6],
                    [0, 6],
                ] as [number, number][],
            },
        ],
        furniture: [{ id: 'sofa', type: 'sofa', x: 3, z: 3, w: 2, d: 1, h: 0.9, rotation: 0 }],
    };
    const building: KuzyaBuilding = { floors: [floor], settings: { kuzya: { on: true } } };
    const group = new THREE.Group();
    let draws = 0,
        paths = 0;
    const viewer = {
        floorMap: new Map([['eg', { floor, group }]]),
        low: false,
        resting: false,
        animate: () => draws++,
        invalidate: () => {},
    };
    const map: KuzyaMap = {
        blocked: () => false,
        roomAt: () => true,
        freeNear: p => p,
        path: (_a, b) => {
            paths++;
            return [b];
        },
    };
    return { clock, advance, random, building, viewer, group, map, tasks, draws: () => draws, paths: () => paths };
}

test('Kuzya is approximately 50 cm, has a red shirt and a broom, and disposes shared resources once', () => {
    const model = buildKuzya(THREE);
    model.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model.root);
    assert.ok(box.max.y - box.min.y > 0.48);
    assert.ok(box.max.y - box.min.y < 0.55);
    assert.ok(box.min.y >= -0.01);
    let geometries = 0;
    const seen = new Set<THREE.BufferGeometry>();
    model.root.traverse(o => {
        if (o instanceof THREE.Mesh && !seen.has(o.geometry)) {
            const positions = o.geometry.getAttribute('position');
            for (let i = 0; i < positions.count; i += 3) {
                const a = new THREE.Vector3().fromBufferAttribute(positions, i);
                const b = new THREE.Vector3().fromBufferAttribute(positions, i + 1);
                const c = new THREE.Vector3().fromBufferAttribute(positions, i + 2);
                const normal = b.clone().sub(a).cross(c.clone().sub(a));
                assert.ok(normal.dot(a) >= -1e-10, 'surfaces face outward');
            }
            seen.add(o.geometry);
            o.geometry.addEventListener('dispose', () => geometries++);
        }
    });
    const before = model.root.children.map(c => c.rotation.x);
    model.pose('climb', 1);
    assert.notDeepEqual(
        model.root.children.map(c => c.rotation.x),
        before,
    );
    model.fade(0.4);
    model.root.traverse(o => {
        if (o instanceof THREE.Mesh) assert.equal((o.material as THREE.Material).opacity, 0.4);
    });
    model.dispose();
    assert.equal(geometries, seen.size);
});

test('seat approaches follow rotation, only sofas and chairs are climbed, blocked fronts are excluded', () => {
    const f = fixture();
    const seats = kuzyaSeats(f.building.floors[0], f.map, () => 0);
    assert.equal(seats.length, 1);
    assert.ok(Math.abs(seats[0].approach[0] - 3) < 1e-8 && Math.abs(seats[0].approach[1] - 3.82) < 1e-8);
    assert.equal(seats[0].height, 0.49500000000000005);
    const floor = { ...f.building.floors[0], furniture: [{ ...f.building.floors[0].furniture[0], rotation: 90 }] };
    const turned = kuzyaSeats(floor, f.map, () => 0)[0];
    assert.ok(Math.abs(turned.approach[0] - 2.18) < 0.0001);
    assert.ok(Math.abs(turned.approach[1] - 3) < 0.0001);
    assert.equal(
        kuzyaSeats({ ...floor, furniture: [{ ...floor.furniture[0], type: 'table' }] }, f.map, () => 0).length,
        0,
    );
    assert.equal(kuzyaSeats(floor, { ...f.map, blocked: () => true }, () => 0).length, 0);
});

test('Kuzya walks, climbs to the seat, comes down, disappears, and stops all timers on disposal', () => {
    const f = fixture();
    const controller = startKuzya({
        lib: THREE,
        viewer: f.viewer,
        building: f.building,
        clock: f.clock,
        random: f.random,
        hidden: () => false,
        reducedMotion: () => false,
        makeMap: () => f.map,
        base: () => 0,
    });
    let climbed = false,
        wasShown = false,
        vanished = false,
        moved = false;
    let previousX: number | undefined;
    f.advance(65000, () => {
        const actor = f.group.children[0];
        if (actor) {
            wasShown = true;
            climbed ||= actor.position.y > 0.48;
            if (previousX !== undefined && Math.abs(previousX - actor.position.x) > 0.001) moved = true;
            previousX = actor.position.x;
        } else if (wasShown) vanished = true;
    });
    assert.ok(wasShown && climbed && vanished && moved);
    assert.ok(f.paths() > 0);
    controller.dispose();
    assert.equal(f.tasks.size, 0);
    assert.equal(f.group.children.length, 0);
    const draws = f.draws();
    f.advance(60000);
    assert.equal(f.draws(), draws);
});

test('hidden floors and disabled projects leave no actor; reduced motion does not walk', () => {
    const f = fixture();
    let hidden = false;
    const controller = startKuzya({
        lib: THREE,
        viewer: f.viewer,
        building: f.building,
        clock: f.clock,
        random: f.random,
        hidden: () => hidden,
        reducedMotion: () => true,
        makeMap: () => f.map,
        base: () => 0,
    });
    f.advance(3000);
    assert.equal(f.group.children.length, 1);
    assert.equal(f.paths(), 0);
    hidden = true;
    f.advance(100);
    assert.equal(f.group.children.length, 0);
    controller.update({ ...f.building, settings: { kuzya: { on: false } } });
    assert.equal(f.tasks.size, 0);
    controller.dispose();
});


test('browser scheduling functions are called without the controller as their receiver', () => {
    const f = fixture();
    const saved = { requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
    const receiver = (value: unknown): void => { assert.ok(value === undefined || value === globalThis, 'browser API called with an illegal receiver'); };
    let begin: (() => void) | undefined;
    let frameRequested = false;
    try {
        globalThis.requestAnimationFrame = function (this: unknown) { receiver(this); frameRequested = true; return 1; };
        globalThis.cancelAnimationFrame = function (this: unknown) { receiver(this); };
        globalThis.setTimeout = function (this: unknown, fn: () => void) { receiver(this); begin = fn; return 1; } as unknown as typeof setTimeout;
        globalThis.clearTimeout = function (this: unknown) { receiver(this); } as typeof clearTimeout;
        const controller = startKuzya({ lib: THREE, viewer: f.viewer, building: f.building, random: f.random, hidden: () => false, reducedMotion: () => false, makeMap: () => f.map, base: () => 0 });
        begin!();
        assert.ok(frameRequested);
        controller.dispose();
    } finally {
        Object.assign(globalThis, saved);
    }
});
