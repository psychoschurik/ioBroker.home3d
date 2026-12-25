// Acknowledged warnings ("Quittieren"): a warning acknowledged on any screen stays away on every screen until it was
// over and comes again. Kept in `home3d.0.acknowledged` as JSON {"<kind>:<entity>": {since, at}}: `since` is when its
// datapoint last changed at the moment it was acknowledged (ioBroker's lc), `at` when that was.
//
// When is it over? A switching datapoint (a water, smoke or gas sensor, a contact, an alarm panel) changes only when it
// goes to OK and back: while its last change is still `since`, it is the same alarm, even if no screen was open in
// between. A measured value (a pool's pH) changes all the time while it stays too high: it is over only when an open
// 3D view sees the warning go away (it then releases the acknowledgement for everyone).
// Pure: used by the 3D view, the panel (the warnings of the other plans) and the bridge, which reads and writes the
// state.

export interface Ack {
    /** The datapoint's last change (ms) when the warning was acknowledged; 0: unknown. */
    since: number;
    /** When it was acknowledged (ms). */
    at: number;
}

export type Acks = Record<string, Ack>;

/** What a warning is known by: its kind and its datapoint. */
export interface AlertLike {
    kind: string;
    entity: string;
}

/** The part of a state an acknowledgement looks at. */
export interface StateLike {
    state: string;
    last_changed?: string;
}

export type StatesLike = Record<string, StateLike | undefined>;

export const ackKey = (a: AlertLike): string => `${a.kind}:${a.entity}`;

/** The entity of a key (after the kind's colon). */
export const ackEntity = (key: string): string => key.slice(key.indexOf(':') + 1);

/** The acknowledgements of the state's value; anything broken counts as none. */
export function parseAcks(value: unknown): Acks {
    let d: unknown = value;
    if (typeof value === 'string') {
        try {
            d = value ? JSON.parse(value) : {};
        } catch {
            return {};
        }
    }
    const out: Acks = {};
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
        return out;
    }
    for (const [key, v] of Object.entries(d as Record<string, unknown>)) {
        const a = v as Partial<Ack> | null;
        if (
            key.includes(':') &&
            a &&
            typeof a === 'object' &&
            typeof a.since === 'number' &&
            typeof a.at === 'number'
        ) {
            out[key] = { since: a.since, at: a.at };
        }
    }
    return out;
}

/** When a datapoint last changed (ms), 0 without. */
export function changedAt(st: StateLike | undefined): number {
    const t = st?.last_changed ? Date.parse(st.last_changed) : NaN;
    return Number.isFinite(t) ? t : 0;
}

const UNKNOWN = new Set(['unavailable', 'unknown', '']);

/** A measured value: it changes while the warning stays (pH, a level, a temperature). */
export function measured(st: StateLike | undefined): boolean {
    const s = st?.state?.trim() ?? '';
    return s !== '' && Number.isFinite(Number(s));
}

/** Whether an acknowledgement still hides its warning: the same alarm as when it was acknowledged. */
export function stillAcked(ack: Ack | undefined, st: StateLike | undefined): boolean {
    if (!ack) {
        return false;
    }
    // nothing known about the datapoint (not linked here): as it was acknowledged
    if (!st) {
        return true;
    }
    return measured(st) || changedAt(st) === ack.since;
}

/** The warnings that show: those not acknowledged, or acknowledged before they were over. */
export function unacked<T extends AlertLike>(alerts: T[], acks: Acks, states: StatesLike): T[] {
    return alerts.filter(a => !stillAcked(acks[ackKey(a)], states[a.entity]));
}

/**
 * The acknowledgements whose warning is over as one 3D view saw it: shown (acknowledged or not) at its last look, now
 * gone, and its datapoint known and reporting (one that is only unreachable for a moment is not OK).
 */
export function ended(acks: Acks, before: ReadonlySet<string>, now: ReadonlySet<string>, states: StatesLike): string[] {
    return Object.keys(acks).filter(key => {
        if (!before.has(key) || now.has(key)) {
            return false;
        }
        const st = states[ackEntity(key)];
        return !!st && !UNKNOWN.has(st.state.trim().toLowerCase());
    });
}

/**
 * The acknowledgements after one more: the new one, without those of switching datapoints that changed since (they
 * hide nothing any more).
 */
export function withAck(acks: Acks, key: string, since: number, now: number, states: StatesLike): Acks {
    const out: Acks = {};
    for (const [k, a] of Object.entries(acks)) {
        if (k !== key && stillAcked(a, states[ackEntity(k)])) {
            out[k] = a;
        }
    }
    out[key] = { since, at: now };
    return out;
}

/** The acknowledgements without some (their warnings are over). */
export function withoutAcks(acks: Acks, keys: readonly string[]): Acks {
    const out: Acks = { ...acks };
    for (const k of keys) {
        delete out[k];
    }
    return out;
}

/** The text of the state: sorted by key, so the same acknowledgements give the same text. */
export function acksText(acks: Acks): string {
    return JSON.stringify(
        Object.fromEntries(
            Object.keys(acks)
                .sort()
                .map(k => [k, acks[k]]),
        ),
    );
}
