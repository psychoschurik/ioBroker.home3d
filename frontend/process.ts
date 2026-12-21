/**
 * The adapter's process (src/main.ts) on an installation from before 0.20.0: the adapter was a page only then
 * (`common.mode: none`, `common.onlyWWW`), and an update keeps `common.mode` of an existing instance (js-controller
 * takes it for a setting of the user), so its process would never start. A page opened by someone who may change the
 * instance turns it into a daemon, once; js-controller starts it as soon as the object changes. Everybody else sees no
 * difference: the page needs no process.
 */
import { NAMESPACE } from './iobroker.js';

export const INSTANCE_ID = `system.adapter.${NAMESPACE}`;

interface Instance {
    type?: string;
    common?: { mode?: string; onlyWWW?: boolean; [key: string]: unknown };
}

/** What this needs of the socket connection. */
export interface ObjectSocket {
    getObject(id: string): Promise<unknown>;
    setObject(id: string, obj: any): Promise<unknown>;
}

/** The instance as a daemon; null when it is one already (or no instance at all). */
export function asDaemon<T extends Instance>(instance: T | null | undefined): T | null {
    if (instance?.type !== 'instance' || !instance.common || instance.common.mode !== 'none') {
        return null;
    }
    return { ...instance, common: { ...instance.common, mode: 'daemon', onlyWWW: false } };
}

/** Whether the instance was changed; false also without the right to (the next administrator's page does it). */
export async function enableProcess(socket: ObjectSocket): Promise<boolean> {
    try {
        const next = asDaemon((await socket.getObject(INSTANCE_ID)) as Instance | null);
        if (!next) {
            return false;
        }
        await socket.setObject(INSTANCE_ID, next);
        return true;
    } catch (e) {
        console.info('[home3d] the process of the adapter is not set up yet: an administrator has to open the page', e);
        return false;
    }
}
