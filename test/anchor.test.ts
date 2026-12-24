import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, type Mesh, type Object3D, Vector3 } from 'three';
import { ANCHOR_KINDS, anchorKey, anchorKind, buildAnchor, chainPoints, chainShape, type AnchorState } from '../frontend/vendor-ext/anchor';

const SCENE = { deckY: 0, waterY: -1.45, light: true };
const state = (o: Partial<AnchorState>): AnchorState => ({
    id: 'a',
    floor: 'dk',
    x: 0,
    z: 0,
    rotation: 0,
    length: 0.8,
    chain: null,
    depth: 6,
    distance: null,
    radius: null,
    alarm: false,
    label: '',
    ...o,
});
/** The anchor itself (without its chain): the group of plates and tubes. */
function body(a: AnchorState): Object3D {
    const g = buildAnchor(a, SCENE);
    g.updateMatrixWorld(true);
    return g.children.find(c => !(c as Partial<Mesh>).isMesh)!;
}

test('the chain hangs straight down while it is shorter than the drop to the seabed', () => {
    const s = chainShape(3, 5, null);
    assert.equal(s.ground, false);
    assert.equal(s.reach, 0);
    assert.deepEqual(chainPoints(s, 3, 5).at(-1), [0, -3]);
});

test('on the ground the chain is a catenary down to the touchdown and lies on the seabed up to the anchor', () => {
    const length = 30;
    const drop = 6;
    const s = chainShape(length, drop, null);
    assert.equal(s.ground, true);
    // between straight down and just lifting off
    assert.ok(s.reach > length - drop && s.reach < Math.sqrt(length * length - drop * drop));
    // the hanging part ends on the seabed, and its length plus the lying part is the whole chain
    assert.ok(Math.abs(s.a * (Math.cosh(s.xs / s.a) - 1) - drop) < 1e-6);
    assert.ok(Math.abs(s.s + (s.reach - s.xs) - length) < 1e-6);
    const pts = chainPoints(s, length, drop);
    assert.deepEqual(pts[0].map(v => Math.round(v * 1e6) / 1e6), [0, 0]);
    const [h, v] = pts.at(-1)!;
    assert.ok(Math.abs(h - s.reach) < 1e-9 && v === -drop);
    // it only goes down and forward
    for (let i = 1; i < pts.length; i++) {
        assert.ok(pts[i][0] >= pts[i - 1][0] - 1e-9 && pts[i][1] <= pts[i - 1][1] + 1e-9);
    }
});

test('a measured distance to the anchor tightens the chain, within what the chain can reach', () => {
    const slack = chainShape(30, 6, 24.5);
    assert.ok(Math.abs(slack.reach - 24.5) < 1e-6);
    const taut = chainShape(30, 6, 100);
    assert.ok(taut.reach < Math.sqrt(30 * 30 - 36) && taut.reach > 27);
    assert.ok(Math.abs(chainShape(30, 6, 1).reach - 24) < 1e-3);
});

test('stowed, the anchor lies with its shank on the roller and hangs out over the bow', () => {
    // the bow looks to -z, the roller is at the back end of the item
    const box = new Box3().setFromObject(body(state({ rollerY: 0.3 })), true);
    const size = box.getSize(new Vector3());
    assert.ok(size.x > 0.46 && size.x < 0.5, `width ${size.x}`);
    assert.ok(size.z > 0.95 && size.z < 1.02, `length ${size.z}`);
    // most of it ahead of the roller, the shackle aft of it
    assert.ok(box.min.z < -0.9 && box.max.z > -0.05 && box.max.z < 0.1);
    // the fluke below the roller, the roll-bar above it
    assert.ok(box.min.y < 0.05 && box.max.y > 0.4);
});

test('the height of the roller lifts the stowed anchor and rebuilds it', () => {
    const low = new Box3().setFromObject(body(state({})), true);
    const high = new Box3().setFromObject(body(state({ rollerY: 0.42 })), true);
    assert.ok(Math.abs(high.min.y - low.min.y - 0.3) < 1e-6);
    assert.notEqual(anchorKey(state({}), SCENE), anchorKey(state({ rollerY: 0.42 }), SCENE));
});

