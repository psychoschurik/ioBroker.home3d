import { deviceLink, type DeviceHost, type DeviceItem } from './device-cards';
import { PC_TEXT, pcOnline, type PcRole } from './pc-monitor';
import { pictureOfState } from './wall-picture';

const captures = new Map<string, number>();
const pictures = new Map<string, string>();
const normalized = (v: string | undefined): string => (v ?? '').trim().replace(/^\/+/, '');
const wordsOf = (host: DeviceHost): Record<string, string> => PC_TEXT[host.language().split('-')[0]] ?? PC_TEXT.en;
const link = (host: DeviceHost, f: DeviceItem, role: PcRole): string | null => deviceLink(host.hass(), f, role);
const state = (host: DeviceHost, f: DeviceItem, role: PcRole): ReturnType<DeviceHost['hass']>['states'][string] => {
    const id = link(host, f, role);
    return id ? host.hass().states[id] : undefined;
};
// Cross-host command guard within this browser; status updates release it, never an automatic command retry.
const inflight = new Map<string, { at: number; status: string | undefined; running: boolean }>();
export function pcBusy(host: DeviceHost, f: DeviceItem, now = Date.now()): boolean {
    const id = link(host, f, 'pc_command');
    const status = state(host, f, 'pc_status');
    const p = id ? inflight.get(id) : undefined;
    if (status?.state === '1') {
        if (p) {
            p.running = true;
        }
        return true;
    }
    if (!p) {
        return false;
    }
    if (
        (status &&
            (p.running || (status.last_changed && status.last_changed !== p.status)) &&
            /^(0|2)$/.test(status.state)) ||
        now - p.at >= (status ? 610_000 : 1500)
    ) {
        inflight.delete(id!);
        return false;
    }
    return true;
}
export async function pcSend(host: DeviceHost, f: DeviceItem, trigger: string, now = Date.now()): Promise<boolean> {
    const id = link(host, f, 'pc_command');
    if (
        !trigger.trim() ||
        !id ||
        !host.callService ||
        host.hass().user?.is_admin === false ||
        host.dimmed?.() ||
        pcOnline(state(host, f, 'pc_online')?.state) !== true ||
        pcBusy(host, f, now) ||
        host.hass().states[id]?.attributes.iobroker_write !== true
    ) {
        return false;
    }
    inflight.set(id, { at: now, status: state(host, f, 'pc_status')?.last_changed, running: false });
    try {
        await host.callService(id.split('.')[0], 'set_value', { entity_id: id, value: trigger.trim() });
        return true;
    } catch (error) {
        inflight.delete(id);
        host.notify?.(`${wordsOf(host).failed}: ${error instanceof Error ? error.message : String(error)}`);
        return false;
    }
}

/** Only image payloads, never arbitrary responses such as a URL opened by a custom command. */
export function pcImage(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 4_000_000) {
        return null;
    }
    const v = value.trim();
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)) {
        return v;
    }
    if (/^(?:iVBORw0KGgo|\/9j\/|UklGR)[A-Za-z0-9+/]*={0,2}$/.test(v)) {
        return pictureOfState(v);
    }
    return null;
}
export function pcScreens(
    host: DeviceHost,
): { kind: 'screen'; furnitureId: string; picture: string; level: number; color: [number, number, number] }[] {
    const result: ReturnType<typeof pcScreens> = [];
    for (const floor of host.building()?.floors ?? []) {
        for (const f of floor.furniture) {
            if (f.type !== 'pack:home3d.computers:pc_monitor') {
                continue;
            }
            const source = link(host, f, 'pc_picture');
            const key = `${link(host, f, 'pc_command')}:${source}:${f.pc_capture_trigger}`;
            let picture: string | null = null;
            if (source) {
                picture = pictureOfState(host.hass().states[source]?.state);
            } else if (
                f.pc_capture_trigger?.trim() &&
                state(host, f, 'pc_status')?.state === '2' &&
                normalized(state(host, f, 'pc_last_command')?.state) === normalized(f.pc_capture_trigger)
            ) {
                picture = pcImage(state(host, f, 'pc_response')?.state);
            }
            if (picture) {
                pictures.set(key, picture);
                if (pictures.size > 64) {
                    pictures.delete(pictures.keys().next().value!);
                }
            }
            const shown = picture ?? pictures.get(key);
            if (shown) {
                result.push({ kind: 'screen', furnitureId: f.id, picture: shown, level: 1, color: [1, 1, 1] });
            }
        }
    }
    return result;
}

