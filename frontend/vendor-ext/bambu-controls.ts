import { html, nothing, type TemplateResult } from 'lit';
import { deviceLink, type DeviceHost, type DeviceItem } from './device-cards';
import { filamentColor, printerPhase, PRINTER_TEXT, type PrinterRole } from './bambu-printer';

const WORDS: Record<string, Record<string, string>> = {
    de: {
        ams: 'AMS auf dem Drucker anzeigen',
        colors: 'Filamentfarben wählen …',
        auto: 'Automatisch vom Datenpunkt',
        slot: 'Spule',
        close: 'Schließen',
        stream: 'Drucker-Livestream',
        url: 'Browser-Stream-Adresse (optional)',
        mode: 'Stream-Wiedergabe',
        external: 'Externen Player öffnen',
        page: 'Browser-Player (z. B. go2rtc)',
        video: 'Browser-Video',
        image: 'MJPEG / Kamerabild',
        hint: 'RTSP benötigt einen externen Player. Für die Anzeige hier eine Browser-Adresse eines Kamera-Servers eintragen. Der Stream startet erst beim Anklicken.',
        rtsp: 'Dieser Stream benötigt einen RTSP-fähigen Player, zum Beispiel VLC. Der Browser kann RTSP nicht direkt wiedergeben.',
        open: 'Stream öffnen',
        failed: 'Stream nicht erreichbar oder Format im Browser nicht unterstützt.',
        invalid: 'Bitte eine HTTP(S)- oder RTSP(S)-Adresse eingeben.',
    },
    en: {
        ams: 'Show AMS on the printer',
        colors: 'Choose filament colours …',
        auto: 'Automatic from datapoint',
        slot: 'Spool',
        close: 'Close',
        stream: 'Printer livestream',
        url: 'Browser stream address (optional)',
        mode: 'Stream playback',
        external: 'Open external player',
        page: 'Browser player (e.g. go2rtc)',
        video: 'Browser video',
        image: 'MJPEG / camera image',
        hint: 'RTSP needs an external player. To watch here, enter a browser address from a camera server. Streaming starts only on click.',
        rtsp: 'This stream needs an RTSP-capable player such as VLC. Browsers cannot play RTSP directly.',
        open: 'Open stream',
        failed: 'Stream unavailable or format unsupported by the browser.',
        invalid: 'Enter an HTTP(S) or RTSP(S) address.',
    },
    ru: {
        ams: 'Показать AMS на принтере',
        colors: 'Выбрать цвета филамента …',
        auto: 'Автоматически из точки данных',
        slot: 'Катушка',
        close: 'Закрыть',
        stream: 'Камера принтера',
        url: 'Адрес потока для браузера (необязательно)',
        mode: 'Воспроизведение',
        external: 'Открыть внешний плеер',
        page: 'Браузерный плеер (например go2rtc)',
        video: 'Видео в браузере',
        image: 'MJPEG / изображение камеры',
        hint: 'Для RTSP нужен внешний плеер. Для просмотра здесь укажите адрес браузерного плеера. Поток запускается только по нажатию.',
        rtsp: 'Для этого потока нужен RTSP-плеер, например VLC. Браузер не воспроизводит RTSP напрямую.',
        open: 'Открыть поток',
        failed: 'Поток недоступен или формат не поддерживается браузером.',
        invalid: 'Введите адрес HTTP(S) или RTSP(S).',
    },
};
const words = (host: DeviceHost): Record<string, string> => WORDS[host.language().split('-')[0]] ?? WORDS.en;

export function bambuColors(host: DeviceHost, item: DeviceItem): (string | null)[] {
    return [1, 2, 3, 4].map(n => {
        const id = deviceLink(host.hass(), item, `print_color_${n}` as PrinterRole);
        return filamentColor(item.print_colors?.[n - 1]) ?? filamentColor(id ? host.hass().states[id]?.state : null);
    });
}

