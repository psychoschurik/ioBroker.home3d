// Notes in the house: when one is due, what "Erledigt" makes of it (notes.ts), how "Was ist los?" and the 3D view take
// it, and the values the process writes (build/notes.js, `npm run build-backend`).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    addPeriod,
    dateText,
    daysUntil,
    dueNotes,
    isDue,
    noteDone,
    notesOf,
    noteTitle,
    periodOf,
    periodText,
    untilTomorrow,
    validDay,
    whenText,
} from '../frontend/vendor-ext/notes';
import { notesModule, type NoteHost } from '../frontend/vendor-ext/notes-module';
import { usedBy } from '../frontend/project';
import { checkItems, NOTE_DOMAIN, whatsUp } from '../frontend/vendor-ext/whats-up';
import type * as CountsModule from '../src/counts';
import type * as NotesModule from '../src/notes';

const { readProject } = require(join(__dirname, '../build/counts.js')) as typeof CountsModule;
const { noteObjects, noteValues } = require(join(__dirname, '../build/notes.js')) as typeof NotesModule;

const TODAY = '2026-12-21';
const square = (x: number, z: number): [number, number][] => [
    [x, z],
    [x + 4, z],
    [x + 4, z + 4],
    [x, z + 4],
];
const note = (id: string, x: number, data: object, name?: string): any => ({
    id,
    type: 'note',
    x,
    z: 1,
    rotation: 0,
    w: 0.3,
    d: 0.3,
    h: 0.03,
    variant: null,
    ...(name ? { name } : {}),
    note: data,
});
const building = (furniture: object[]): any => ({
    version: 1,
    presence: [],
    settings: {},
    floors: [
        {
            id: 'ug',
            name: 'Keller',
            elevation: 0,
            height: 2.4,
            rooms: [
                { id: 'tech', name: 'Technik', area_id: null, points: square(0, 0) },
                { id: 'hall', name: 'Flur', area_id: null, points: square(4, 0) },
            ],
            openings: [],
            placements: [],
            furniture,
        },
    ],
});
const inBox = ([x, z]: [number, number], p: [number, number][]): boolean =>
    x >= p[0][0] && x <= p[2][0] && z >= p[0][1] && z <= p[2][1];

test('a note is due from its day on; a day that does not exist is none', () => {
    assert.equal(isDue({ due: '2026-12-22' }, TODAY), false);
    assert.equal(isDue({ due: TODAY }, TODAY), true);
    assert.equal(isDue({ due: '2025-01-01' }, TODAY), true);
    assert.equal(isDue({ text: 'nur ein Hinweis' }, TODAY), false);
    assert.equal(isDue(null, TODAY), false);
    assert.equal(isDue({ due: '2026-02-31' }, '2027-01-01'), false);
    assert.equal(validDay('2026-02-31'), null);
    assert.equal(validDay(''), null);
    assert.equal(validDay('2028-02-29'), '2028-02-29');
    // over both changes of the clocks
    assert.equal(daysUntil('2026-03-30', '2026-03-28'), 2);
    assert.equal(daysUntil('2026-10-26', '2026-10-24'), 2);
    assert.equal(daysUntil(TODAY, '2027-01-01'), -11);
});

test('the next time: days, weeks, months and years; the 31st becomes the last day of a shorter month', () => {
    assert.equal(addPeriod('2026-12-21', '10d'), '2026-12-31');
    assert.equal(addPeriod('2026-12-21', '2w'), '2027-01-04');
    assert.equal(addPeriod('2026-12-21', '6m'), '2027-06-21');
    assert.equal(addPeriod('2026-08-31', '6m'), '2027-02-28');
    assert.equal(addPeriod('2028-02-29', '1y'), '2029-02-28');
    assert.equal(addPeriod('2026-12-31', '2m'), '2027-02-28');
    assert.equal(addPeriod('2026-12-21', 'x'), null);
    assert.equal(periodOf('0m'), null);
    assert.equal(periodOf('1000d'), null);
    assert.deepEqual(periodOf('12m'), { n: 12, unit: 'm' });
});

test('done: a repeating task comes back a period from today, however late it was; any other is finished', () => {
    assert.deepEqual(noteDone({ text: 'Filter', due: '2026-10-01', every: '6m', photo: 'p1' }, TODAY), {
        text: 'Filter',
        due: '2027-06-21',
        every: '6m',
        photo: 'p1',
        done: TODAY,
    });
    assert.deepEqual(noteDone({ text: 'Anrufen', due: '2026-12-01' }, TODAY), {
        text: 'Anrufen',
        due: null,
        done: TODAY,
    });
    assert.deepEqual(noteDone(null, TODAY), { due: null, done: TODAY });
});