test('hanging, the anchor is below the end of its chain with its weight under the shackle', () => {
    const box = new Box3().setFromObject(body(state({ chain: 2, rollerY: 0.3 })), true);
    // the chain ends 2 m below the roller; the shackle's bow reaches into it
    assert.ok(box.max.y > -1.7 && box.max.y < -1.64, `top ${box.max.y}`);
    assert.ok(box.min.y < -2.5);
    assert.ok(box.min.z < -0.4 && box.max.z > -0.4);
});

/** The set anchor needs the sand's canvas: a stand-in without drawing. */
function withCanvas<T>(f: () => T): T {
    const g = globalThis as { document?: unknown };
    const before = g.document;
    g.document = {
        createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }),
    };
    try {
        return f();
    } finally {
        g.document = before;
    }
}

test('an unknown or missing kind is a Rocna; each kind is drawn anew when it changes', () => {
    assert.equal(anchorKind(null), 'rocna');
    assert.equal(anchorKind('kedge'), 'rocna');
    assert.equal(anchorKind('delta'), 'delta');
    assert.deepEqual([...ANCHOR_KINDS], ['rocna', 'delta', 'stock']);
    const keys = new Set(ANCHOR_KINDS.map(kind => anchorKey(state({ kind }), SCENE)));
    assert.equal(keys.size, 3);
    assert.equal(anchorKey(state({}), SCENE), anchorKey(state({ kind: 'rocna' }), SCENE));
});

test('the plough lies on the roller like the Rocna, a little narrower and without the roll-bar above its shank', () => {
    const rocna = new Box3().setFromObject(body(state({ rollerY: 0.3 })), true);
    const delta = new Box3().setFromObject(body(state({ kind: 'delta', rollerY: 0.3 })), true);
    const size = delta.getSize(new Vector3());
    assert.ok(size.x > 0.42 && size.x < 0.46, `width ${size.x}`);
    assert.ok(size.z > 0.95 && size.z < 1.05, `length ${size.z}`);
    // the shackle just aft of the item, the share out over the bow, hanging below the roller
    assert.ok(delta.max.z > -0.05 && delta.max.z < 0.1 && delta.min.z < -0.95);
    assert.ok(delta.min.y < 0.05 && delta.max.y < rocna.max.y);
});

test('the stock anchor stands in the roller with its arms upright, the stock across', () => {
    const box = new Box3().setFromObject(body(state({ kind: 'stock', rollerY: 0.12 })), true);
    const size = box.getSize(new Vector3());
    // the stock across the boat, the arms up and down from the crown over the stem
    assert.ok(Math.abs(size.x - 0.59) < 0.02, `stock ${size.x}`);
    assert.ok(size.y > 0.7, `arms ${size.y}`);
    assert.ok(box.min.z < -0.6 && box.max.z > 0.3);
});

test('every kind hangs below the end of its chain and digs its tip into the seabed with its heel above it', () => {
    for (const kind of ANCHOR_KINDS) {
        const hanging = new Box3().setFromObject(body(state({ kind, chain: 2, rollerY: 0.3 })), true);
        assert.ok(hanging.max.y > -1.71 && hanging.max.y < -1.64, `${kind}: top ${hanging.max.y}`);
        assert.ok(hanging.min.y < -2.5, `${kind}: bottom ${hanging.min.y}`);
        const seabed = SCENE.waterY - 6;
        const set = withCanvas(() => new Box3().setFromObject(body(state({ kind, chain: 30, rollerY: 0.3 })), true));
        assert.ok(set.min.y < seabed - 0.1, `${kind}: dug in to ${set.min.y}`);
        assert.ok(set.max.y > seabed + 0.25, `${kind}: up to ${set.max.y}`);
    }
});
