import assert from 'node:assert/strict';
import test from 'node:test';
import {
    cleanFinish,
    FINISH_DEFAULTS,
    FINISH_GROUPS,
    FINISH_PRESETS,
    finishColor,
    finishTable,
    groupOf,
    lighten,
    recordGroups,
    withFinish,
} from '../frontend/vendor-ext/finish';

test('the colour roles belong to their groups, the others keep their colour', () => {
    assert.equal(groupOf('fabric'), 'color');
    assert.equal(groupOf('bodyTop'), 'color');
    assert.equal(groupOf('woodTop'), 'wood');
    assert.equal(groupOf('white'), 'light');
    assert.equal(groupOf('metal'), 'metal');
    for (const role of ['dark', 'glass', 'plant', 'pot', 'accent', 'nothing']) {
        assert.equal(groupOf(role), null, role);
    }
});

test('a role takes its group colour, its top a little lighter', () => {
    const f = { wood: '#6e4a32', color: '#2f4466' };
    assert.equal(finishColor(f, 'wood'), 0x6e4a32);
    const top = finishColor(f, 'woodTop')!;
    assert.ok(((top >> 16) & 255) > 0x6e && ((top >> 16) & 255) < 0x90, top.toString(16));
    assert.equal(finishColor(f, 'fabric'), 0x2f4466);
    assert.ok(finishColor(f, 'cushion')! > finishColor(f, 'fabricTop')!);
    assert.equal(finishColor(f, 'white'), null);
    assert.equal(finishColor(f, 'dark'), null);
    assert.equal(finishColor(null, 'wood'), null);
    assert.equal(finishColor({ wood: 'brown' }, 'wood'), null);
});

test('lighten mixes towards white', () => {
    assert.equal(lighten(0x000000, 0.5), 0x808080);
    assert.equal(lighten(0x204060, 0), 0x204060);
    assert.equal(lighten(0x204060, 1), 0xffffff);
});

test('a finish keeps only valid colours, none at all is null', () => {
    assert.deepEqual(cleanFinish({ color: '#AABBCC', wood: null, metal: 'red' }), { color: '#aabbcc' });
    assert.equal(cleanFinish({ wood: null }), null);
    assert.equal(cleanFinish(null), null);
});

test('the table answers with the finish only while its item is drawn in a homely style', () => {
    let natural = true;
    const table = finishTable({ wood: 0x111111, dark: 0x222222 }, () => natural);
    const seen: number[] = [];
    const draw = withFinish((_buf: null, _f: { finish?: { wood?: string } }) => {
        seen.push(table.wood, table.dark);
    }, 1);
    draw(null, { finish: { wood: '#abcdef' } });
    draw(null, {});
    natural = false;
    draw(null, { finish: { wood: '#abcdef' } });
    assert.deepEqual(seen, [0xabcdef, 0x222222, 0x111111, 0x222222, 0x111111, 0x222222]);
    // outside a drawing the table is its own
    natural = true;
    assert.equal(table.wood, 0x111111);
});

test('the finish is reset after a drawing that throws', () => {
    const table = finishTable({ wood: 1 }, () => true);
    const draw = withFinish((_f: { finish?: { wood?: string } }) => {
        throw new Error('boom');
    }, 0);
    assert.throws(() => draw({ finish: { wood: '#000002' } }));
    assert.equal(table.wood, 1);
});

test('the groups of an item are those of the roles it reads', () => {
    const table = finishTable({ wood: 1, woodTop: 2, cushion: 3, dark: 4, metal: 5 }, () => false);
    assert.deepEqual(
        recordGroups(() => {
            void table.cushion;
            void table.woodTop;
            void table.dark;
        }),
        ['color', 'wood'],
    );
    assert.deepEqual(
        recordGroups(() => {
            void table.dark;
        }),
        [],
    );
    // a drawing that fails offers what it read until then
    assert.deepEqual(
        recordGroups(() => {
            void table.metal;
            throw new Error('needs its view');
        }),
        ['metal'],
    );
});

test('every group has a default and materials with valid colours', () => {
    for (const g of FINISH_GROUPS) {
        assert.match(FINISH_DEFAULTS[g], /^#[0-9a-f]{6}$/);
        assert.ok(FINISH_PRESETS[g].length >= 4, g);
        for (const [name, hex] of FINISH_PRESETS[g]) {
            assert.match(name, /^[a-z_]+$/);
            assert.match(hex, /^#[0-9a-f]{6}$/, `${g} ${name}`);
        }
    }
});