test('its title is the name, else the first line with something in it', () => {
    assert.equal(noteTitle({ note: { text: '\n  Filter wechseln \nTyp F7' } }), 'Filter wechseln');
    assert.equal(noteTitle({ name: 'Lüftung', note: { text: 'Filter' } }), 'Lüftung');
    assert.equal(noteTitle({ note: {} }), '');
    const long = noteTitle({ note: { text: 'a'.repeat(200) } });
    assert.equal(long.length, 60);
    assert.ok(long.endsWith('…'));
});

test('how it reads, in any language', () => {
    assert.equal(whenText(0, 'de'), 'heute');
    assert.equal(whenText(-3, 'de'), 'vor 3 Tagen');
    assert.equal(whenText(5, 'en'), 'in 5 days');
    assert.equal(whenText(90, 'de'), 'in 3 Monaten');
    assert.equal(periodText('6m', 'de'), '6 Monate');
    assert.equal(periodText('1y', 'en'), '1 year');
    assert.equal(periodText(null, 'de'), '');
    assert.equal(dateText('2026-12-24', 'de'), '24.12.2026');
    assert.equal(dateText(null, 'de'), '');
});

test('the next look is a little after midnight', () => {
    assert.equal(untilTomorrow(new Date(2026, 11, 21, 23, 59, 0)), 65_000);
    assert.equal(untilTomorrow(new Date(2026, 11, 21, 0, 0, 5)), 86_400_000);
});

test('the due notes of a plan with their rooms, the longest overdue first', () => {
    const all = notesOf(
        building([
            note('a', 1, { text: 'Filter', due: TODAY }),
            note('b', 5, { text: 'Anode', due: '2026-11-01' }),
            note('c', 1, { text: 'später', due: '2027-01-01' }),
            { id: 'x', type: 'bed', x: 1, z: 1 },
            note('d', 20, { text: 'nur ein Hinweis' }),
        ]),
        inBox,
    );
    assert.equal(all.length, 4);
    assert.deepEqual(
        dueNotes(all, TODAY).map(n => [n.id, n.title, n.room?.name]),
        [
            ['b', 'Anode', 'Flur'],
            ['a', 'Filter', 'Technik'],
        ],
    );
    assert.equal(all[3].room, null);
});

test('"Was ist los?": due notes as tasks before the devices, not part of the house check, done only with the right', () => {
    const input = (done: boolean): Parameters<typeof whatsUp>[0] => ({
        states: { 'light.a': { state: 'on', attributes: {} } },
        roomOf: () => null,
        name: id => id,
        openings: [],
        planContacts: new Set<string>(),
        alerts: [],
        health: [{ entity: 'sensor.x', problem: 'unreach', battery: null }],
        notes: [
            { id: 'b', pin: 'module:note:b', title: 'Zuerst', when: 'vor 3 Tagen', room: null, done },
            { id: 'a', pin: 'module:note:a', title: 'Anode', when: 'heute', room: null, done },
        ],
        t: key => key,
    });
    const items = whatsUp(input(true));
    assert.deepEqual(
        items.map(i => [i.group, i.name]),
        [
            ['on', 'light.a'],
            ['note', 'Zuerst'],
            ['note', 'Anode'],
            ['tech', 'sensor.x'],
        ],
    );
    assert.equal(items[1].entity, 'module:note:b');
    assert.equal(items[1].status, 'vor 3 Tagen');
    assert.deepEqual(items[1].fix, { domain: NOTE_DOMAIN, service: 'note_done', ids: ['b'], label: 'note_done' });
    assert.ok(checkItems(items).every(i => i.group !== 'note'));
    assert.equal(whatsUp(input(false))[1].fix, null);
});

