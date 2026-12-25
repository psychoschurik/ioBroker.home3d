/**
 * Acknowledged warnings for every screen: `home3d.0.acknowledged` (JSON, see vendor-ext/alert-ack.ts) is read and
 * subscribed here and given to the 3D view as `hass.home3d_acks`; the 3D view acknowledges and releases with
 * `home3d/alert/ack` and `home3d/alert/release`. A screen that may not write the state (a kiosk user without the
 * right) keeps its own acknowledgements in localStorage instead: they count on that screen only.
 *
 * Only this state of the page's own instance is subscribed or written here (besides the mapped datapoints).
 */
import { NAMESPACE, type IoBroker } from './iobroker.js';
import { acksText, parseAcks, withAck, withoutAcks, type Acks, type StatesLike } from './vendor-ext/alert-ack.js';

export const ACK_ID = `${NAMESPACE}.acknowledged`;

/** Where a screen without the right to write the state keeps its own. */
export const LOCAL_ACKS = 'home3d.acknowledged';

interface Storage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export class AlertAcks {
    /** Every screen's and this screen's own, merged; a new object on every change (the 3D view compares it). */
    current: Acks = {};
    private shared: Acks = {};
    private own: Acks;

    constructor(
        private readonly io: IoBroker,
        private readonly states: () => StatesLike,
        private readonly changed: () => void,
        private readonly local: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
    ) {
        this.own = parseAcks(this.local?.getItem(LOCAL_ACKS) ?? '');
        // nothing to tell yet: the page is not drawn before it starts
        this.current = { ...this.own };
    }

    /** Subscribes the state once the own states exist (created by setupShow). */
    async start(exists: Promise<boolean>): Promise<void> {
        if (!(await exists)) {
            return;
        }
        await this.io.conn.subscribeState(ACK_ID, (_id, state) => this.take(state?.val));
        const st = await this.io.conn.getState(ACK_ID).catch(() => null);
        this.take(st?.val);
    }

    /** A warning acknowledged: on every screen, else on this one. */
    async ack(key: string, since: number): Promise<void> {
        const now = Date.now();
        await this.write(
            acks => withAck(acks, key, since, now, this.states()),
            own => withAck(own, key, since, now, this.states()),
        );
    }

    /** Warnings that are over: their acknowledgements go. */
    async release(keys: string[]): Promise<void> {
        if (!keys.some(k => k in this.current)) {
            return;
        }
        await this.write(
            acks => withoutAcks(acks, keys),
            own => withoutAcks(own, keys),
        );
    }

    private take(value: unknown): void {
        const next = parseAcks(value);
        if (acksText(next) === acksText(this.shared)) {
            return;
        }
        this.shared = next;
        this.merge();
    }

    private merge(): void {
        this.current = { ...this.own, ...this.shared };
        this.changed();
    }

    private async write(shared: (acks: Acks) => Acks, own: (acks: Acks) => Acks): Promise<void> {
        // read before writing: another screen may have acknowledged a moment ago
        const old = await this.io.conn.getState(ACK_ID).catch(() => null);
        const base = old ? parseAcks(old.val) : this.shared;
        const next = shared(base);
        const ownNext = own(this.own);
        try {
            if (acksText(next) !== acksText(base)) {
                await this.io.conn.setState(ACK_ID, { val: acksText(next), ack: true });
            }
            this.shared = next;
            // what this screen kept for itself is now everyone's (or over)
            this.own = withoutAcks(ownNext, Object.keys(next));
        } catch {
            // no right to write it (a kiosk user): this screen keeps it
            this.own = ownNext;
        }
        this.local?.setItem(LOCAL_ACKS, acksText(this.own));
        this.merge();
    }
}
