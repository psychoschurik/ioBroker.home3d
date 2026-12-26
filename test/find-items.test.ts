import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { findRows, matchRows, roomOf, type FindFloor, type FindNames } from '../frontend/vendor-ext/find-items';

const TYPES: Record<string, string> = { robot_vacuum: 'Saugroboter', sofa: 'Sofa', table: 'Tisch', bed: 'Bett' };
const ENTITIES: Record<string, string> = {
    'vacuum.dreame_wohnzimmer': 'Dreame Wohnzimmer',
    'light.flur': 'Licht Flur',
};
const names: FindNames = {
    type: t => TYPES[t] ?? t,
    entity: id => ENTITIES[id] ?? '',
};

const square = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
];

const floors: FindFloor[] = [
    {
        id: 'og',
        name: 'Obergeschoss',
        elevation: 2.8,
        rooms: [{ name: 'Schlafzimmer', points: square(0, 0, 4, 4) }],
        furniture: [{ id: 'bed1', type: 'bed', x: 2, z: 2, width: 1.6, depth: 2 }],
        placements: [],
    },
    {
        id: 'eg',
        name: 'Erdgeschoss',
        elevation: 0,
        rooms: [
            { name: 'Wohnzimmer', points: square(0, 0, 6, 5) },
            // a room inside the living room: the smaller one counts
            { name: 'Leseecke', points: square(4, 3, 6, 5) },
            { name: 'Flur', points: square(6, 0, 8, 5) },
        ],
        furniture: [
            { id: 'robot1', type: 'robot_vacuum', x: 1, z: 1, width: 0.35, depth: 0.35, entity: 'vacuum.dreame_wohnzimmer' },
            { id: 'sofa1', type: 'sofa', x: 5, z: 4, width: 2.2, depth: 0.9, name: 'Ecksofa' },
            { id: 'table1', type: 'table', x: 10, z: 10, width: 1.2, depth: 0.8, entity: 'none' },
        ],
        placements: [{ entity_id: 'light.flur', x: 7, z: 2 }],
    },
];

test('every piece and device of all floors, from the bottom floor, by name within a floor', () => {
    const rows = findRows(floors, names);
    assert.deepEqual(
        rows.map(r => `${r.floor}:${r.kind}:${r.id}`),
        ['eg:furniture:sofa1', 'eg:device:light.flur', 'eg:furniture:robot1', 'eg:furniture:table1', 'og:furniture:bed1'],
    );
    const robot = rows.find(r => r.id === 'robot1')!;
    assert.equal(robot.name, 'Saugroboter');
    assert.equal(robot.what, 'Dreame Wohnzimmer');
    assert.equal(robot.room, 'Wohnzimmer');
    assert.equal(robot.floorName, 'Erdgeschoss');
    assert.equal(robot.size, 0.175);
    assert.deepEqual([robot.x, robot.z], [1, 1]);
    // a piece with a name of its own says what it is
    const sofa = rows.find(r => r.id === 'sofa1')!;
    assert.equal(sofa.name, 'Ecksofa');
    assert.equal(sofa.what, 'Sofa');
    assert.equal(sofa.room, 'Leseecke');
    // outside every room, no device linked ("none")
    const table = rows.find(r => r.id === 'table1')!;
    assert.equal(table.room, '');
    assert.equal(table.what, '');
    const light = rows.find(r => r.kind === 'device')!;
    assert.equal(light.name, 'Licht Flur');
    assert.equal(light.what, 'light.flur');
    assert.equal(light.room, 'Flur');
});

test('a device without a name is listed by its ID', () => {
    const rows = findRows([{ ...floors[1]!, furniture: [], placements: [{ entity_id: 'switch.x', x: 0, z: 0 }] }], names);
    assert.equal(rows[0]!.name, 'switch.x');
});

test('the search finds by every word, in any order and any part of a word', () => {
    const rows = findRows(floors, names);
    const ids = (q: string): string[] => matchRows(rows, q).map(r => r.id);
    assert.equal(matchRows(rows, '').length, rows.length);
    assert.equal(matchRows(rows, '   ').length, rows.length);
    assert.deepEqual(ids('dreame'), ['robot1']);
    assert.deepEqual(ids('SAUG'), ['robot1']);
    assert.deepEqual(ids('vacuum.dreame'), ['robot1']);
    assert.deepEqual(ids('wohnzimmer saug'), ['robot1']);
    assert.deepEqual(ids('obergeschoss'), ['bed1']);
    assert.deepEqual(ids('sofa'), ['sofa1']);
    assert.deepEqual(ids('flur'), ['light.flur']);
    assert.deepEqual(ids('dreame bett'), []);
});

test('the room of a point: the smallest room it lies in', () => {
    assert.equal(roomOf(floors[1]!, [5, 4]), 'Leseecke');
    assert.equal(roomOf(floors[1]!, [1, 4]), 'Wohnzimmer');
    assert.equal(roomOf(floors[1]!, [20, 20]), '');
    assert.equal(roomOf({ rooms: [{ name: null, points: square(0, 0, 1, 1) }] }, [0.5, 0.5]), '');
});

test('the texts of Find are in the vendor language files', () => {
    const FILES = readdirSync('frontend/public/vendor/lang')
        .filter(f => f.endsWith('.json'))
        .map(f => f.slice(0, -5));
    assert.ok(FILES.length >= 19, `only ${FILES.length} language files`);
    const KEYS = ['seek_title', 'seek_search', 'seek_hint', 'seek_go', 'seek_none', 'seek_empty', 'seek_more'];
    for (const code of FILES) {
        const table = JSON.parse(readFileSync(`frontend/public/vendor/lang/${code}.json`, 'utf8')) as Record<
            string,
            string
        >;
        for (const key of KEYS) {
            assert.ok(typeof table[key] === 'string' && table[key].trim() !== '', `${key} missing in ${code}.json`);
        }
        assert.ok(table.seek_more.includes('{n}'), `seek_more without {n} in ${code}.json`);
    }
    // de and en come from tasks.ts
    const tasks = readFileSync('tasks.ts', 'utf8');
    for (const key of KEYS) {
        assert.ok(tasks.includes(`    ${key}: [`), `${key} missing in FIND_TEXTS`);
    }
});