/** Called by the connected 3D view, stopped on disconnect. Commands still go through execute()/ACL checks. */
export async function pcTick(host: DeviceHost, now = Date.now()): Promise<void> {
    if (typeof document !== 'undefined' && document.hidden) {
        return;
    }
    if (host.hass().user?.is_admin === false || host.canEdit?.() === false || host.dimmed?.()) {
        return;
    }
    for (const floor of host.building()?.floors ?? []) {
        for (const f of floor.furniture) {
            if (f.type !== 'pack:home3d.computers:pc_monitor' || !f.pc_capture || !f.pc_capture_trigger?.trim()) {
                continue;
            }
            const id = link(host, f, 'pc_command');
            const status = state(host, f, 'pc_status');
            if (
                !id ||
                !status ||
                !/^(0|2)$/.test(status.state) ||
                pcBusy(host, f, now) ||
                pcOnline(state(host, f, 'pc_online')?.state) !== true ||
                (!link(host, f, 'pc_picture') && (!link(host, f, 'pc_response') || !link(host, f, 'pc_last_command')))
            ) {
                continue;
            }
            const actual = host.hass().states[id]?.attributes.iobroker_id;
            const key = `home3d.pc.capture:${typeof actual === 'string' ? actual : id}`;
            const run = async (): Promise<void> => {
                let last = captures.get(key) ?? -Infinity;
                try {
                    const saved = localStorage.getItem(key);
                    if (saved) {
                        last = Math.max(last, Number(saved) || 0);
                    }
                } catch {
                    /* private mode */
                }
                if (now - last < 60_000) {
                    return;
                }
                captures.set(key, now);
                try {
                    localStorage.setItem(key, String(now));
                } catch {
                    /* page-local fallback */
                }
                await pcSend(host, f, f.pc_capture_trigger!, now);
            };
            if (typeof navigator !== 'undefined' && navigator.locks) {
                await navigator.locks.request(key, { ifAvailable: true }, async lock => {
                    if (lock) {
                        await run();
                    }
                });
            } else {
                await run();
            }
        }
    }
}

export function pcExtraFields(
    host: DeviceHost,
    item: DeviceItem,
    update: (fn: (f: DeviceItem) => void) => void,
): unknown[] {
    const words = wordsOf(host);
    const line = (
        label: string,
        value: string | undefined,
        set: (f: DeviceItem, value: string) => void,
    ): Record<string, unknown> => ({
        kind: 'lines',
        label,
        value: value ? [value] : [],
        set: (values: string[]) => update(f => set(f, (values.find(v => v.trim()) ?? '').trim())),
    });
    return [
        line(words.pc_restart, item.pc_restart_trigger, (f, v) => {
            f.pc_restart_trigger = v;
        }),
        ...[0, 1, 2].flatMap(i => [
            line(`${words.pc_button} ${i + 1} · ${words.pc_label}`, item.pc_buttons?.[i]?.label, (f, v) => {
                const buttons = Array.from({ length: 3 }, (_, n) => ({
                    ...f.pc_buttons?.[n],
                    label: f.pc_buttons?.[n]?.label ?? '',
                    trigger: f.pc_buttons?.[n]?.trigger ?? '',
                }));
                buttons[i].label = v;
                f.pc_buttons = buttons;
            }),
            line(`${words.pc_button} ${i + 1} · ${words.pc_action}`, item.pc_buttons?.[i]?.trigger, (f, v) => {
                const buttons = Array.from({ length: 3 }, (_, n) => ({
                    label: f.pc_buttons?.[n]?.label ?? '',
                    trigger: f.pc_buttons?.[n]?.trigger ?? '',
                }));
                buttons[i].trigger = v;
                f.pc_buttons = buttons;
            }),
        ]),
        {
            kind: 'check',
            label: words.pc_capture,
            value: item.pc_capture === true,
            set: (v: boolean) =>
                update(f => {
                    f.pc_capture = v;
                }),
        },
        line(words.pc_capture_trigger, item.pc_capture_trigger, (f, v) => {
            f.pc_capture_trigger = v;
        }),
        { kind: 'text', text: words.pc_capture_hint },
    ];
}
