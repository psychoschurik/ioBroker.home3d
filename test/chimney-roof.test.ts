import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import {
    chimneyCut,
    chimneyStacks,
    roofTop,
    sectionPiece,
    type RoofPiece,
    type SectionShape,
} from '../frontend/vendor-ext/chimney-roof';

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
    assert.equal(chimneyCut(C, 0, [slope(() => null)]), null);
    assert.equal(chimneyCut(C, 0, []), null);
    assert.equal(chimneyCut({ ...C, h: 4 }, 0, [slope(() => 4.5)]), null);
});

test('where roofs overlap the highest one takes the chimney', () => {
    const cut = chimneyCut(C, 0, [slope(() => 3, 'garage'), slope(() => 6, 'house')]);
    assert.deepEqual(cut, { y: 6, section: 'house' });
});

test('the eaves of a higher roof it does not reach leave it to the lower one', () => {
    const cut = chimneyCut({ ...C, h: 4.8 }, 0, [slope(() => 5.6, 'house'), slope(() => 2.6, 'annexe')]);
    assert.deepEqual(cut, { y: 2.6, section: 'annexe' });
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

test('at the edge between a high and a low roof only the one over its middle cuts it', () => {
    const roof = [slope(x => (x <= 2.1 ? 6 : null), 'high'), slope(x => (x > 2.1 ? 3 : null), 'low')];
    assert.deepEqual(chimneyCut(C, 0, roof), { y: 6, section: 'high' });
});

// the heights of the real sections, not made-up ones
const sections = createRequire(__filename)('../src-www/src/roof-sections') as {
    roofUnderAt(b: unknown, x: number, z: number, level?: number): number | null;
    sectionPolygon(s: SectionShape, by: number): [number, number][];
    polygonBox(points: [number, number][]): object;
    ROOF_THICK: number;
};
const piece = (over: object): RoofPiece =>
    sectionPiece(
        {
            ...{ id: 's', x0: 0, z0: 0, x1: 8, z1: 6, shape: 'gable', axis: 'x', flip: false },
            ...{ eave_a: 5, eave_b: 5, pitch_a: 45, pitch_b: 45, base: 5 },
            ...over,
        },
        { a: 0.5, b: 0.5, u0: 0.5, u1: 0.5 },
        {
            thick: sections.ROOF_THICK,
            under: (s, x, z) => sections.roofUnderAt({ settings: { roof: { type: 'custom', sections: [s] } } }, x, z),
            grow: sections.sectionPolygon,
            box: sections.polygonBox,
        },
    );

test('a sloping section reaches out to its eaves', () => {
    const { under } = piece({});
    near(under(4, 1) ?? undefined, 6 - sections.ROOF_THICK);
    near(under(4, -0.4) ?? undefined, 4.6 - sections.ROOF_THICK);
    assert.equal(under(4, -0.6), null);
});

test('a flat section is a slab on its height; a parapet has no overhang', () => {
    const flat = piece({ shape: 'flat' });
    near(flat.under(4, 3) ?? undefined, 5);
    near(flat.under(-0.4, 3) ?? undefined, 5);
    const parapet = piece({ shape: 'parapet' });
    near(parapet.under(4, 3) ?? undefined, 5);
    assert.equal(parapet.under(-0.4, 3), null);
});

test('a flat roof of a free shape grows by its overhang', () => {
    const points = [
        [0, 0],
        [8, 0],
        [8, 3],
        [4, 3],
        [4, 6],
        [0, 6],
    ];
    const { under } = piece({ shape: 'flat', points });
    near(under(-0.4, 3) ?? undefined, 5);
    near(under(4.4, 5) ?? undefined, 5);
    assert.equal(under(6, 5), null);
});