/** Only explicitly selected media addresses; never script/data/file URLs. */
export function streamUrl(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 4096) {
        return null;
    }
    try {
        const u = new URL(value.trim());
        return /^(https?|rtsps?):$/.test(u.protocol) ? u.href : null;
    } catch {
        return null;
    }
}
export function bambuStream(host: DeviceHost, item: DeviceItem): string | null {
    if (item.print_stream_url?.trim()) {
        return streamUrl(item.print_stream_url);
    }
    const id = deviceLink(host.hass(), item, 'print_stream');
    const state = id ? host.hass().states[id] : undefined;
    return streamUrl(state?.attributes.entity_picture) ?? streamUrl(state?.state);
}

let active: HTMLDialogElement | undefined;
function dialog(title: string, close: string): HTMLDialogElement {
    active?.close();
    const d = document.createElement('dialog');
    active = d;
    d.style.cssText =
        'box-sizing:border-box;width:min(960px,94vw);max-height:90vh;padding:20px;border:1px solid #53697c;border-radius:14px;background:#172332;color:#eef6ff;font:16px system-ui';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:16px';
    const h = document.createElement('h2');
    h.textContent = title;
    h.style.margin = '0';
    const b = document.createElement('button');
    b.textContent = close;
    b.onclick = () => d.close();
    head.append(h, b);
    d.append(head);
    d.addEventListener(
        'close',
        () => {
            for (const v of d.querySelectorAll('video')) {
                v.pause();
                v.removeAttribute('src');
                v.load();
            }
            for (const media of d.querySelectorAll('iframe,img')) {
                media.removeAttribute('src');
            }
            d.remove();
            if (active === d) {
                active = undefined;
            }
        },
        { once: true },
    );
    d.addEventListener('click', e => {
        if (e.target === d) {
            const r = d.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
                d.close();
            }
        }
    });
    document.body.append(d);
    d.showModal();
    return d;
}

export function openBambuStream(host: DeviceHost, item: DeviceItem): void {
    const url = bambuStream(host, item);
    if (!url) {
        return;
    }
    const w = words(host),
        d = dialog(w.stream, w.close);
    const mode = item.print_stream_mode ?? 'external';
    if (/^rtsps?:/i.test(url) || mode === 'external') {
        const p = document.createElement('p');
        p.textContent = w.rtsp;
        const a = document.createElement('a');
        a.href = url;
        a.textContent = w.open;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        a.style.color = '#7bd2ff';
        d.append(p, a);
        return;
    }
    const error = document.createElement('p');
    error.textContent = w.failed;
    error.hidden = true;
    const media =
        mode === 'image'
            ? document.createElement('img')
            : mode === 'video'
              ? document.createElement('video')
              : document.createElement('iframe');
    media.style.cssText =
        'display:block;width:100%;height:min(65vh,540px);object-fit:contain;background:#080d13;border:0';
    media.addEventListener('error', () => {
        error.hidden = false;
    });
    if (media instanceof HTMLVideoElement) {
        media.controls = true;
        media.autoplay = true;
        media.muted = true;
        media.playsInline = true;
    }
    if (media instanceof HTMLIFrameElement) {
        media.title = w.stream;
        media.sandbox.add('allow-scripts', 'allow-same-origin');
        media.allow = 'autoplay; fullscreen';
        media.referrerPolicy = 'no-referrer';
    }
    if (media instanceof HTMLImageElement) {
        media.alt = w.stream;
    }
    media.src = url;
    d.append(media, error);
}

