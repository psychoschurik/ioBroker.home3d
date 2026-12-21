import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { asDaemon, enableProcess, INSTANCE_ID } from '../frontend/process';

const instance = (common: object): any => ({ _id: INSTANCE_ID, type: 'instance', common, native: { a: 1 } });

test('an instance from the time without a process becomes a daemon, its settings stay', async () => {
    const old = instance({ name: 'home3d', mode: 'none', onlyWWW: true, enabled: false, loglevel: 'debug', host: 'pi' });
    const written: [string, any][] = [];
    const socket = {
        getObject: async (id: string) => (id === INSTANCE_ID ? old : null),
        setObject: async (id: string, obj: any) => written.push([id, obj]),
    };
    assert.equal(await enableProcess(socket), true);
    assert.deepEqual(written, [
        [INSTANCE_ID, instance({ name: 'home3d', mode: 'daemon', onlyWWW: false, enabled: false, loglevel: 'debug', host: 'pi' })],
    ]);
    assert.equal(old.common.mode, 'none', 'the object read is not changed');
});

test('a daemon, no instance and no right to change it: nothing is written', async () => {
    assert.equal(asDaemon(instance({ mode: 'daemon' })), null);
    assert.equal(asDaemon(null), null);
    assert.equal(asDaemon({ type: 'state', common: { mode: 'none' } }), null);
    const refused = {
        getObject: async () => instance({ mode: 'none' }),
        setObject: async () => {
            throw new Error('permissionError');
        },
    };
    assert.equal(await enableProcess(refused), false);
});

test('new installations start the process; onlyWWW is left out, so an update keeps an old instance as it is', () => {
    const io = JSON.parse(readFileSync('io-package.json', 'utf8'));
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    assert.equal(io.common.mode, 'daemon');
    // js-controller keeps `mode: none` of an old instance: with onlyWWW false it would log an invalid mode, with
    // onlyWWW true (kept, as nothing overwrites it) it leaves the instance alone until the page turns it over
    assert.equal('onlyWWW' in io.common, false);
    assert.equal(pkg.main, 'build/main.js');
    assert.ok(pkg.files.includes('build/'));
});
