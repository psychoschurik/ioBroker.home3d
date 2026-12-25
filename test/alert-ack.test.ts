import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
    ackKey,
    acksText,
    ended,
    parseAcks,
    stillAcked,
    unacked,
    withAck,
    withoutAcks,
    type Acks,
} from '../frontend/vendor-ext/alert-ack';
import { ACK_ID, AlertAcks, LOCAL_ACKS } from '../frontend/alert-acks';
import type { IoBroker } from '../frontend/iobroker';

const at = (ms: number): string => new Date(ms).toISOString();
const water = { kind: 'water', entity: 'binary_sensor.bilge', roomId: 'salon', floorId: 'ud' };
const ph = { kind: 'pool_ph', entity: 'sensor.ph', roomId: null, floorId: null };

test('an acknowledged switching warning stays away until its datapoint changed', () => {
    const acks: Acks = { [ackKey(water)]: { since: 1000, at: 5000 } };
    // still the same alarm: wet since 1000
    assert.deepEqual(unacked([water], acks, { [water.entity]: { state: 'on', last_changed: at(1000) } }), []);
    // dry in between and wet again, even with no screen open: a new alarm
    assert.deepEqual(unacked([water], acks, { [water.entity]: { state: 'on', last_changed: at(9000) } }), [water]);
    // another warning of the same datapoint is not acknowledged with it
    const pending = { ...water, kind: 'alarm_pending' };
    assert.deepEqual(unacked([pending], acks, { [water.entity]: { state: 'on', last_changed: at(1000) } }), [pending]);
    // without an acknowledgement it shows
    assert.equal(stillAcked(undefined, { state: 'on' }), false);
});

test('an acknowledged measured value stays away while it changes; a view that sees it end releases it', () => {
    const acks: Acks = { [ackKey(ph)]: { since: 1000, at: 5000 } };
    assert.deepEqual(unacked([ph], acks, { [ph.entity]: { state: '8.4', last_changed: at(7000) } }), []);
    const key = ackKey(ph);
    // shown at the last look, gone now: over
    assert.deepEqual(ended(acks, new Set([key]), new Set(), { [ph.entity]: { state: '7.2' } }), [key]);
    // never seen here (another plan), or still there: not over
    assert.deepEqual(ended(acks, new Set(), new Set(), { [ph.entity]: { state: '7.2' } }), []);
    assert.deepEqual(ended(acks, new Set([key]), new Set([key]), { [ph.entity]: { state: '8.4' } }), []);
    // only unreachable for a moment, or not linked here: not OK, so not over
    assert.deepEqual(ended(acks, new Set([key]), new Set(), { [ph.entity]: { state: 'unavailable' } }), []);
    assert.deepEqual(ended(acks, new Set([key]), new Set(), {}), []);
});

test('the state: read, one more, without some, the same text for the same acknowledgements', () => {
    assert.deepEqual(parseAcks('{"water:binary_sensor.a":{"since":1,"at":2},"bad":{"since":1,"at":2},"x:y":{"since":"1"}}'), {
        'water:binary_sensor.a': { since: 1, at: 2 },
    });
    assert.deepEqual(parseAcks('not json'), {});
    assert.deepEqual(parseAcks(''), {});
    assert.deepEqual(parseAcks(null), {});
    const old: Acks = {
        'water:binary_sensor.dry': { since: 1000, at: 2000 },
        'smoke:binary_sensor.smoke': { since: 3000, at: 4000 },
    };
    const states = {
        // dried since: hides nothing any more and goes
        'binary_sensor.dry': { state: 'off', last_changed: at(6000) },
        'binary_sensor.smoke': { state: 'on', last_changed: at(3000) },
    };
    const next = withAck(old, ackKey(water), 1000, 9000, states);
    assert.deepEqual(Object.keys(next).sort(), ['smoke:binary_sensor.smoke', ackKey(water)]);
    assert.deepEqual(next[ackKey(water)], { since: 1000, at: 9000 });
    assert.deepEqual(Object.keys(withoutAcks(next, ['smoke:binary_sensor.smoke'])), [ackKey(water)]);
    assert.equal(acksText({ 'b:2': { since: 1, at: 1 }, 'a:1': { since: 1, at: 1 } }), acksText({ 'a:1': { since: 1, at: 1 }, 'b:2': { since: 1, at: 1 } }));
});

