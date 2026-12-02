/** Native Electron capture; no PowerShell, shell commands, service or public HTTP listener. */
import { createServer } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { app, desktopCapturer, dialog, screen, Tray, Menu } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

interface Config {
    baseUrl: string;
    state: string;
    enabled?: boolean;
    displayId?: string;
    consentAt?: string;
    ipcToken?: string;
}
const directory = resolve(__dirname, '..', '.local');
const configPath = resolve(
    process.argv.find(v => v.startsWith('--config='))?.slice(9) || join(directory, 'config.json'),
);
const statusPath = join(directory, 'status.json');
app.setPath('userData', directory);
app.setName('3D Home · WinCtrl Screenshot');
const setup = process.argv.includes('--setup');
const serve = process.argv.includes('--serve');
const pipe = `\\\\.\\pipe\\home3d-winctrl-${createHash('sha256').update(directory).digest('hex').slice(0, 20)}`;
let tray: Tray | undefined;
let quitting = false;
const deadline = setTimeout(() => {
    app.exit(1);
}, 45_000);
if (setup || serve) {
    clearTimeout(deadline);
} // The visible selection waits for the user, not a timer.
if (!app.requestSingleInstanceLock()) {
    clearTimeout(deadline);
    app.exit(0);
}

async function status(data: Record<string, unknown>): Promise<void> {
    await writeFile(statusPath, JSON.stringify({ at: new Date().toISOString(), ...data }, null, 2));
}
async function main(): Promise<void> {
    await mkdir(directory, { recursive: true });
    const config = JSON.parse(await readFile(configPath, 'utf8')) as Config;
    const base = new URL(config.baseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
        throw new Error('Ungültige API-Adresse.');
    }
    if (!/^0_userdata\.0\.[A-Za-z0-9_.-]+$/.test(config.state)) {
        throw new Error('Ein eigener Screenshot-Datenpunkt unter 0_userdata.0 ist erforderlich.');
    }
    if (setup) {
        const displays = screen.getAllDisplays();
        const choice = await dialog.showMessageBox({
            type: 'question',
            title: '3D Home · Bildschirm für WinCtrl wählen',
            message: 'Welchen Bildschirm darf 3D Home fotografieren?',
            detail: `WinCtrl erstellt bei geöffneter 3D-Ansicht etwa einmal pro Minute ein Bild. Es wird ausschließlich an ${base.origin} in den Datenpunkt ${config.state} übertragen. Kein Ton. Kein Video. Nur die letzte Aufnahme wird dort gespeichert.\n\nZum Beenden den Screenshot-Schalter am 3D-Monitor ausschalten oder diesen Helfer erneut mit --setup öffnen und „Deaktivieren“ wählen.`,
            buttons: [
                ...displays.map((d, i) => `${d.label || `Bildschirm ${i + 1}`} · ${d.size.width} × ${d.size.height}`),
                'Deaktivieren',
                'Abbrechen',
            ],
            defaultId: displays.length + 1,
            cancelId: displays.length + 1,
            noLink: true,
        });
        if (choice.response === displays.length + 1) {
            return;
        }
        config.enabled = choice.response < displays.length;
        config.displayId = config.enabled ? String(displays[choice.response].id) : undefined;
        config.consentAt = new Date().toISOString();
        await writeFile(configPath, JSON.stringify(config, null, 2));
        await status({
            ok: true,
            enabled: config.enabled,
            message: config.enabled ? 'Bildschirm freigegeben.' : 'Aufnahmen deaktiviert.',
        });
        return;
    }
    if (!process.argv.includes('--capture') && !serve) {
        throw new Error('--setup oder --capture angeben.');
    }
    if (!config.enabled || !config.displayId || !config.consentAt) {
        throw new Error('Zuerst mit --setup einen Bildschirm freigeben.');
    }
    const previous = JSON.parse(await readFile(statusPath, 'utf8').catch(() => '{}')) as { capturedAt?: number };
    if (previous.capturedAt && Date.now() - previous.capturedAt < 55_000) {
        return;
    }
    const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 960, height: 540 },
        fetchWindowIcons: false,
    });
    const selected = sources.find(s => s.display_id === config.displayId);
    if (!selected || selected.thumbnail.isEmpty()) {
        throw new Error('Freigegebener Bildschirm nicht verfügbar; --setup erneut öffnen.');
    }
    const picture = selected.thumbnail.resize({ width: 800 });
    let jpeg = picture.toJPEG(55);
    if (jpeg.length > 65_000) {
        jpeg = picture.toJPEG(30);
    }
    if (jpeg.length > 65_000) {
        jpeg = picture.resize({ width: 640 }).toJPEG(25);
    }
    if (jpeg.length > 65_000) {
        throw new Error('Screenshot zu groß für die API.');
    }
    base.pathname = `${base.pathname.replace(/\/$/, '')}/setValueFromBody/${encodeURIComponent(config.state)}`;
    base.searchParams.set('ack', 'true');
    const response = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        signal: AbortSignal.timeout(15_000),
        redirect: 'error',
    });
    const text = await response.text();
    if (!response.ok || /"error"\s*:/.test(text)) {
        throw new Error(`ioBroker hat das Bild abgewiesen (${response.status}).`);
    }
    await status({ ok: true, enabled: true, capturedAt: Date.now(), bytes: jpeg.length });
}
async function startServer(): Promise<void> {
    const config = JSON.parse(await readFile(configPath, 'utf8')) as Config;
    if (!config.enabled || !config.displayId) {
        throw new Error('Zuerst mit --setup einen Bildschirm freigeben.');
    }
    config.ipcToken ||= randomBytes(32).toString('hex');
    await writeFile(configPath, JSON.stringify(config, null, 2));
    let busy = false;
    const server = createServer(socket => {
        socket.setTimeout(15_000, () => socket.destroy());
        let input = '';
        socket.on('data', chunk => {
            input += chunk.toString('utf8');
            if (input.length > 1024) {
                socket.destroy();
                return;
            }
            if (!input.includes('\n')) {
                return;
            }
            const request = input.split('\n')[0];
            input = '';
            if (request !== config.ipcToken) {
                socket.end('denied\n');
                return;
            }
            if (busy) {
                socket.end('busy\n');
                return;
            }
            busy = true;
            void main()
                .then(() => socket.end('ok\n'))
                .catch(async (error: unknown) => {
                    await status({ ok: false, error: error instanceof Error ? error.message : String(error) });
                    socket.end('failed\n');
                })
                .finally(() => {
                    busy = false;
                });
        });
        socket.on('error', () => {});
    });
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(pipe, resolve);
    });
    const icon = await app.getFileIcon(process.execPath, { size: 'small' });
    tray = new Tray(icon);
    tray.setToolTip('3D Home · WinCtrl-Screenshots bereit');
    tray.setContextMenu(
        Menu.buildFromTemplate([
            { label: '3D Home · Screenshot-Helfer', enabled: false },
            { label: 'Nur bei einer WinCtrl-Anfrage wird aufgenommen', enabled: false },
            { type: 'separator' },
            {
                label: 'Mit Windows starten',
                type: 'checkbox',
                checked: app.getLoginItemSettings({
                    path: process.execPath,
                    args: [resolve(__dirname, '..'), '--serve'],
                }).openAtLogin,
                click: item =>
                    app.setLoginItemSettings({
                        openAtLogin: item.checked,
                        path: process.execPath,
                        args: [resolve(__dirname, '..'), '--serve'],
                        name: 'Home3DWinCtrlCapture',
                    }),
            },
            {
                label: 'Aufnahmen beenden',
                click: () => {
                    server.close();
                    app.quit();
                },
            },
        ]),
    );
}
app.whenReady()
    .then(async () => {
        if (serve) {
            await startServer();
        } else {
            await main();
        }
    })
    .then(() => {
        if (serve) {
            return;
        }
        quitting = true;
        clearTimeout(deadline);
        app.quit();
    })
    .catch(async (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        await mkdir(directory, { recursive: true });
        await status({ ok: false, error: message }).catch(() => {});
        if (setup) {
            await dialog.showMessageBox({ type: 'error', title: '3D Home', message });
        }
        quitting = true;
        clearTimeout(deadline);
        app.exit(1);
    });
// A setup dialog may exist without a BrowserWindow; main() owns the process lifetime.
app.on('window-all-closed', () => {
    if (quitting) {
        app.quit();
    }
});
