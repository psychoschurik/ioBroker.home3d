import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

// The script in the head of the page (before every bundle) that gives the page a storage when the browser has none.
const html = readFileSync(join(__dirname, '..', 'frontend', 'index.html'), 'utf8');
const script = /<script>(\/\* storage \*\/[\s\S]*?)<\/script>/.exec(html)?.[1];

type Kept = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** Runs the script in a window with this storage (a getter that may throw) and returns the storage the page gets. */
function pageStorage(get: () => unknown): Kept {
    assert.ok(script, 'the script is in the page');
    const window = {} as { localStorage: Kept };
    Object.defineProperty(window, 'localStorage', { configurable: true, get });
    runInContext(script, createContext({ window }));
    return window.localStorage;
}

function real(values: Record<string, string>, full = false): Kept & { map: Map<string, string> } {
    const map = new Map(Object.entries(values));
    return {
        map,
        getItem: k => map.get(k) ?? null,
        setItem: (k, v) => {
            if (full) {
                throw new Error('QuotaExceededError');
            }
            map.set(k, v);
        },
        removeItem: k => void map.delete(k),
        key: i => [...map.keys()][i] ?? null,
        get length() {
            return map.size;
        },
    };
}

test('a storage that works stays the one of the browser, without a trace', () => {
    const s = real({ 'home3d.theme': 'auto' });
    assert.equal(
        pageStorage(() => s),
        s,
    );
    assert.deepEqual([...s.map], [['home3d.theme', 'auto']]);
});

test('no storage at all (null, or access refused): the page keeps its values while it is open', () => {
    const refused = (): never => {
        throw new Error('SecurityError');
    };
    for (const get of [() => null, () => undefined, refused]) {
        const s = pageStorage(get);
        assert.equal(s.getItem('home3d.theme'), null);
        s.setItem('home3d.theme', 'auto');
        s.setItem('home3d.quality', 'low');
        assert.equal(s.getItem('home3d.theme'), 'auto');
        assert.equal(s.length, 2);
        assert.equal(s.key(1), 'home3d.quality');
        assert.equal(s.key(2), null);
        s.removeItem('home3d.theme');
        assert.equal(s.getItem('home3d.theme'), null);
    }
});

test('a full storage: what it holds is still read and removed, what it refuses is kept while the page is open', () => {
    const full = real({ 'home3d.theme': 'neon', 'home3d.unsaved': 'draft' }, true);
    const s = pageStorage(() => full);
    assert.equal(s.getItem('home3d.unsaved'), 'draft');
    s.setItem('home3d.theme', 'auto');
    assert.equal(s.getItem('home3d.theme'), 'auto');
    assert.equal(s.length, 2);
    // a draft that was saved must be gone in the browser too, or the editor finds it again
    s.removeItem('home3d.unsaved');
    assert.ok(!full.map.has('home3d.unsaved'));
    s.removeItem('home3d.theme');
    assert.equal(s.getItem('home3d.theme'), null);
});
