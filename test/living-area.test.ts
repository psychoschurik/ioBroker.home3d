// The living area as the Wohnflächenverordnung counts it (living-area.ts): full, half and nothing by the height under a
// roof slope, the stairs left out, rooms by their name, balconies and terraces a quarter, shares set by hand.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    floorAreas,
    notLivingByName,
    outdoorArea,
    planAreas,
    roomArea,
    type LivingFloor,
    type LivingRoom,
    type LivingTools,
    type Vec2,
} from '../frontend/vendor-ext/living-area';

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

const room = (patch: Partial<LivingRoom> = {}): LivingRoom => ({ id: 'r1', name: 'Wohnen', points: rect(0, 0, 4, 5), ...patch });
const floor = (rooms: LivingRoom[], patch: Partial<LivingFloor> = {}): LivingFloor => ({
    id: 'f1',
    name: 'Erdgeschoss',
    elevation: 0,
    height: 2.5,
    rooms,
    outdoor: [],
    ...patch,
});

/** Tools with a net area as given (else the drawn one), walls, stairs and a roof as given. */
function tools(over: Partial<LivingTools> & { netOf?: number } = {}): LivingTools {
    return {
        net: r => over.netOf ?? Math.abs(r.points.reduce((s, p, i) => s + p[0] * r.points[(i + 1) % r.points.length][1] - r.points[(i + 1) % r.points.length][0] * p[1], 0)) / 2,
        walls: () => [],
        stairs: () => [],
        sloped: () => false,
        roof: () => null,
        ...over,
    };
}

test('a room as high as its floor counts in full, its net area', () => {
    const row = roomArea(room(), floor([room()]), tools({ netOf: 19.4 }));
    assert.equal(row.net, 19.4);
    assert.equal(row.full, 19.4);
    assert.equal(row.living, 19.4);
    assert.equal(row.why, 'rule');
    assert.equal(row.share, 1);
});

test('a low room: half from 1 m, nothing below', () => {
    assert.equal(roomArea(room({ ceiling_height: 1.8 }), floor([]), tools()).living, 10);
    assert.equal(roomArea(room(), floor([], { height: 0.9 }), tools()).living, 0);
    const r = roomArea(room({ ceiling_height: 1.8 }), floor([]), tools());
    assert.deepEqual([r.full, r.low, r.none], [0, 20, 0]);
});

test('under a roof slope: full from 2 m, half from 1 m, nothing below', () => {
    // the roof rises 1 m per metre from x = 0: below 1 m on the first metre, 1 m to 2 m on the second
    const t = tools({ sloped: () => true, roof: (x, _z, level) => level + x });
    const r = roomArea(room(), floor([]), t);
    assert.deepEqual([r.full, r.low, r.none, r.stairs], [10, 5, 5, 0]);
    assert.equal(r.living, 12.5);
    // the room's own lower ceiling still counts where the roof is higher
    const low = roomArea(room({ ceiling_height: 1.5 }), floor([]), t);
    assert.deepEqual([low.full, low.low, low.none], [0, 15, 5]);
});

test('stairs of more than three risers and their walls: the stairs do not count, the walls are not in the net area', () => {
    const stairs = [rect(3, 1, 4, 4)];
    const r = roomArea(room(), floor([]), tools({ stairs: () => stairs }));
    assert.equal(r.stairs, 3);
    assert.equal(r.living, 17);
    // a wall strip in the room: the net area given is shared by the cells outside it
    const walls = [rect(0, 0, 4, 0.1)];
    const w = roomArea(room(), floor([]), tools({ stairs: () => stairs, walls: () => walls, netOf: 19.6 }));
    assert.equal(w.net, 19.6);
    assert.equal(w.stairs, 3);
    assert.equal(w.living, 16.6);
});

test('rooms that are no living space by their name, and shares set by hand', () => {
    for (const name of ['Keller', 'Garage', 'Heizungsraum', 'Waschküche', 'Spitzboden', 'Basement', 'Подвал', 'Garaż', 'Cantina']) {
        assert.equal(notLivingByName(name), true, name);
    }
    for (const name of ['Wohnzimmer', 'Küche', 'Abstellraum', 'Hauswirtschaftsraum', 'Gäste', 'Living room', 'Спальня']) {
        assert.equal(notLivingByName(name), false, name);
    }
    const cellar = roomArea(room({ name: 'Keller' }), floor([]), tools());
    assert.deepEqual([cellar.share, cellar.why, cellar.living, cellar.net], [0, 'name', 0, 20]);
    const used = roomArea(room({ name: 'Keller', living: 1 }), floor([]), tools());
    assert.deepEqual([used.share, used.why, used.living], [1, 'set', 20]);
    const winter = roomArea(room({ name: 'Wintergarten', living: 0.5 }), floor([]), tools());
    assert.equal(winter.living, 10);
    assert.equal(roomArea(room({ living: 0 }), floor([]), tools()).living, 0);
});

test('balconies and terraces a quarter, other areas not at all', () => {
    const f = floor([]);
    const balcony = outdoorArea({ id: 'b', type: 'balcony', points: rect(0, 0, 2, 3) }, f);
    assert.deepEqual([balcony?.net, balcony?.share, balcony?.living, balcony?.why, balcony?.type], [6, 0.25, 1.5, 'rule', 'balcony']);
    assert.equal(outdoorArea({ id: 't', type: 'terrace', points: rect(0, 0, 2, 3), living: 0.5 }, f)?.living, 3);
    assert.equal(outdoorArea({ id: 't', type: 'terrace', points: rect(0, 0, 2, 3), living: 0 }, f)?.living, 0);
    assert.equal(outdoorArea({ id: 'l', type: 'lawn', points: rect(0, 0, 20, 30) }, f), null);
});

test('the sums of a floor and of the plan; areas acting as rooms are left out', () => {
    const f = floor([room(), room({ id: 'r2', name: 'Garage', points: rect(4, 0, 7, 5) }), room({ id: 'z', name: 'Garten', outdoor: true })], {
        outdoor: [{ id: 'b', type: 'balcony', points: rect(0, 5, 4, 6.5) }],
    });
    const fa = floorAreas(f, tools());
    assert.deepEqual(
        fa.rows.map(r => r.id),
        ['r1', 'r2', 'b'],
    );
    assert.equal(fa.net, 35);
    assert.equal(fa.living, 21.5);
    const top = floor([room({ id: 'r3', name: 'Kind' })], { id: 'f2', name: 'Obergeschoss', elevation: 2.8 });
    const all = planAreas([f, top], tools());
    assert.equal(all.net, 55);
    assert.equal(all.living, 41.5);
});
