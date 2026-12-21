/*!
 * The process of the adapter. The page needs none of it: live values, switching and saving go over the socket of web,
 * and a stopped process changes nothing there. It does what has to work without an open browser: it reads the
 * projects (`home3d.0/<project>/data.json`), follows the contacts and lights of their plans and writes how many are
 * open or on to `home3d.0.counts`, and which notes of the plans are due to `home3d.0.notes`. It never writes to the
 * projects or to other adapters' datapoints.
 */
import * as utils from '@iobroker/adapter-core';
import { setLanguage } from '../frontend/lang.js';
import type { StateObject, StateValue } from '../frontend/model.js';
import { dayOf, untilTomorrow } from '../frontend/vendor-ext/notes.js';
import { countProject, neededIds, readProject, type Project } from './counts.js';
import { NOTES, noteObjects, noteValues } from './notes.js';
import { COUNTS, countObjects, countValues, type ObjectDef } from './objects.js';

const DATA_FILE = 'data.json';
/** `<project>/data.json`; the folder `exports` holds no project (frontend/projects.ts). */
const PROJECT_FILE = /^([a-z0-9][a-z0-9_-]{0,39})\/data\.json$/;
/** The editor saves on every change: read again when it pauses. */
const READ_DELAY = 1000;
/** Several datapoints often change together ("all off"). */
const COUNT_DELAY = 200;
/** The notes are looked at at midnight, and this often: a computer may have slept, its clock may have been set. */
const NOTES_EVERY = 3600_000;
/** What the process keeps: it creates, renames and removes objects only below these. */
const FOLDERS = [COUNTS, NOTES];

class Home3d extends utils.Adapter {
    private projects = new Map<string, Project>();
    /** The objects of the mapped datapoints (their names and roles), read once per datapoint (a missing one again). */
    private mapped = new Map<string, StateObject | null>();
    private values: Record<string, StateValue> = {};
    private subscribed = new Set<string>();
    /** The objects below `counts` and `notes` as written last (ID → JSON), so a save in the editor writes only what is new. */
    private written = new Map<string, string>();
    private readTimer: ioBroker.Timeout | undefined;
    private countTimer: ioBroker.Timeout | undefined;
    private noteTimer: ioBroker.Timeout | undefined;
    /** Reading and counting never overlap. */
    private queue: Promise<void> = Promise.resolve();
    private stopping = false;

    constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({ ...options, name: 'home3d' });
        this.on('ready', () => this.onReady());
        this.on('stateChange', (id, state) => this.onStateChange(id, state));
        this.on('fileChange', (id, file) => this.onFileChange(id, file));
        this.on('unload', callback => this.onUnload(callback));
    }

    private onReady(): void {
        // the names of datapoints without one of their own are taken in the language of the system, as on the page
        setLanguage(this.language);
        this.subscribeForeignFiles(this.namespace, '*').catch((e: Error) =>
            this.log.warn(`Changes of the floor plans are not seen until a restart: ${e.message}`),
        );
        this.enqueue(() => this.readAll());
    }

    private enqueue(job: () => Promise<void>): void {
        this.queue = this.queue.then(async () => {
            if (!this.stopping) {
                await job().catch((e: Error) => this.log.error(e.stack ?? e.message));
            }
        });
    }

    private onFileChange(id: string, file: string): void {
        if (id !== this.namespace || !PROJECT_FILE.test(file)) {
            return;
        }
        this.clearTimeout(this.readTimer);
        this.readTimer = this.setTimeout(() => this.enqueue(() => this.readAll()), READ_DELAY);
    }

    private onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        if (!this.subscribed.has(id)) {
            return;
        }
        if (state) {
            this.values[id] = state;
        } else {
            delete this.values[id];
        }
        this.countTimer ??= this.setTimeout(() => {
            this.countTimer = undefined;
            this.enqueue(() => this.writeCounts());
        }, COUNT_DELAY);
    }

    /** The projects' folders; null when the files cannot be listed (then nothing is known, and nothing is removed). */
    private async projectIds(): Promise<string[] | null> {
        try {
            return (await this.readDirAsync(this.namespace, ''))
                .filter(e => e.isDir && e.file !== 'exports' && PROJECT_FILE.test(`${e.file}/${DATA_FILE}`))
                .map(e => e.file);
        } catch (e) {
            // no files yet: the page writes them on its first start
            if (/not exist|not found|ENOENT/i.test(String(e))) {
                return [];
            }
            this.log.warn(`Cannot list the projects: ${(e as Error).message}`);
            return null;
        }
    }

    private async readAll(): Promise<void> {
        const ids = await this.projectIds();
        if (!ids) {
            return;
        }
        const projects = new Map<string, Project>();
        /** Projects whose file is there but cannot be read: their objects stay. */
        const broken = new Set<string>();
        for (const id of ids) {
            try {
                if (!(await this.fileExistsAsync(this.namespace, `${id}/${DATA_FILE}`))) {
                    continue;
                }
                const { file } = await this.readFileAsync(this.namespace, `${id}/${DATA_FILE}`);
                projects.set(id, readProject(file.toString()));
            } catch (e) {
                broken.add(id);
                this.log.warn(`Project "${id}" cannot be read: ${(e as Error).message}`);
                const before = this.projects.get(id);
                if (before) {
                    projects.set(id, before);
                }
            }
        }
        this.projects = projects;
        await this.follow();
        await this.writeObjects(broken);
        await this.writeCounts();
        await this.writeNotes();
        this.log.debug(`${projects.size} project(s), ${this.subscribed.size} datapoints followed`);
    }

    /** Subscribes the datapoints the counts need, and only them. */
    private async follow(): Promise<void> {
        const needed = new Set<string>();
        for (const project of this.projects.values()) {
            const states = [...new Set(project.mappings.map(m => m.state))].filter(id => !this.mapped.get(id));
            await Promise.all(
                states.map(async id => {
                    const obj = await this.getForeignObjectAsync(id).catch(() => null);
                    this.mapped.set(id, obj ? obj : null);
                }),
            );
            for (const id of neededIds(project, this.objectsOf(project))) {
                needed.add(id);
            }
        }
        const added = [...needed].filter(id => !this.subscribed.has(id));
        const removed = [...this.subscribed].filter(id => !needed.has(id));
        this.subscribed = needed;
        if (removed.length) {
            await this.unsubscribeForeignStatesAsync(removed);
            for (const id of removed) {
                delete this.values[id];
            }
        }
        if (added.length) {
            await this.subscribeForeignStatesAsync(added);
            for (const [id, state] of Object.entries(await this.getForeignStatesAsync(added))) {
                // one that changed meanwhile came with its event
                if (state && !((this.values[id]?.ts ?? 0) > state.ts)) {
                    this.values[id] = state;
                }
            }
        }
    }

    private objectsOf(project: Project): Record<string, StateObject> {
        const out: Record<string, StateObject> = {};
        for (const m of project.mappings) {
            const obj = this.mapped.get(m.state);
            if (obj) {
                out[m.state] = obj;
            }
        }
        return out;
    }

    /** Creates and renames the objects below `counts` and `notes`, removes those of floors and projects that are gone. */
    private async writeObjects(broken: ReadonlySet<string>): Promise<void> {
        const wanted = new Map<string, ObjectDef>([...countObjects(this.projects), ...noteObjects(this.projects)]);
        const prefix = `${this.namespace}.`;
        const existing = Object.keys(await this.getAdapterObjectsAsync())
            .map(id => id.slice(prefix.length))
            .filter(id => FOLDERS.some(f => id === f || id.startsWith(`${f}.`)));
        const there = new Set(existing);
        for (const [id, def] of wanted) {
            const json = JSON.stringify(def);
            if (!there.has(id) || this.written.get(id) !== json) {
                // history settings and the like stay
                await this.extendObjectAsync(id, { ...def, native: {} } as ioBroker.SettableObject);
                this.written.set(id, json);
            }
        }
        for (const id of existing) {
            if (!wanted.has(id) && !broken.has(id.split('.')[1])) {
                await this.delObjectAsync(id);
                this.written.delete(id);
            }
        }
    }

    private async writeCounts(): Promise<void> {
        for (const [id, project] of this.projects) {
            const counts = countProject(project, this.values, this.objectsOf(project));
            for (const [state, value] of countValues(id, project, counts)) {
                await this.setStateChangedAsync(state, value, true);
            }
        }
    }

    /** The notes that are due today; a new day looks again. */
    private async writeNotes(): Promise<void> {
        const now = new Date();
        this.clearTimeout(this.noteTimer);
        this.noteTimer = this.setTimeout(
            () => this.enqueue(() => this.writeNotes()),
            Math.min(NOTES_EVERY, untilTomorrow(now)),
        );
        for (const [id, project] of this.projects) {
            for (const [state, value] of noteValues(id, project, dayOf(now))) {
                await this.setStateChangedAsync(state, value, true);
            }
        }
    }

    private onUnload(callback: () => void): void {
        this.stopping = true;
        this.clearTimeout(this.readTimer);
        this.clearTimeout(this.countTimer);
        this.clearTimeout(this.noteTimer);
        callback();
    }
}

if (require.main !== module) {
    // compact mode: the controller creates the instance
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Home3d(options);
} else {
    (() => new Home3d())();
}
