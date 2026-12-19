import test from 'node:test';
import assert from 'node:assert/strict';
import { IoBroker, NAMESPACE } from '../frontend/iobroker';
import { Store, DATA_FILE } from '../frontend/store';

/**
 * An IoBroker whose socket holds the files of home3d.0 in memory. A missing file is refused with `missing`: the
 * text of the ws socket, or `{}` as socket.io sends the Error object that socket-classes up to 2.13.0 passes on.
 */
function socket(
    missing: unknown,
    files = new Map<string, Uint8Array>(),
): { io: IoBroker; files: Map<string, Uint8Array>; asked: string[] } {
    const asked: string[] = [];
    const conn = {
        readFile: async (ns: string, name: string) => {
            assert.equal(ns, NAMESPACE);
            const bytes = files.get(name);
            if (!bytes) {
                throw missing;
            }
            return { file: Buffer.from(bytes).toString('base64'), mimeType: 'application/octet-stream' };
        },
        fileExists: async (_ns: string, name: string) => {
            asked.push(name);
            return files.has(name);
        },
        writeFile64: async (_ns: string, name: string, data: ArrayBuffer) => {
            files.set(name, new Uint8Array(data));
        },
    };
    const io = Object.create(IoBroker.prototype) as IoBroker;
    io.conn = conn as unknown as IoBroker['conn'];
    return { io, files, asked };
}

test('a missing file reads as null, also when the socket sends the error as {}', async () => {
    for (const missing of ['Error: Not exists', 'Not exists', {}, null]) {
        const { io } = socket(missing);
        assert.equal(await io.readText('default/data.json'), null, `error ${JSON.stringify(missing)}`);
        assert.equal(await io.readDataUrl('default/images/a.png'), null, `error ${JSON.stringify(missing)}`);
    }
});

test('fileExists is asked only when the error does not say that the file is missing', async () => {
    const plain = socket('Error: Not exists');
    await plain.io.readText('a.json');
    assert.deepEqual(plain.asked, []);
    const unclear = socket({});
    await unclear.io.readText('a.json');
    assert.deepEqual(unclear.asked, ['a.json']);
});

test('a file that is there but cannot be read stays an error', async () => {
    const files = new Map([['a.json', new Uint8Array([1])]]);
    const { io } = socket({});
    io.conn.readFile = (async () => {
        throw { reason: 'permissionError' };
    }) as unknown as IoBroker['conn']['readFile'];
    (io.conn as unknown as { fileExists: (ns: string, name: string) => Promise<boolean> }).fileExists = async (
        _ns,
        name,
    ) => files.has(name);
    await assert.rejects(io.readText('a.json'), (e: unknown) => (e as { reason?: string }).reason === 'permissionError');
    // fileExists itself refused: the read's error, not "missing"
    (io.conn as unknown as { fileExists: () => Promise<boolean> }).fileExists = async () => {
        throw 'permissionError';
    };
    await assert.rejects(io.readText('b.json'), (e: unknown) => (e as { reason?: string }).reason === 'permissionError');
});

test('the first start writes data.json when socket.io sends "Not exists" as {}', async () => {
    const { io, files } = socket({});
    const store = new Store(io, io);
    await store.load();
    const text = files.get(DATA_FILE);
    assert.ok(text, 'data.json written');
    assert.ok(JSON.parse(new TextDecoder().decode(text)).plans.main);
    // the next start reads it
    const again = new Store(io, io);
    await again.load();
    assert.deepEqual(again.data, store.data);
});
