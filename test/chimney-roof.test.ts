import assert from 'node:assert/strict';
import test from 'node:test';
import { chimneyCut, chimneyStacks, roofTop, type RoofPiece } from '../frontend/vendor-ext/chimney-roof';

const C = { type: 'chimney', x: 2, z: 1, w: 0.4, d: 0.6, h: 9, rotation: 0 };
const near = (a: number | undefined, b: number): void =>
    assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `${a} ${b}`);
const slope = (under: RoofPiece['under'], section: string | null = null): RoofPiece => ({ section, under });

test('a chimney is cut at its lowest corner under the roof', () => {
    const roof = [slope(x => 3 + x)];
    near(chimneyCut(C, 0, roof)?.y, 4.8);
    // turned by 90°: its depth lies along the slope
    near(chimneyCut({ ...C, rotation: 90 }, 0, roof)?.y, 4.7);
    // a corner beside the roof does not count
    near(chimneyCut(C, 0, [slope(x => (x < 1.9 ? null : 3 + x))])?.y, 5);
    // on the ridge both sides are lower than its middle
    near(chimneyCut(C, 0, [slope(x => 5 - Math.abs(x - 2))])?.y, 4.8);
});

test('a chimney beside the roof or ending below it stays in one piece', () => {
    assert.equal(
        chimneyCut(
            C,
            0,
            [slope(() => null)],
        ),
        null,
    );
    assert.equal(chimneyCut(C, 0, []), null);
    assert.equal(chimneyCut({ ...C, h: 4 }, 0, [slope(() => 4.5)]), null);
});

test('where roofs overlap the highest one takes the chimney', () => {
    const cut = chimneyCut(C, 0, [slope(() => 3, 'garage'), slope(() => 6, 'house')]);
    assert.deepEqual(cut, { y: 6, section: 'house' });
});

test('a chimney standing on the roof belongs to it as a whole', () => {
    const cut = chimneyCut({ ...C, h: 1 }, 7, [slope(() => 6)]);
    assert.deepEqual(cut, { y: 7, section: null });
    assert.deepEqual(
        chimneyStacks(
            [C],
            () => 7,
            () => cut,
        ),
        [],
    );
});

test('the floor keeps the stack, everything else stays as it is', () => {
    const sofa = { ...C, type: 'sofa' };
    assert.deepEqual(
        chimneyStacks(
            [sofa, C],
            () => 3,
            () => ({ y: 5, section: null }),
        ),
        [sofa, { ...C, h: 2, variant: 'stack' }],
    );
    assert.deepEqual(
        chimneyStacks(
            [C],
            () => 3,
            () => null,
        ),
        [C],
    );
});

test('the single roof: the ridge belongs to it, beside the eaves there is none', () => {
    const at = (y: number, s: number, u = 1): { y: number; s: number; u: number; lu: number } => ({ y, s, u, lu: 8 });
    // one side of the gable, and the ridge itself, a hair beyond both faces
    assert.equal(roofTop([at(4, 2), at(6, 8)]), 4);
    assert.equal(roofTop([at(5, 5.0000001), at(5, 5.0000001)]), 5);
    assert.equal(roofTop([at(2, -0.1), at(8, 11)]), null);
    assert.equal(roofTop([at(4, 2, 8.5), at(6, 8, 8.5)]), null);
    assert.equal(roofTop([null]), null);
    assert.equal(roofTop([]), null);
});
