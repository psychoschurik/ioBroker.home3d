/**
 * Announcements on the open 3D views, from ioBroker (a script, Blockly, a voice assistant, pi-agent):
 * `home3d.0.announce` takes the words, or JSON `{"message": …, "screens": ["Küche", …]}` for some screens only. Every
 * open view whose screen name is one of them (or every view, without `screens`) shows them big over the plan with a
 * gong and speaks them (the 3D view's `onAnnounce`, through an instance of the adapter Assistant); a browser it was
 * meant for confirms with ack. A screen's name is this browser's (the editor's voice settings, or `?screen=` in the
 * address for a wall tablet without the editor), kept where the 3D view keeps it. `home3d.0.screens` lists the named
 * screens with the time each was last open, so an agent knows the names.
 *
 * Only these two states of the page's own instance are subscribed or written (besides the mapped datapoints).
 */
import { NAMESPACE, type IoBroker } from './iobroker.js';
import { isCommand } from './show.js';

export const ANNOUNCE_ID = `${NAMESPACE}.announce`;
export const SCREENS_ID = `${NAMESPACE}.screens`;
/** Where the 3D view keeps this browser's screen name (load-voice.ts of the 3D frontend). */
export const SCREEN_KEY = 'home3d.screen';

/** What the 3D views say, and to which screens (none: to all). */
export interface Announcement {
    message: string;
    screens: string[];
}

/** The announcement in a value of `home3d.0.announce`: plain words, or JSON with `message` and `screens`. */
export function parseAnnouncement(val: unknown): Announcement | null {
    if (typeof val !== 'string' || !val.trim()) {
        return null;
    }
    const text = val.trim();
    if (text.startsWith('{')) {
        try {
            const d: unknown = JSON.parse(text);
            if (d && typeof d === 'object' && !Array.isArray(d)) {
                const o = d as Record<string, unknown>;
                const message = [o.message, o.text].find((v): v is string => typeof v === 'string' && !!v.trim());
                if (!message) {
                    return null;
                }
                const raw = o.screens ?? o.screen;
                const list: unknown[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
                const screens = list
                    .filter((s): s is string => typeof s === 'string')
                    .map(s => s.trim())
                    .filter(Boolean);
                return { message: message.trim(), screens };
            }
        } catch {
            // words that only start with a brace
        }
    }
    return { message: text, screens: [] };
}

/** Screen names match regardless of case and spaces around them (as the 3D view compares them). */
export const sameScreen = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether a screen with this name (empty: none) says the announcement. */
export function meantFor(a: Announcement, screen: string): boolean {
    return !a.screens.length || (!!screen.trim() && a.screens.some(s => sameScreen(s, screen)));
}

/** A screen not open for this long drops out of `home3d.0.screens`. */
const FORGET_MS = 30 * 24 * 3600 * 1000;

/**
 * `home3d.0.screens` with this screen open now: `{name: {seen, project}}`, sorted by name, the stale ones gone, and
 * this browser's former name (`was`) when it was renamed.
 */
export function mergeScreens(old: unknown, screen: string, project: string, now: number, was = ''): string {
    let before: Record<string, unknown> = {};
    try {
        const d: unknown = typeof old === 'string' && old ? JSON.parse(old) : null;
        if (d && typeof d === 'object' && !Array.isArray(d)) {
            before = d as Record<string, unknown>;
        }
    } catch {
        // unreadable: written anew
    }
    const out: Record<string, unknown> = {};
    for (const [name, v] of Object.entries(before)) {
        const seen = v && typeof v === 'object' ? Date.parse(String((v as { seen?: unknown }).seen)) : NaN;
        const renamed = !!was.trim() && sameScreen(name, was);
        if (!sameScreen(name, screen) && !renamed && Number.isFinite(seen) && now - seen < FORGET_MS) {
            out[name] = v;
        }
    }
    out[screen.trim()] = { seen: new Date(now).toISOString(), project };
    return JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))));
}

/** This browser's screen name ("" when it has none). */
export function screenName(): string {
    try {
        return (localStorage.getItem(SCREEN_KEY) ?? '').trim();
    } catch {
        return '';
    }
}

/** `?screen=Küche` names this browser's screen (kept), `?screen=` takes the name away; without it nothing changes. */
export function screenFromUrl(search: string): void {
    const params = new URLSearchParams(search);
    if (!params.has('screen')) {
        return;
    }
    const name = (params.get('screen') ?? '').trim().slice(0, 60);
    try {
        if (name) {
            localStorage.setItem(SCREEN_KEY, name);
        } else {
            localStorage.removeItem(SCREEN_KEY);
        }
    } catch {
        // no storage (private window): the 3D view has no name then
    }
}

/** How often an open screen with a name says so in `home3d.0.screens` (and checks whether its name changed). */
const SEEN_EVERY_MS = 30 * 60 * 1000;
const NAME_CHECK_MS = 60 * 1000;

/**
 * Listens to `home3d.0.announce` and hands each new announcement to the open 3D views (`deliver`: how many listen);
 * keeps this screen in `home3d.0.screens`. `exists`: the states are there (created by setupShow).
 */
export function setupAnnounce(
    io: IoBroker,
    exists: Promise<boolean>,
    deliver: (a: Announcement & { id: string }) => number,
    project: string,
): void {
    // the value present when subscribing is old: only later writes are announcements (by the server's time)
    let lastTs = Number.POSITIVE_INFINITY;
    const onAnnounce = (_id: string, state: { val?: unknown; ack?: boolean; ts?: number } | null | undefined): void => {
        if (lastTs === Number.POSITIVE_INFINITY) {
            lastTs = state?.ts ?? 0;
            return;
        }
        if (!isCommand(state, lastTs)) {
            lastTs = Math.max(lastTs, state?.ts ?? 0);
            return;
        }
        lastTs = state!.ts ?? lastTs;
        const a = parseAnnouncement(state!.val);
        if (!a) {
            return;
        }
        const heard = deliver({ id: `${ANNOUNCE_ID}@${state!.ts ?? Date.now()}`, ...a });
        // a screen it was meant for confirms (a viewer without write rights says it all the same)
        if (heard && meantFor(a, screenName())) {
            void io.conn.setState(ANNOUNCE_ID, { val: state!.val as string, ack: true }).catch(() => {});
        }
    };
    let said = '';
    let saidAt = 0;
    const seen = async (): Promise<void> => {
        const name = screenName();
        if (!name || (name === said && Date.now() - saidAt < SEEN_EVERY_MS)) {
            return;
        }
        // renamed in the editor: the former name leaves the list
        const was = said && !sameScreen(said, name) ? said : '';
        said = name;
        saidAt = Date.now();
        const old = await io.conn.getState(SCREENS_ID).catch(() => null);
        await io.conn.setState(SCREENS_ID, { val: mergeScreens(old?.val, name, project, Date.now(), was), ack: true });
    };
    void (async () => {
        if (!(await exists)) {
            return;
        }
        await io.conn.subscribeState(ANNOUNCE_ID, onAnnounce);
        // states delivered nothing (no value yet): every later write counts
        if (lastTs === Number.POSITIVE_INFINITY) {
            lastTs = 0;
        }
        // a kiosk user may not write it: then the screen just is not listed
        const keep = (): void => void seen().catch(() => {});
        keep();
        setInterval(keep, NAME_CHECK_MS);
    })().catch(e => console.warn('[home3d] subscribe announce', e));
}
