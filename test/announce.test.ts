import test from 'node:test';
import assert from 'node:assert/strict';
import {
    meantFor,
    mergeScreens,
    parseAnnouncement,
    SCREEN_KEY,
    screenFromUrl,
    screenName,
} from '../frontend/announce';

test('an announcement is plain words or JSON with message and screens', () => {
    assert.deepEqual(parseAnnouncement('  Essen ist fertig '), { message: 'Essen ist fertig', screens: [] });
    assert.deepEqual(parseAnnouncement('{"message": "Essen ist fertig", "screens": ["Küche", " Kinderzimmer ", ""]}'), {
        message: 'Essen ist fertig',
        screens: ['Küche', 'Kinderzimmer'],
    });
    // one screen as text, several separated by commas; "text" for "message"
    assert.deepEqual(parseAnnouncement('{"text": "Post ist da", "screen": "Flur, Büro"}'), {
        message: 'Post ist da',
        screens: ['Flur', 'Büro'],
    });
    // JSON without words says nothing; words that only start with a brace are words
    assert.equal(parseAnnouncement('{"screens": ["Küche"]}'), null);
    assert.deepEqual(parseAnnouncement('{wichtig} Tür offen'), { message: '{wichtig} Tür offen', screens: [] });
    assert.equal(parseAnnouncement(''), null);
    assert.equal(parseAnnouncement('   '), null);
    assert.equal(parseAnnouncement(42), null);
});

test('an announcement for some screens is said only by the screens with that name', () => {
    const all = { message: 'x', screens: [] };
    const kitchen = { message: 'x', screens: ['Küche', 'Bad'] };
    assert.equal(meantFor(all, ''), true);
    assert.equal(meantFor(all, 'Flur'), true);
    assert.equal(meantFor(kitchen, ' küche '), true);
    assert.equal(meantFor(kitchen, 'Flur'), false);
    assert.equal(meantFor(kitchen, ''), false);
});

test('the named screens list each screen once, with when it was open; the stale ones go', () => {
    const day = 24 * 3600 * 1000;
    const now = Date.parse('2026-12-10T12:00:00Z');
    const old = JSON.stringify({
        Küche: { seen: new Date(now - day).toISOString(), project: 'default' },
        Keller: { seen: new Date(now - 40 * day).toISOString(), project: 'default' },
        Bad: { seen: 'never', project: 'default' },
    });
    const next = JSON.parse(mergeScreens(old, ' küche ', 'boot', now)) as Record<string, { seen: string; project: string }>;
    assert.deepEqual(Object.keys(next), ['küche']);
    assert.deepEqual(next['küche'], { seen: '2026-12-10T12:00:00.000Z', project: 'boot' });
    const two = JSON.parse(mergeScreens(mergeScreens('', 'Flur', 'default', now), 'Büro', 'default', now)) as object;
    assert.deepEqual(Object.keys(two), ['Büro', 'Flur']);
    // a screen renamed in the editor: its former name goes, the others stay
    const renamed = JSON.parse(mergeScreens(JSON.stringify(two), 'Bad', 'default', now, 'flur')) as object;
    assert.deepEqual(Object.keys(renamed), ['Bad', 'Büro']);
    // an unreadable value is written anew
    assert.deepEqual(Object.keys(JSON.parse(mergeScreens('{kaputt', 'Flur', 'default', now)) as object), ['Flur']);
});

test('?screen= names this browser, ?screen= without a name takes it away', () => {
    const kept = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    const before = g.localStorage;
    g.localStorage = {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => void kept.set(k, v),
        removeItem: (k: string) => void kept.delete(k),
    };
    try {
        screenFromUrl('?project=boot&screen=%20K%C3%BCche%20');
        assert.equal(kept.get(SCREEN_KEY), 'Küche');
        assert.equal(screenName(), 'Küche');
        screenFromUrl('?project=boot');
        assert.equal(screenName(), 'Küche');
        screenFromUrl('?screen=');
        assert.equal(kept.has(SCREEN_KEY), false);
        assert.equal(screenName(), '');
    } finally {
        g.localStorage = before;
    }
});
