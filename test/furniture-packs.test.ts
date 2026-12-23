import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { servedPacks, type FilePack } from '../frontend/furniture-packs';

const root = join(__dirname, '..');
const file = JSON.parse(readFileSync(join(root, 'frontend/public/packs/furniture.json'), 'utf8')) as {
    format: number;
    packs: (FilePack & { items: Record<string, unknown>[] })[];
};

/** The fields the 3D view's pack format knows (src-www/src/packs.ts). */
function fields(name: string): Set<string> {
    const src = readFileSync(join(root, 'src-www/src/packs.ts'), 'utf8');
    const from = src.slice(src.indexOf(`export interface ${name} {`));
    return new Set([...from.slice(0, from.indexOf('\n}')).matchAll(/^ {2}(\w+)\??:/gm)].map(m => m[1]));
}

test('the furniture that comes with the page: only what the 3D view can draw', () => {
    assert.equal(file.format, 1);
    const item = fields('PackItem');
    const part = fields('PackPart');
    assert.ok(item.has('parts') && part.has('shape'));
    const packIds = new Set<string>();
    const names = new Set<string>();
    let count = 0;
    for (const p of file.packs) {
        assert.match(p.id, /^home3d\.[a-z_]+$/);
        assert.ok(!packIds.has(p.id), p.id);
        packIds.add(p.id);
        assert.ok(p.name.de && p.name.en, p.id);
        assert.equal(p.publisher, 'ioBroker');
        const ids = new Set<string>();
        for (const it of p.items) {
            const where = `${p.id}:${String(it.id)}`;
            count++;
            assert.match(String(it.id), /^[a-z0-9_]+$/, where);
            assert.ok(!ids.has(String(it.id)), where);
            ids.add(String(it.id));
            for (const k of Object.keys(it)) {
                assert.ok(item.has(k), `${where}: ${k}`);
            }
            const name = it.name as Record<string, string>;
            assert.ok(name.de && name.en, where);
            // a piece is there once
            assert.ok(!names.has(name.de.toLowerCase()), `${where}: ${name.de}`);
            names.add(name.de.toLowerCase());
            const size = it.size as number[];
            assert.equal(size.length, 3, where);
            assert.ok(size.every(v => Number.isFinite(v) && v > 0), where);
            const parts = it.parts as Record<string, unknown>[];
            assert.ok(parts.length > 0 && parts.length <= 60, where);
            for (const q of parts) {
                assert.ok(['box', 'cyl', 'loft'].includes(String(q.shape)), where);
                for (const [k, v] of Object.entries(q)) {
                    assert.ok(part.has(k), `${where}: ${k}`);
                    if (typeof v === 'number') {
                        assert.ok(Number.isFinite(v), `${where}: ${k}`);
                    }
                }
                for (const k of ['x', 'z', 'w', 'd', 'y', 'h']) {
                    assert.equal(typeof q[k], 'number', `${where}: ${k}`);
                }
                assert.equal(typeof q.color, 'string', where);
            }
        }
    }
    assert.ok(count > 600, String(count));
});

test('no brand or product names in the furniture', () => {
    const text = JSON.stringify(file);
    for (const word of ['ikea', 'billy', 'kallax', 'malm', 'ektorp', 'vigour', 'tesla', 'model y', 'sonos', 'apple', 'bosch', 'miele', 'dyson']) {
        assert.ok(!text.toLowerCase().includes(word), word);
    }
});

test('the packs in the page\'s language', () => {
    const packs = servedPacks(file, 'de');
    assert.equal(packs.length, file.packs.length);
    assert.equal(packs.find(p => p.id === 'home3d.kitchen')?.name, 'Küche');
    assert.equal(servedPacks(file, 'en').find(p => p.id === 'home3d.kitchen')?.name, 'Kitchen');
    assert.equal(servedPacks(file, 'ru').find(p => p.id === 'home3d.kitchen')?.name, 'Kitchen');
    assert.equal(servedPacks(file, 'de-AT')[0].licensee, null);
    // the pieces keep their names by language for the 3D view
    assert.deepEqual(Object.keys(packs[0].items[0].name).sort(), ['de', 'en']);
    assert.deepEqual(servedPacks(null, 'de'), []);
    assert.deepEqual(servedPacks({ packs: 'x' }, 'de'), []);
    assert.deepEqual(servedPacks({ packs: [{ id: 'a' }, { id: 'b', name: {}, items: [] }] }, 'de').map(p => p.name), ['b']);
});