/** A socket with the one state, and whether a write is allowed. */
function fakeIo(writable: boolean) {
    const store: { val?: unknown } = {};
    let listener: ((id: string, state: { val?: unknown } | null) => void) | null = null;
    const io = {
        conn: {
            getState: (id: string) => Promise.resolve(id === ACK_ID && 'val' in store ? { val: store.val } : null),
            setState: (id: string, state: { val: unknown }) => {
                if (!writable || id !== ACK_ID) {
                    return Promise.reject(new Error('permissionError'));
                }
                store.val = state.val;
                listener?.(id, { val: state.val });
                return Promise.resolve();
            },
            subscribeState: (id: string, cb: typeof listener) => {
                assert.equal(id, ACK_ID);
                listener = cb;
                return Promise.resolve();
            },
        },
    } as unknown as IoBroker;
    return { io, store, push: (val: string) => listener?.(ACK_ID, { val }) };
}

class Memory {
    data = new Map<string, string>();
    getItem(k: string): string | null {
        return this.data.get(k) ?? null;
    }
    setItem(k: string, v: string): void {
        this.data.set(k, v);
    }
}

test('acknowledged on one screen, the state says so for all; another screen sees it', async () => {
    const { io, store, push } = fakeIo(true);
    let told = 0;
    const local = new Memory();
    const acks = new AlertAcks(io, () => ({ [water.entity]: { state: 'on', last_changed: at(1000) } }), () => told++, local);
    await acks.start(Promise.resolve(true));
    await acks.ack(ackKey(water), 1000);
    assert.deepEqual(parseAcks(store.val), { [ackKey(water)]: { since: 1000, at: parseAcks(store.val)[ackKey(water)].at } });
    assert.ok(ackKey(water) in acks.current);
    assert.ok(told > 0);
    // over: released for everyone
    await acks.release([ackKey(water)]);
    assert.deepEqual(parseAcks(store.val), {});
    assert.deepEqual(acks.current, {});
    // another screen acknowledged something: it arrives here
    const before = acks.current;
    push(acksText({ [ackKey(ph)]: { since: 5, at: 6 } }));
    assert.notEqual(acks.current, before);
    assert.deepEqual(Object.keys(acks.current), [ackKey(ph)]);
    // nothing kept locally while the state could be written
    assert.equal(local.getItem(LOCAL_ACKS), '{}');
});

test('a screen that may not write the state keeps its acknowledgement for itself', async () => {
    const { io, store } = fakeIo(false);
    const local = new Memory();
    const acks = new AlertAcks(io, () => ({}), () => {}, local);
    await acks.start(Promise.resolve(true));
    await acks.ack(ackKey(water), 1000);
    assert.equal(store.val, undefined);
    assert.ok(ackKey(water) in acks.current);
    assert.ok(ackKey(water) in parseAcks(local.getItem(LOCAL_ACKS)));
    // and keeps it after a reload of the page
    const again = new AlertAcks(io, () => ({}), () => {}, local);
    assert.ok(ackKey(water) in again.current);
    await again.release([ackKey(water)]);
    assert.deepEqual(parseAcks(local.getItem(LOCAL_ACKS)), {});
});

test('the state is one of the instance and an agent can read what it holds', () => {
    const io = JSON.parse(readFileSync('io-package.json', 'utf8')) as {
        instanceObjects: { _id: string; common: { desc: Record<string, string>; role: string } }[];
    };
    const o = io.instanceObjects.find(x => `home3d.0.${x._id}` === ACK_ID);
    assert.ok(o);
    assert.equal(o.common.role, 'json');
    assert.equal(Object.keys(o.common.desc).length, 11);
});