export function bambuFields(
    host: DeviceHost,
    item: DeviceItem,
    update: (fn: (f: DeviceItem) => void) => void,
): unknown[] {
    const w = words(host);
    return [
        { kind: 'heading', text: 'AMS · Bambu Lab X1C' },
        {
            kind: 'check',
            label: w.ams,
            value: item.print_ams !== false,
            set: (v: boolean) =>
                update(f => {
                    f.print_ams = v;
                }),
        },
        {
            kind: 'button',
            label: w.colors,
            onTap: () => {
                if (host.canEdit?.() === false || host.hass().user?.is_admin === false) {
                    return;
                }
                const d = dialog(w.colors, w.close),
                    colors = bambuColors(host, item);
                [0, 1, 2, 3].forEach(i => {
                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex;align-items:center;gap:12px;margin:12px 0;flex-wrap:wrap';
                    const label = document.createElement('label');
                    label.textContent = `${w.slot} ${i + 1} `;
                    const color = document.createElement('input');
                    color.type = 'color';
                    color.value = colors[i] ?? '#999999';
                    color.setAttribute('aria-label', `${w.slot} ${i + 1}`);
                    const autoLabel = document.createElement('label'),
                        auto = document.createElement('input');
                    auto.type = 'checkbox';
                    auto.checked = !filamentColor(item.print_colors?.[i]);
                    color.disabled = auto.checked;
                    const save = (): void =>
                        update(f => {
                            const next = Array.from({ length: 4 }, (_, n) => f.print_colors?.[n] ?? null);
                            next[i] = auto.checked ? null : color.value;
                            f.print_colors = next;
                        });
                    auto.onchange = () => {
                        color.disabled = auto.checked;
                        save();
                    };
                    color.onchange = save;
                    label.append(color);
                    autoLabel.append(auto, document.createTextNode(w.auto));
                    row.append(label, autoLabel);
                    d.append(row);
                });
            },
        },
        { kind: 'heading', text: w.stream },
        {
            kind: 'lines',
            label: w.url,
            value: item.print_stream_url ? [item.print_stream_url] : [],
            set: (values: string[]) => {
                const value = (values.find(v => v.trim()) ?? '').trim();
                if (value && !streamUrl(value)) {
                    host.notify?.(w.invalid);
                    return;
                }
                update(f => {
                    f.print_stream_url = value;
                });
            },
        },
        {
            kind: 'select',
            label: w.mode,
            value: item.print_stream_mode ?? 'external',
            options: ['external', 'page', 'video', 'image'].map(id => ({ id, label: w[id] })),
            set: (v: string) =>
                update(f => {
                    if (['external', 'page', 'video', 'image'].includes(v)) {
                        f.print_stream_mode = v;
                    }
                }),
        },
        { kind: 'text', text: w.hint },
    ];
}

/** A bordered dot stays visible for both black and white filament; text keeps the card's contrast. */
export function filamentDot(row: { swatch?: unknown }): TemplateResult | typeof nothing {
    const color = filamentColor(row.swatch);
    if (!color) {
        return nothing;
    }
    return html`<span
        aria-hidden="true"
        style=${`display:inline-block;width:12px;height:12px;border-radius:50%;border:1px solid #8797a8;box-shadow:0 0 0 1px #ffffff50;vertical-align:-1px;margin-right:7px;background:${color}`}
    ></span>`;
}

const stopping = new Set<string>();
/** A stop is a physical action: check permissions and current status again after confirmation. */
export async function cancelPrinter(
    host: DeviceHost,
    item: DeviceItem,
    confirm: (message: string) => boolean = message => window.confirm(message),
): Promise<boolean> {
    const id = deviceLink(host.hass(), item, 'print_stop');
    const allowed = (): boolean => {
        const status = deviceLink(host.hass(), item, 'print_status');
        const phase = printerPhase(status ? host.hass().states[status]?.state : undefined);
        return (
            !!id &&
            !!host.callService &&
            host.hass().user?.is_admin !== false &&
            !host.dimmed?.() &&
            host.hass().states[id]?.attributes.iobroker_write === true &&
            /^(button|input_button|switch)$/.test(id.split('.')[0]) &&
            ['printing', 'paused', 'prepare'].includes(phase)
        );
    };
    if (!id || stopping.has(id) || !allowed()) {
        return false;
    }
    const text = PRINTER_TEXT[host.language().split('-')[0]] ?? PRINTER_TEXT.en;
    if (!confirm(text.print_stop_confirm) || !allowed()) {
        return false;
    }
    stopping.add(id);
    try {
        await host.callService!(id.split('.')[0], id.startsWith('switch.') ? 'turn_on' : 'press', { entity_id: id });
        return true;
    } catch {
        host.notify?.(text.failed);
        return false;
    } finally {
        stopping.delete(id);
    }
}
