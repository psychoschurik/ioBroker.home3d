/** WinCtrl requests one capture from the user-session helper; no process launch or screen access here. */
import { createConnection } from 'node:net';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const directory = resolve(__dirname, '..', '.local');
const pipe = `\\\\.\\pipe\\home3d-winctrl-${createHash('sha256').update(directory).digest('hex').slice(0, 20)}`;
async function requestCapture(): Promise<void> {
    const config = JSON.parse(await readFile(join(directory, 'config.json'), 'utf8')) as {
        enabled?: boolean;
        ipcToken?: string;
    };
    if (!config.enabled || !config.ipcToken) {
        throw new Error('Screenshot-Helfer mit --serve starten.');
    }
    await new Promise<void>((resolve, reject) => {
        const socket = createConnection(pipe);
        let response = '';
        socket.setTimeout(15_000, () => socket.destroy(new Error('Screenshot-Zeitlimit erreicht.')));
        socket.once('connect', () => socket.write(`${config.ipcToken}\n`));
        socket.on('data', chunk => {
            response += chunk.toString('utf8');
            if (response.length > 1024) {
                socket.destroy(new Error('Ungültige Antwort.'));
            }
        });
        socket.once('error', reject);
        socket.once('end', () =>
            response.trim() === 'ok' ? resolve() : reject(new Error(`Screenshot-Helfer: ${response.trim()}`)),
        );
    });
}
void requestCapture()
    .then(() => writeFile(join(directory, 'launcher.json'), JSON.stringify({ at: new Date().toISOString(), ok: true })))
    .catch(async (error: unknown) => {
        await writeFile(
            join(directory, 'launcher.json'),
            JSON.stringify({
                at: new Date().toISOString(),
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            }),
        ).catch(() => {});
        process.exitCode = 1;
    });
