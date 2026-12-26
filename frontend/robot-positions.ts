/**
 * The positions of the robot vacuums whose own map is laid over a plan (#20): the process converts them and writes
 * `home3d.0.robots.<project>.<plan>.<dock>` (vendor-ext/robot-map.ts); here the open project's ones are read and
 * subscribed and given to the 3D view as `hass.home3d_robots` (key `robotKey(plan, dock)`). Without the process
 * there are none, and the robots drive their lanes or follow a datapoint linked by hand.
 *
 * Only these states of the page's own instance are subscribed here (besides the mapped datapoints), one pattern.
 */
import { NAMESPACE, type IoBroker } from './iobroker.js';
import {
    isMapSource,
    mapIndexId,
    mapIndexOf,
    packedMap,
    readMapGrid,
    ROBOTS,
    type MapGrid,
} from './vendor-ext/robot-map.js';

/** Inflates Dreame's package (zlib's deflate format) with the browser's own stream. */
async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class RobotPositions {
    /** The value of each robot's state by its key; a new object on every change (the 3D view compares it). */
    current: Record<string, string> = {};
    private readonly prefix: string;

    constructor(
        private readonly io: IoBroker,
        project: string,
        private readonly changed: () => void,
    ) {
        this.prefix = `${NAMESPACE}.${ROBOTS}.${project}.`;
    }

    async start(): Promise<void> {
        await this.io.conn.subscribeState(`${this.prefix}*`, (id, state) => this.take(id, state?.val));
        const states = (await this.io.conn.getStates(`${this.prefix}*`).catch(() => null)) ?? {};
        for (const [id, state] of Object.entries(states)) {
            this.take(id, (state as { val?: unknown } | null)?.val);
        }
    }

    /**
     * A robot's map for the alignment in the editor (`home3d/robot/map`), read once when asked and never subscribed: it is
     * large and comes every two seconds while the robot cleans. With the map it is on (null: unknown).
     */
    async map(source: unknown): Promise<{ grid: MapGrid; map: number | null } | null> {
        if (!isMapSource(source)) {
            throw new Error(`${String(source)} is not the map of a robot`);
        }
        const state = await this.io.conn.getState(source);
        const packed = packedMap(state?.val);
        const grid = readMapGrid(packed ? await inflate(packed) : state?.val);
        if (!grid) {
            return null;
        }
        const indexId = mapIndexId(source, grid.kind);
        if (!indexId) {
            return { grid, map: grid.map ?? null };
        }
        const index = await this.io.conn.getState(indexId).catch(() => null);
        return { grid, map: mapIndexOf(grid.kind, index?.val) };
    }

    private take(id: string, value: unknown): void {
        if (!id.startsWith(this.prefix)) {
            return;
        }
        const key = id.slice(this.prefix.length);
        const text = typeof value === 'string' ? value : '';
        if ((this.current[key] ?? '') === text) {
            return;
        }
        const next = { ...this.current };
        if (text) {
            next[key] = text;
        } else {
            delete next[key];
        }
        this.current = next;
        this.changed();
    }
}