test('in 3D: a pin per note, lit once it is due; its window with "Erledigt" only for who may change the plan', () => {
    const done: string[] = [];
    const host = (edit: boolean): NoteHost => ({
        building: () =>
            building([
                note('a', 1, { text: 'Filter\nTyp F7\nim Keller', due: '2020-01-01', every: '6m' }),
                note('h', 1, { text: 'Hinweis' }),
            ]),
        language: () => 'de',
        canEdit: () => edit,
        imageUrl: () => null,
        t: (key, vars) => (vars ? `${key}(${Object.values(vars).join(',')})` : key),
        noteDone: id => done.push(id),
    });
    const pins = notesModule.scene(host(true)) as any[];
    assert.deepEqual(
        pins.map(p => [p.id, p.active, p.text, p.popup]),
        [
            ['note:a', true, 'Filter', 'note:a'],
            ['note:h', false, '', 'note:h'],
        ],
    );
    const [win, hint] = notesModule.popups(host(true)) as any[];
    assert.equal(win.title, 'Filter');
    assert.equal(win.sections[0].text, 'Typ F7\nim Keller');
    assert.match(
        win.sections[1].text,
        /^note_due_when\(01\.01\.2020 \(vor \d+ (Monaten|Jahren)\)\)\nnote_repeats\(6 Monate\)$/,
    );
    win.sections.at(-1).onOpen();
    assert.deepEqual(done, ['a']);
    // a plain note has nothing to be done, and a viewer cannot do it
    const hasDone = (w: any): boolean => w.sections.some((s: any) => s.kind === 'form');
    assert.equal(hasDone(hint), false);
    assert.equal(hasDone((notesModule.popups(host(false)) as any[])[0]), false);
});

test('the process: how many are due, which, and the next one, over all plans of a project', () => {
    const plan = (id: string, furniture: object[], more: object = {}): object => ({
        id,
        name: null,
        revision: 1,
        building: building(furniture),
        ...more,
    });
    const project = readProject(
        JSON.stringify({
            version: 2,
            mappings: [],
            plans: {
                main: plan('main', [
                    note('a', 1, { text: 'Filter wechseln', due: '2026-12-20' }),
                    note('t', 1, { text: 'Technik kehren', due: TODAY }),
                    note('l', 5, { text: 'Anode', due: '2027-03-01' }),
                ]),
                p2: plan('p2', [
                    note('g', 1, { text: 'Rasen', due: '2027-02-01' }),
                    note('n', 1, { text: 'Hinweis' }),
                ]),
                old: plan('old', [note('z', 1, { text: 'weg', due: '2020-01-01' })], { deleted_at: 1 }),
            },
        }),
    );
    assert.deepEqual(Object.fromEntries(noteValues('default', project, TODAY)), {
        'notes.default.due': 2,
        // the room is not said twice
        'notes.default.dueNames': 'Filter wechseln (Technik), Technik kehren',
        'notes.default.nextDate': '2027-02-01',
        'notes.default.nextName': 'Rasen (Technik)',
    });
    assert.equal(noteValues('default', project, '2027-02-01').get('notes.default.due'), 3);
    const objects = noteObjects(new Map([['default', project]]));
    assert.deepEqual([...objects.keys()].slice(0, 2), ['notes', 'notes.default']);
    for (const id of noteValues('default', project, TODAY).keys()) {
        assert.equal(objects.get(id)?.type, 'state');
        assert.equal((objects.get(id)?.common as { write?: boolean }).write, false);
    }
    // a project without notes says so
    const none = readProject(JSON.stringify({ version: 2, mappings: [], plans: { main: plan('main', []) } }));
    assert.deepEqual([...noteValues('x', none, TODAY).values()], [0, '', '', '']);
});

test('a floor plan file takes the photo of a note along', () => {
    const b = building([note('a', 1, { text: 'Filter', photo: 'pic_1' })]);
    assert.deepEqual(usedBy(b, { pic_1: 'images/pic_1.jpg', pic_2: 'images/pic_2.jpg' }, []).images, ['pic_1']);
});

test('the texts are there in every language of the 3D view, with their placeholders', () => {
    const dir = join(__dirname, '..', 'frontend/public/vendor/lang');
    const tasks = readFileSync(join(__dirname, '..', 'tasks.ts'), 'utf8');
    const block = /const NOTE_TEXTS[^{]*\{([\s\S]*?)\n\};/.exec(tasks)![1];
    const keys = [...block.matchAll(/^ {4}([a-z_]+):/gm)].map(m => m[1]);
    assert.ok(keys.length > 20);
    const places = { note_due_when: '{when}', note_repeats: '{period}', note_last: '{date}', note_next: '{date}' };
    for (const file of readdirSync(dir)) {
        const texts = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
        for (const key of keys) {
            assert.ok(texts[key], `${file}: ${key}`);
        }
        for (const [key, place] of Object.entries(places)) {
            assert.ok(texts[key].includes(place), `${file}: ${key} ${place}`);
        }
    }
});
