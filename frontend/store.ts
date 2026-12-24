import { PC_PACK } from './vendor-ext/pc-monitor.js';
import { BAMBU_PACK } from './vendor-ext/bambu-printer.js';
// Plans, history, images and device mappings of 3D Home, kept as files of the instance in the file storage of
// ioBroker (`home3d.0`). Runs in the browser; the web adapter only transports the socket commands.
import type {
    Building,
    Plan,
    Snapshot,
    StorageData,
    LegacyStorageData,
    IoAccess,
    FileAccess,
    Mapping,
    ModelEntry,
    ProtocolMessage,
    ProtocolRecord,
    StateObject,
} from './model.js';
import { validateMappings, discover, execute, nameOf, hash } from './entities.js';
import { mediaBases, mediaCandidates } from './media.js';
import { readViewDefaults } from './vendor-ext/view-defaults.js';
import { lightBases, lightCandidates } from './device-kinds.js';
import {
    freeEntityId,
    plainMapping,
    projectFile,
    readModels,
    readProject,
    renamed,
    strings,
    usedBy,
    type ProjectModel,
} from './project.js';
import { t } from './lang.js';
import { MODEL_EXTS, MODEL_MAX_BYTES, modelSize, type ModelInfo } from './vendor-ext/model-files.js';
import { WALL_PICTURE_PACK } from './vendor-ext/wall-picture.js';
import { furniturePacks } from './furniture-packs.js';
import {
    cleanRecipe,
    freeKitId,
    KIT_MAX,
    kitPack,
    kitType,
    readKit,
    sameRecipe,
    type KitRecipe,
} from './vendor-ext/kit-data.js';
import { dayOf, NOTE_TYPE, noteDone, type NoteData } from './vendor-ext/notes.js';

declare const __HOME3D_VERSION__: string | undefined;
const version = typeof __HOME3D_VERSION__ === 'string' ? __HOME3D_VERSION__ : 'dev';

export const DATA_FILE = 'data.json';
/** An adapter instance such as `recorder.0`. */
const INSTANCE = /^[a-z0-9][a-z0-9_-]*\.\d+$/;
/** Minutes without an update after which a device counts as unreachable (1 min … 1 week); null: not set or invalid. */
export function staleMinutes(v: unknown): number | null {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 10080 ? Math.round(n) : null;
}
/** Automatic restore points kept per plan; named plan versions at most; seconds between two automatic points. */
export const AUTO_POINTS = 30;
export const NAMED_POINTS = 50;
export const POINT_GAP = 600;
/** A plan version's name as it is stored: trimmed, spaces folded, at most 60 characters; null for none. */
export function versionName(v: unknown): string | null {
    return typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, 60) : null;
}
/** Of a list of restore points (newest first) the ones to keep: every named one, the newest automatic ones. */
export function prunePoints(list: Snapshot[]): { keep: Snapshot[]; dropped: Snapshot[] } {
    const keep: Snapshot[] = [];
    const dropped: Snapshot[] = [];
    let auto = 0;
    for (const s of list) {
        if (s.name || ++auto <= AUTO_POINTS) {
            keep.push(s);
        } else {
            dropped.push(s);
        }
    }
    return { keep, dropped };
}
/** The list of a plan's restore points, or the file of one point's plan. */
function historyFile(plan: string, point?: string): string {
    return point ? `history/${fileKey(plan)}.${fileKey(point)}.json` : `history/${fileKey(plan)}.json`;
}
/** A project's name as it is stored: trimmed, at most 80 characters; null for none. */
export function projectName(v: unknown): string | null {
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null;
}
const MUTATING = new Set([
    'iobroker/project/name',
    'iobroker/mappings/set',
    'iobroker/position/set',
    'iobroker/timetravel/set',
    'iobroker/health/set',
    'building/save',
    'note/done',
    'plans/create',
    'plans/update',
    'plans/delete',
    'plans/restore',
    'plans/order',
    'plans/locate',
    'image/set',
    'history/snapshot',
    'history/restore',
    'history/rename',
    'history/delete',
    'backup/import',
    'project/import',
    'model/set',
    'model/prune',
    'kit/save',
    'kit/delete',
    'view/defaults/save',
]);
/** The names of the builder's kinds, for a piece without a name of its own. */
const KIT_NAMES = {
    cabinet: 'kit_cabinet',
    kitchen: 'kit_kitchen',
    shelf: 'kit_shelf',
    table: 'kit_table',
    lamp: 'kit_lamp',
    device: 'kit_device',
} as const;
const IMAGE_TYPES: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

/** UUID without `crypto.randomUUID`, which browsers offer only on https or localhost. */
export function uuid(): string {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** A file name for any ID: safe IDs stay readable, others become hex. */
export function fileKey(id: string): string {
    return /^[A-Za-z0-9_-]{1,80}$/.test(id)
        ? id
        : `x${[...new TextEncoder().encode(id)]
              .map(x => x.toString(16).padStart(2, '0'))
              .join('')
              .slice(0, 160)}`;
}
function base64ToBytes(base64: string): Uint8Array {
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
        bytes[i] = raw.charCodeAt(i);
    }
    return bytes;
}
export const empty = (): Building => ({
    version: 1,
    floors: [],
    settings: {
        wall_exterior: 0.24,
        wall_interior: 0.12,
        grid: 0.05,
        north: 0,
        roof: { type: 'none', pitch: 35, overhang: 0.4 },
    },
    energy: {},
    presence: [],
});
const plan = (building: Building = empty(), name: string | null = null): Plan => ({
    id: uuid(),
    name,
    icon: null,
    site: null,
    created: Date.now() / 1000,
    revision: 0,
    building,
});
const initial = (): StorageData => ({
    version: 2,
    plans: { main: { ...plan(), id: 'main' } },
    images: {},
    mappings: [],
    locate_plan: 'main',
});
function error(code: string, message: string): never {
    throw Object.assign(new Error(message), { code });
}
export function checkBuilding(b: ProtocolRecord): Building {
    if (!b || b.version !== 1 || !Array.isArray(b.floors) || !b.settings || !Array.isArray(b.presence)) {
        error('invalid_building', t('bad_plan'));
    }
    for (const f of b.floors) {
        if (!f || typeof f.id !== 'string' || !Array.isArray(f.rooms) || !Array.isArray(f.furniture)) {
            error('invalid_building', t('bad_floor'));
        }
    }
    return structuredClone(b) as Building;
}
/** All datapoints a mapping reads or writes. */
export function mappedIds(mappings: Mapping[]): string[] {
    const ids = new Set<string>();
    for (const m of mappings) {
        if (m.state) {
            ids.add(m.state);
        }
        if (typeof m.when?.id === 'string') {
            ids.add(m.when.id);
        }
        for (const value of Object.values(m.attributes || {})) {
            // a list of bindings: the red, green and blue of a light
            for (const b of Array.isArray(value) ? value : [value]) {
                if (b && typeof b === 'object' && typeof b.id === 'string') {
                    ids.add(b.id);
                }
            }
        }
        for (const rules of Object.values(m.actions || {})) {
            for (const r of Array.isArray(rules) ? rules : []) {
                if (typeof r?.id === 'string') {
                    ids.add(r.id);
                }
            }
        }
    }
    return [...ids];
}

/** A plan without its building, as the plan list shows it */
export type PlanInfo = Omit<Plan, 'building'> & { floors: number; rooms: number; furniture: number };
export interface PlanList {
    plans: PlanInfo[];
    trash: PlanInfo[];
    locate_plan: string;
}
export type StoreListener = (type: string, payload: unknown) => void;

export class Store {
    io: IoAccess;
    files: FileAccess;
    data: StorageData = initial();
    /** The user may not write the files of the project: every change is refused, nothing is written. */
    readOnly = false;
    private legacy?: () => Promise<string | null | undefined>;
    private tail: Promise<unknown> = Promise.resolve();
    private listeners = new Set<StoreListener>();
    private pending: [string, unknown][] | null = null;
    /** When each plan's newest restore point was made, as far as this page knows (seconds). */
    private lastPoint = new Map<string, number>();

    /** `legacy` reads the content of the state `3d-home.0.storage` of 0.4.0 once, for the migration. */
    constructor(io: IoAccess, files: FileAccess, legacy?: () => Promise<string | null | undefined>) {
        this.io = io;
        this.files = files;
        this.legacy = legacy;
    }
    onEvent(fn: StoreListener): () => void {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }
    private emit(type: string, payload: unknown): void {
        if (this.pending) {
            this.pending.push([type, payload]);
        } else {
            for (const fn of this.listeners) {
                fn(type, payload);
            }
        }
    }
    private serialize<T>(job: () => Promise<T>): Promise<T> {
        const task = this.tail.then(job);
        this.tail = task.catch(() => {});
        return task;
    }
    private async read(): Promise<StorageData | null> {
        const text = await this.files.readText(DATA_FILE);
        if (!text) {
            return null;
        }
        const d = JSON.parse(text);
        if (!d?.plans?.main) {
            error('bad_data', t('file_broken', { file: DATA_FILE }));
        }
        return {
            version: 2,
            ...(projectName(d.name) ? { name: projectName(d.name) } : {}),
            plans: d.plans,
            images: d.images || {},
            mappings: Array.isArray(d.mappings) ? d.mappings : [],
            locate_plan: d.locate_plan || 'main',
            ...(typeof d.position_id === 'string' && d.position_id ? { position_id: d.position_id } : {}),
            ...(typeof d.timetravel_instance === 'string' && INSTANCE.test(d.timetravel_instance)
                ? { timetravel_instance: d.timetravel_instance }
                : {}),
            ...(staleMinutes(d.health_stale_min) ? { health_stale_min: staleMinutes(d.health_stale_min) } : {}),
            ...(d.models && typeof d.models === 'object' && !Array.isArray(d.models) ? { models: d.models } : {}),
            ...(Object.keys(readKit(d.kit)).length ? { kit: readKit(d.kit) } : {}),
            ...(readViewDefaults(d.view_defaults) ? { view_defaults: readViewDefaults(d.view_defaults) } : {}),
        };
    }
    private async persist(): Promise<void> {
        await this.files.writeText(DATA_FILE, JSON.stringify(this.data));
    }
    /**
     * Loads `data.json`; on the first start it takes over the storage state of 0.4.0, if there is one. `create` false:
     * a missing file is an error (a project that is not there, e.g. a link to a deleted one), nothing is written.
     */
    load(create = true): Promise<void> {
        return this.serialize(async () => {
            const stored = await this.read();
            if (stored) {
                this.data = stored;
                return;
            }
            if (!create) {
                error('not_found', t('project_missing'));
            }
            if (this.readOnly) {
                // nothing to show yet, and nothing may be written
                this.data = initial();
                return;
            }
            const old = this.legacy ? await this.legacy().catch(() => null) : null;
            this.data = initial();
            if (old) {
                await this.migrate(JSON.parse(old) as LegacyStorageData);
            }
            await this.persist();
        });
    }
    private async migrate(old: LegacyStorageData): Promise<void> {
        if (!old?.plans?.main) {
            return;
        }
        for (const [id, p] of Object.entries(old.plans)) {
            const { snapshots, ...rest } = p;
            this.data.plans[id] = rest;
            if (snapshots?.length) {
                await this.writeHistory(id, snapshots);
            }
        }
        this.data.mappings = old.mappings || [];
        this.data.locate_plan = old.locate_plan || 'main';
        for (const [id, url] of Object.entries(old.images || {})) {
            await this.writeImage(id, url).catch(() => {});
        }
    }
    /** Takes over changes that another browser saved, and reports them like own changes. */
    sync(): Promise<void> {
        return this.serialize(() => this.reload());
    }
    private async reload(): Promise<void> {
        const next = await this.read();
        if (!next) {
            return;
        }
        const before = this.data;
        // The revision is reported by building/subscribe; the plan list only changes with names, order or trash.
        const listKey = (): string => JSON.stringify(this.list(), (k, v) => (k === 'revision' ? undefined : v));
        const listBefore = listKey();
        this.data = next;
        for (const [id, p] of Object.entries(next.plans)) {
            if (before.plans[id]?.revision !== p.revision) {
                this.emit('home3d/building/subscribe', {
                    plan: id,
                    revision: p.revision,
                });
            }
        }
        if (listKey() !== listBefore) {
            this.emit('home3d/plans/subscribe', this.list());
        }
        if (JSON.stringify(before.mappings) !== JSON.stringify(next.mappings)) {
            this.emit('iobroker/mappings', next.mappings);
        }
        if ((before.name ?? null) !== (next.name ?? null)) {
            this.emit('iobroker/project', { name: next.name ?? null });
        }
    }
    list(): PlanList {
        const entries = Object.values(this.data.plans).map(p => ({
            ...(({ building, ...metadata }) => metadata)(p),
            floors: p.building.floors.length,
            rooms: p.building.floors.reduce((n, f) => n + f.rooms.length, 0),
            furniture: p.building.floors.reduce((n, f) => n + f.furniture.length, 0),
        }));
        return {
            plans: entries.filter(p => !p.deleted_at),
            trash: entries.filter(p => p.deleted_at),
            locate_plan: this.data.locate_plan,
        };
    }
    async areas(): Promise<Record<string, { area_id: string; name: string }>> {
        const rooms = await this.io.rooms();
        return Object.fromEntries(Object.values(rooms).map(r => [r._id, { area_id: r._id, name: nameOf(r) }]));
    }
    /**
     * The entity registry of the 3D view. `devices` (mapped datapoint → its ioBroker device) gives `iobroker_device`:
     * the 3D view finds a camera's detection sensors and a car's datapoints beside it. Not `device_id`: that would also
     * fold the entities of a device into one in the lists and judge room sensors by their device.
     */
    entities(
        devices?: ReadonlyMap<string, string>,
    ): Record<string, { entity_id: string; area_id: string | null; name?: string; iobroker_device?: string }> {
        return Object.fromEntries(
            this.data.mappings.map(m => {
                const device = devices?.get(m.state);
                return [
                    m.entity_id,
                    {
                        entity_id: m.entity_id,
                        area_id: m.area_id || null,
                        name: m.name,
                        ...(device ? { iobroker_device: device } : {}),
                    },
                ];
            }),
        );
    }
    /** A plan's restore points, newest first. */
    private async readHistory(plan: string): Promise<Snapshot[]> {
        const text = await this.files.readText(historyFile(plan));
        const list: unknown = text ? JSON.parse(text) : [];
        return Array.isArray(list) ? (list as Snapshot[]) : [];
    }
    /**
     * Writes the list; a point that still carries its plan (written before 0.20.0) gets a file of its own first. The
     * files of the points in `dropped` are removed after.
     */
    private async writeHistory(plan: string, snapshots: Snapshot[], dropped: Snapshot[] = []): Promise<void> {
        const list: Snapshot[] = [];
        for (const s of snapshots) {
            const { building, ...entry } = s;
            if (building) {
                await this.files.writeText(historyFile(plan, s.id), JSON.stringify(building));
            }
            list.push(entry);
        }
        await this.files.writeText(historyFile(plan), JSON.stringify(list));
        for (const s of dropped) {
            await this.files.remove(historyFile(plan, s.id)).catch(() => {});
        }
    }
    /** The plan of a restore point. */
    private async pointBuilding(plan: string, s: Snapshot): Promise<Building> {
        if (s.building) {
            return s.building;
        }
        const text = await this.files.readText(historyFile(plan, s.id));
        if (!text) {
            error('not_found', t('version_missing'));
        }
        return JSON.parse(text) as Building;
    }
    /**
     * Keeps a plan as it is now as a restore point, with a name as a plan version. Of the automatic points the newest
     * `AUTO_POINTS` stay; a name more than `NAMED_POINTS` is refused, those are deleted only by hand.
     */
    private async addPoint(plan: string, target: Plan, name: string | null): Promise<Snapshot> {
        const list = await this.readHistory(plan);
        if (name && list.filter(s => s.name).length >= NAMED_POINTS) {
            error('too_many', t('version_limit', { max: NAMED_POINTS }));
        }
        const b = target.building;
        const point: Snapshot = {
            id: uuid(),
            revision: target.revision,
            saved_at: Date.now() / 1000,
            floors: b.floors.length,
            rooms: b.floors.reduce((n, f) => n + f.rooms.length, 0),
            furniture: b.floors.reduce((n, f) => n + f.furniture.length, 0),
            ...(name ? { name } : {}),
        };
        // the plan first: a point in the list always has its file
        await this.files.writeText(historyFile(plan, point.id), JSON.stringify(b));
        const { keep, dropped } = prunePoints([point, ...list]);
        await this.writeHistory(plan, keep, dropped);
        this.lastPoint.set(plan, point.saved_at);
        return point;
    }
    /**
     * Before a plan is changed: the state before becomes a restore point, while editing at most one per
     * `POINT_GAP`; `force` (a restore, an import) always, unless the newest point is this very state.
     */
    private async autoPoint(plan: string, target: Plan, force = false): Promise<void> {
        if (!target.building.floors.length) {
            return;
        }
        const now = Date.now() / 1000;
        const last = this.lastPoint.get(plan);
        if (!force && last !== undefined && now - last < POINT_GAP) {
            return;
        }
        const newest = (await this.readHistory(plan))[0];
        this.lastPoint.set(plan, newest?.saved_at ?? 0);
        if (newest && newest.revision === target.revision) {
            return;
        }
        if (!force && newest && now - newest.saved_at < POINT_GAP) {
            return;
        }
        await this.addPoint(plan, target, null);
    }
    private async writeImage(id: string, url: unknown): Promise<void> {
        const match = typeof url === 'string' ? /^data:(image\/(?:png|jpeg|webp|gif));base64,(.*)$/s.exec(url) : null;
        if (typeof id !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(id) || !match) {
            error('invalid_image', t('image_type'));
        }
        const name = `images/${fileKey(id)}.${IMAGE_TYPES[match[1]]}`;
        await this.files.writeBinary(name, base64ToBytes(match[2]));
        const previous = this.data.images[id];
        this.data.images[id] = name;
        if (previous && previous !== name) {
            await this.files.remove(previous).catch(() => {});
        }
    }
    private async readImage(id: string): Promise<string> {
        if (!Object.hasOwn(this.data.images, id)) {
            error('not_found', t('image_missing'));
        }
        const url = await this.files.readDataUrl(this.data.images[id]);
        if (!url) {
            error('not_found', t('image_missing'));
        }
        return url;
    }
    /** The models of own 3D objects that a plan places (also one in the trash: it may come back). */
    private modelsUsed(): Set<string> {
        const used = new Set<string>();
        const models = this.data.models ?? {};
        for (const p of Object.values(this.data.plans)) {
            for (const s of strings(p.building)) {
                if (Object.hasOwn(models, s)) {
                    used.add(s);
                }
            }
        }
        return used;
    }
    /** Stores a model file; `id` null: a new ID. Returns the ID. */
    private async writeModel(
        id: string | null,
        model: { name?: unknown; ext?: unknown; data?: unknown; size?: unknown; tris?: unknown },
    ): Promise<string> {
        const ext = (typeof model.ext === 'string' ? model.ext.toLowerCase() : '') as ModelEntry['ext'];
        if (!(MODEL_EXTS as readonly string[]).includes(ext) || typeof model.data !== 'string') {
            error('invalid_model', t('model_type'));
        }
        const bytes = base64ToBytes(model.data.replace(/^data:[^,]*,/, ''));
        if (!bytes.length || bytes.length > MODEL_MAX_BYTES) {
            error('invalid_model', t('model_big', { mb: MODEL_MAX_BYTES / 1024 / 1024 }));
        }
        const key = id ?? `model_${uuid()}`;
        const file = `models/${fileKey(key)}.${ext}`;
        await this.files.writeBinary(file, bytes);
        this.data.models = {
            ...(this.data.models ?? {}),
            [key]: {
                file,
                name: typeof model.name === 'string' && model.name.trim() ? model.name.trim().slice(0, 80) : key,
                ext,
                bytes: bytes.length,
                tris:
                    typeof model.tris === 'number' && Number.isInteger(model.tris) && model.tris >= 0 ? model.tris : 0,
                size: modelSize(model.size) ?? [1, 1, 1],
            },
        };
        return key;
    }
    /** The models of a project or backup that are not here yet (an ID is random: the same ID is the same model). */
    private async importModels(models: Record<string, ProjectModel>): Promise<{ id: string; reason: string }[]> {
        const failed: { id: string; reason: string }[] = [];
        for (const [id, m] of Object.entries(models)) {
            if (Object.hasOwn(this.data.models ?? {}, id)) {
                continue;
            }
            try {
                await this.writeModel(id, m);
            } catch (e) {
                failed.push({ id, reason: (e as Error).message });
            }
        }
        return failed;
    }
    /** Models with their files, for a project or backup file. */
    private async exportModels(ids: string[]): Promise<Record<string, ProjectModel>> {
        const out: Record<string, ProjectModel> = {};
        for (const id of ids) {
            const entry = this.data.models?.[id];
            const data = entry ? await this.files.readDataUrl(entry.file).catch(() => null) : null;
            if (entry && data) {
                const { file, ...rest } = entry;
                out[id] = { ...rest, data };
            }
        }
        return out;
    }
    /**
     * Mappings from a file (backup, project) that work on this system: the others name datapoints that are missing
     * here or are not writable, and are left out with the reason.
     */
    private async importable(
        list: unknown,
    ): Promise<{ ok: Mapping[]; skipped: { entity_id: string; reason: string }[] }> {
        const candidates = (Array.isArray(list) ? list : []).filter(
            (m): m is Mapping => !!m && typeof m === 'object' && typeof m.entity_id === 'string',
        );
        const objects = await this.io.getObjects(mappedIds(candidates));
        const ok: Mapping[] = [];
        const skipped: { entity_id: string; reason: string }[] = [];
        const seen = new Set<string>();
        for (const m of candidates) {
            const plain = plainMapping(m);
            try {
                if (seen.has(plain.entity_id)) {
                    error('duplicate', 'Doppelte entity_id.');
                }
                validateMappings([plain], objects);
                seen.add(plain.entity_id);
                ok.push(plain);
            } catch (e) {
                skipped.push({ entity_id: plain.entity_id, reason: (e as Error).message });
            }
        }
        return { ok, skipped };
    }
    /** One request of the 3D frontend. Changes are serialized; a failed save restores the previous data. */
    call(m: ProtocolMessage): Promise<any> {
        return this.serialize(async () => {
            if (m && MUTATING.has(String(m.type).replace(/^home3d\//, ''))) {
                if (this.readOnly) {
                    error('read_only', t('read_only'));
                }
                await this.reload();
            }
            const before = structuredClone(this.data);
            this.pending = [];
            try {
                const result = await this.handle(m);
                const events = this.pending;
                this.pending = null;
                for (const [type, payload] of events) {
                    this.emit(type, payload);
                }
                return result;
            } catch (e) {
                this.pending = null;
                this.data = before;
                throw e;
            }
        });
    }
    private async handle(m: ProtocolMessage): Promise<any> {
        if (!m || typeof m.type !== 'string') {
            error('bad_request', 'type fehlt.');
        }
        const type = m.type.replace(/^home3d\//, ''),
            id = m.plan || 'main';
        const p = Object.hasOwn(this.data.plans, id) ? this.data.plans[id] : undefined;
        const save = async <T>(result: T): Promise<T> => {
            await this.persist();
            return result;
        };
        const active = (): Plan => {
            if (!p || p.deleted_at) {
                error('not_found', t('plan_missing'));
            }
            return p;
        };
        const changed = (target: Plan): void => {
            target.revision++;
            this.emit('home3d/building/subscribe', {
                plan: target.id,
                revision: target.revision,
            });
        };
        const plansChanged = (): void => this.emit('home3d/plans/subscribe', this.list());
        switch (type) {
            case 'iobroker/project/name':
                this.data.name = projectName(m.name);
                this.emit('iobroker/project', { name: this.data.name });
                return save({ name: this.data.name });
            case 'iobroker/mappings/get':
                return this.data.mappings;
            case 'iobroker/discover': {
                const objects = await this.io.stateObjects();
                const rooms = await this.io.rooms();
                // media players and lights first, as one device each with all their parts and actions; their channels
                // and devices only for the names
                const players = mediaBases(objects);
                const bases = [...new Set([...players, ...lightBases(objects)])].slice(0, 800);
                const devices = bases.length ? await this.io.getObjects(bases) : {};
                return [
                    ...mediaCandidates(objects, rooms, devices, base => `media_player.${hash(base)}`, nameOf),
                    ...lightCandidates(
                        objects,
                        rooms,
                        devices,
                        base => `light.${hash(base)}`,
                        nameOf,
                        new Set(players),
                    ),
                    ...discover(objects, rooms),
                ];
            }
            case 'iobroker/folders': {
                // the names of the devices, channels and folders for the device tree ("Plug Wohnzimmer" over
                // zigbee.0.000d6f0014bb5e33), their kind and icon, by id; without a name of their own they show their
                // id. An adapter and its instances (zigbee, zigbee.0) show the instance's icon, as the object browser.
                const objects = (await this.io.folderObjects?.()) ?? {};
                const out: Record<string, { name: string; type: string; icon?: string }> = {};
                const iconOf = (o: StateObject): string | undefined => {
                    const icon = o.common?.icon;
                    return typeof icon === 'string' && icon.trim() ? icon.trim() : undefined;
                };
                for (const [id, o] of Object.entries(objects)) {
                    const instance = /^system\.adapter\.([a-z0-9_-]+)\.(\d+)$/i.exec(id);
                    const icon = o ? iconOf(o) : undefined;
                    if (instance && icon) {
                        out[`${instance[1]}.${instance[2]}`] ??= { name: '', type: 'instance', icon };
                        out[instance[1]] ??= { name: '', type: 'adapter', icon };
                    }
                }
                for (const [id, o] of Object.entries(objects)) {
                    if (!o || typeof o.type !== 'string' || id.startsWith('system.')) {
                        continue;
                    }
                    const name = nameOf({ common: o.common }).trim();
                    const icon = iconOf(o) ?? out[id]?.icon;
                    out[id] = {
                        name: name === id || name === id.split('.').pop() ? '' : name,
                        type: o.type,
                        ...(icon ? { icon } : {}),
                    };
                }
                return out;
            }
            case 'iobroker/mappings/set': {
                const ids = Array.isArray(m.mappings) ? mappedIds(m.mappings as Mapping[]) : [];
                // what is already stored was checked when it was mapped: a datapoint gone since does not block
                this.data.mappings = validateMappings(m.mappings, await this.io.getObjects(ids), {
                    read: new Set(mappedIds(this.data.mappings)),
                    write: new Set(
                        this.data.mappings.flatMap(x =>
                            Object.values(x.actions || {}).flatMap(rules =>
                                (Array.isArray(rules) ? rules : []).map(r => r?.id),
                            ),
                        ),
                    ),
                });
                this.emit('iobroker/mappings', this.data.mappings);
                return save({ saved: this.data.mappings.length });
            }
            case 'iobroker/position/set':
                this.data.position_id = typeof m.id === 'string' && m.id ? m.id : null;
                return save({});
            case 'iobroker/timetravel/set':
                if (m.instance != null && !(typeof m.instance === 'string' && INSTANCE.test(m.instance))) {
                    error('invalid_instance', t('bad_instance'));
                }
                this.data.timetravel_instance = m.instance || null;
                return save({});
            case 'iobroker/health/set':
                if (m.minutes != null && m.minutes !== '' && !staleMinutes(m.minutes)) {
                    error('invalid_minutes', t('bad_minutes'));
                }
                this.data.health_stale_min = staleMinutes(m.minutes);
                return save({});
            case 'iobroker/service':
                return execute(this.data.mappings, m.domain, m.service, m.data || {}, this.io);
            case 'building/get': {
                const target = active();
                return {
                    building: target.building,
                    revision: target.revision,
                    plan: target.id,
                    version,
                };
            }
            case 'building/save': {
                const target = active();
                if (m.base_revision !== undefined && m.base_revision !== target.revision) {
                    error('stale_plan', t('stale'));
                }
                const building = checkBuilding(m.building);
                // the state before, while editing at most every 10 minutes; a failed point does not stop the save
                await this.autoPoint(id, target).catch(() => {});
                target.building = building;
                changed(target);
                return save({ revision: target.revision });
            }
            case 'note/done': {
                // "Erledigt" at a note: only this note changes, whatever else the plan became meanwhile
                const target = active();
                const item = target.building.floors
                    .flatMap(f => f.furniture)
                    .find(f => f.id === m.note && f.type === NOTE_TYPE);
                if (!item) {
                    error('not_found', t('note_missing'));
                }
                const note = noteDone(item.note as NoteData | null, dayOf(new Date()));
                item.note = note;
                changed(target);
                return save({ due: note.due ?? null });
            }
            case 'plans/list':
                return this.list();
            case 'plans/create': {
                if (m.copy_of && !Object.hasOwn(this.data.plans, m.copy_of)) {
                    error('not_found', 'Kopiervorlage fehlt.');
                }
                const n = plan(
                    checkBuilding(m.building || (m.copy_of ? this.data.plans[m.copy_of].building : empty())),
                    String(m.name || 'Neuer Grundriss'),
                );
                n.icon = m.icon || null;
                this.data.plans[n.id] = n;
                plansChanged();
                return save({ plan: n.id });
            }
            case 'plans/update': {
                const target = active();
                for (const k of ['name', 'icon', 'site'] as const) {
                    if (Object.hasOwn(m, k)) {
                        target[k] = m[k];
                    }
                }
                plansChanged();
                return save({});
            }
            case 'plans/delete': {
                const target = active();
                if (id === 'main') {
                    error('main_plan', t('main_plan_stays'));
                }
                target.deleted_at = Date.now() / 1000;
                plansChanged();
                return save({});
            }
            case 'plans/restore':
                if (!p) {
                    error('not_found', 'Grundriss fehlt.');
                }
                delete p.deleted_at;
                plansChanged();
                return save({});
            case 'plans/order': {
                if (!Array.isArray(m.plans) || m.plans.some(k => !Object.hasOwn(this.data.plans, k))) {
                    error('bad_request', t('bad_order'));
                }
                this.data.plans = Object.fromEntries(
                    [...new Set([...m.plans, ...Object.keys(this.data.plans)])].map(k => [k, this.data.plans[k]]),
                );
                plansChanged();
                return save({});
            }
            case 'plans/locate':
                active();
                this.data.locate_plan = id;
                return save({});
            case 'image/set':
                await this.writeImage(m.image_id, m.data);
                return save({});
            case 'image/get':
                return { data: await this.readImage(m.image_id) };
            case 'model/list': {
                const used = this.modelsUsed();
                const models: ModelInfo[] = Object.entries(this.data.models ?? {}).map(([key, e]) => ({
                    id: key,
                    name: e.name,
                    ext: e.ext,
                    bytes: e.bytes,
                    tris: e.tris,
                    size: e.size,
                    used: used.has(key),
                }));
                return { models: models.sort((a, b) => a.name.localeCompare(b.name)) };
            }
            case 'model/get': {
                const models = this.data.models ?? {};
                const entry =
                    typeof m.model_id === 'string' && Object.hasOwn(models, m.model_id)
                        ? models[m.model_id]
                        : undefined;
                const data = entry ? await this.files.readDataUrl(entry.file) : null;
                if (!entry || !data) {
                    error('not_found', t('model_missing'));
                }
                return { data, ext: entry.ext };
            }
            case 'model/set': {
                const key = await this.writeModel(null, {
                    name: m.name,
                    ext: m.ext,
                    data: m.data,
                    size: m.size,
                    tris: m.tris,
                });
                return save({ model_id: key, ...this.data.models![key] });
            }
            case 'model/prune': {
                const used = this.modelsUsed();
                const removed: string[] = [];
                for (const [key, e] of Object.entries(this.data.models ?? {})) {
                    if (!used.has(key)) {
                        await this.files.remove(e.file).catch(() => {});
                        delete this.data.models![key];
                        removed.push(key);
                    }
                }
                return save({ removed });
            }
            case 'history/list':
                active();
                return {
                    snapshots: (await this.readHistory(id)).map(({ building, ...s }) => s),
                    auto: AUTO_POINTS,
                    named: NAMED_POINTS,
                };
            case 'history/get': {
                active();
                const s = (await this.readHistory(id)).find(s => s.id === m.snapshot_id);
                if (!s) {
                    error('not_found', t('version_missing'));
                }
                return { building: await this.pointBuilding(id, s) };
            }
            case 'history/snapshot': {
                const point = await this.addPoint(id, active(), versionName(m.name));
                return { id: point.id };
            }
            case 'history/rename': {
                // a name keeps a restore point as a plan version; without one it is an automatic point again
                active();
                const list = await this.readHistory(id);
                const s = list.find(s => s.id === m.snapshot_id);
                if (!s) {
                    error('not_found', t('version_missing'));
                }
                const name = versionName(m.name);
                if (name && !s.name && list.filter(x => x.name).length >= NAMED_POINTS) {
                    error('too_many', t('version_limit', { max: NAMED_POINTS }));
                }
                if (name) {
                    s.name = name;
                } else {
                    delete s.name;
                }
                const { keep, dropped } = prunePoints(list);
                await this.writeHistory(id, keep, dropped);
                return { name };
            }
            case 'history/delete': {
                active();
                const list = await this.readHistory(id);
                const s = list.find(s => s.id === m.snapshot_id);
                if (!s) {
                    error('not_found', t('version_missing'));
                }
                await this.writeHistory(
                    id,
                    list.filter(x => x !== s),
                    [s],
                );
                return {};
            }
            case 'history/restore': {
                const target = active();
                const s = (await this.readHistory(id)).find(s => s.id === m.snapshot_id);
                if (!s) {
                    error('not_found', t('version_missing'));
                }
                const building = structuredClone(await this.pointBuilding(id, s));
                // the state before stays as a restore point
                await this.autoPoint(id, target, true);
                target.building = building;
                changed(target);
                return save({ revision: target.revision });
            }
            case 'backup/export': {
                const images: Record<string, string> = {};
                for (const key of Object.keys(this.data.images)) {
                    images[key] = await this.readImage(key).catch(() => '');
                }
                const main = this.data.plans.main;
                return {
                    format: 'home3d-backup',
                    version: 2,
                    building: main.building,
                    main: { name: main.name, icon: main.icon, site: main.site },
                    plans: Object.values(this.data.plans).filter(p => p.id !== 'main' && !p.deleted_at),
                    packs: [],
                    images,
                    // the datapoints of the devices (not part of the backup format of the 3D frontend)
                    mappings: this.data.mappings.map(plainMapping),
                    // the files of own 3D objects
                    models: await this.exportModels(Object.keys(this.data.models ?? {})),
                    // the own furniture of the builder
                    kit: this.data.kit ?? {},
                    // the project: its name and the house settings of ioBroker (taken over when imported as a project)
                    name: this.data.name ?? null,
                    settings: {
                        position_id: this.data.position_id ?? null,
                        timetravel_instance: this.data.timetravel_instance ?? null,
                        health_stale_min: this.data.health_stale_min ?? null,
                        view_defaults: this.data.view_defaults ?? null,
                    },
                };
            }
            case 'backup/import': {
                const main = this.data.plans.main;
                // the plans as they were stay as restore points
                for (const [key, plan] of Object.entries(this.data.plans)) {
                    if ((key === 'main' || m.plans) && !plan.deleted_at) {
                        await this.autoPoint(key, plan, true);
                    }
                }
                main.building = checkBuilding(m.building);
                if (m.main) {
                    for (const k of ['name', 'icon', 'site'] as const) {
                        main[k] = m.main[k] ?? null;
                    }
                }
                if (m.plans) {
                    const next: Record<string, Plan> = { main };
                    for (const entry of m.plans) {
                        if (
                            !entry.id ||
                            ['main', '__proto__', 'constructor', 'prototype'].includes(entry.id) ||
                            Object.hasOwn(next, entry.id)
                        ) {
                            error('invalid_backup', t('bad_plan_id'));
                        }
                        next[entry.id] = {
                            ...plan(checkBuilding(entry.building), entry.name),
                            id: entry.id,
                            icon: entry.icon || null,
                            site: entry.site || null,
                        };
                    }
                    this.data.plans = next;
                }
                for (const [key, url] of Object.entries(m.images || {})) {
                    if (url) {
                        await this.writeImage(key, url);
                    }
                }
                const modelsFailed = await this.importModels(readModels(m.models));
                // the backup's own furniture replaces pieces of the same ID, the others stay
                const kit = readKit(m.kit);
                if (Object.keys(kit).length) {
                    this.data.kit = { ...this.data.kit, ...kit };
                }
                // the house settings, only when asked (a project's import; the editor's restore keeps the current ones)
                const settings = m.settings;
                if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
                    const s = settings as ProtocolRecord;
                    this.data.position_id = typeof s.position_id === 'string' && s.position_id ? s.position_id : null;
                    this.data.timetravel_instance =
                        typeof s.timetravel_instance === 'string' && INSTANCE.test(s.timetravel_instance)
                            ? s.timetravel_instance
                            : null;
                    this.data.health_stale_min = staleMinutes(s.health_stale_min);
                    const view = readViewDefaults(s.view_defaults);
                    if (view) {
                        this.data.view_defaults = view;
                    } else {
                        delete this.data.view_defaults;
                    }
                }
                // backups without mappings (before 0.5.0) keep the current ones
                const devices = Array.isArray(m.mappings) ? await this.importable(m.mappings) : null;
                if (devices) {
                    this.data.mappings = devices.ok;
                    this.emit('iobroker/mappings', this.data.mappings);
                }
                changed(main);
                plansChanged();
                return save({
                    revision: main.revision,
                    building: main.building,
                    packs: 0,
                    skipped: [
                        ...(m.packs || []).map((p: { id: string }) => ({
                            id: p.id,
                            reason: t('no_packs'),
                        })),
                        ...(devices?.skipped || []).map(d => ({ id: d.entity_id, reason: d.reason })),
                        ...modelsFailed,
                    ],
                });
            }
            case 'project/export': {
                const target = active();
                const used = usedBy(
                    target.building,
                    this.data.images,
                    this.data.mappings,
                    this.data.models,
                    this.data.kit,
                );
                const images: Record<string, string> = {};
                for (const key of used.images) {
                    const url = await this.readImage(key).catch(() => '');
                    if (url) {
                        images[key] = url;
                    }
                }
                const kit: Record<string, KitRecipe> = {};
                for (const id of used.kit) {
                    kit[id] = this.data.kit![id];
                }
                return projectFile(target, images, used.mappings, await this.exportModels(used.models), kit);
            }
            case 'project/import': {
                const project = readProject(m.project);
                const building = checkBuilding(project.building);
                const rename = new Map<string, string>();
                // a picture ID that is taken here gets a new one, so no picture of another plan is replaced
                const pictures: [string, string][] = Object.entries(project.images).map(([key, url]) => {
                    const target = Object.hasOwn(this.data.images, key) ? `img_${uuid()}` : key;
                    if (target !== key) {
                        rename.set(key, target);
                    }
                    return [target, url];
                });
                // devices: an equal mapping is used again, another one with the same entity_id is renamed
                const devices = await this.importable(project.mappings);
                const existing = new Map(this.data.mappings.map(x => [x.entity_id, x]));
                const taken = new Set(existing.keys());
                const added: Mapping[] = [];
                const renamedDevices: { from: string; to: string }[] = [];
                let reused = 0;
                for (const d of devices.ok) {
                    const same = existing.get(d.entity_id);
                    if (same && JSON.stringify(plainMapping(same)) === JSON.stringify(d)) {
                        reused++;
                        continue;
                    }
                    const entityId = taken.has(d.entity_id) ? freeEntityId(d.entity_id, taken) : d.entity_id;
                    if (entityId !== d.entity_id) {
                        rename.set(d.entity_id, entityId);
                        renamedDevices.push({ from: d.entity_id, to: entityId });
                    }
                    taken.add(entityId);
                    added.push({ ...d, entity_id: entityId });
                }
                let images = 0;
                const brokenImages: string[] = [];
                for (const [key, url] of pictures) {
                    try {
                        await this.writeImage(key, url);
                        images++;
                    } catch {
                        brokenImages.push(key);
                    }
                }
                const modelsFailed = await this.importModels(project.models);
                // own furniture: the same piece is used again, another one of the same ID gets a new one
                const kit = { ...this.data.kit };
                for (const [id, recipe] of Object.entries(project.kit)) {
                    const same =
                        Object.hasOwn(kit, id) && sameRecipe(kit[id], recipe)
                            ? id
                            : Object.keys(kit).find(k => sameRecipe(kit[k], recipe));
                    if (same) {
                        if (same !== id) {
                            rename.set(kitType(id), kitType(same));
                        }
                        continue;
                    }
                    if (!Object.hasOwn(kit, id) && Object.keys(kit).length >= KIT_MAX) {
                        continue;
                    }
                    const target = Object.hasOwn(kit, id) ? freeKitId(recipe, [...Object.keys(kit), id]) : id;
                    if (target !== id) {
                        rename.set(kitType(id), kitType(target));
                    }
                    kit[target] = recipe;
                }
                if (Object.keys(kit).length) {
                    this.data.kit = kit;
                }
                const n = plan(renamed(building, rename), String(m.name || project.name || 'Importierter Grundriss'));
                n.icon = project.icon;
                n.site = project.site ?? null;
                this.data.plans[n.id] = n;
                if (added.length) {
                    this.data.mappings = [...this.data.mappings, ...added];
                    this.emit('iobroker/mappings', this.data.mappings);
                }
                plansChanged();
                return save({
                    plan: n.id,
                    name: n.name,
                    images,
                    devices: added.length + reused,
                    renamed: renamedDevices,
                    skipped: [
                        ...devices.skipped.map(d => ({ id: d.entity_id, reason: d.reason })),
                        ...brokenImages.map(id => ({ id, reason: t('image_unreadable') })),
                        ...modelsFailed,
                    ],
                });
            }
            case 'packs/list': {
                // no packs to import here; the page brings its own: the wall pictures, printer, computer and the furniture,
                // and the project's own furniture of the builder
                const own = kitPack(this.data.kit, t('kit_pack'), kind => t(KIT_NAMES[kind]));
                return {
                    packs: [WALL_PICTURE_PACK, BAMBU_PACK, PC_PACK, ...(await furniturePacks()), ...(own ? [own] : [])],
                };
            }
            case 'kit/save': {
                // a piece of the builder: a new one gets an ID from its name, a changed one keeps its ID (and so its
                // place in every plan)
                const kit = { ...this.data.kit };
                const recipe = cleanRecipe(m.recipe);
                const known = typeof m.id === 'string' && Object.hasOwn(kit, m.id);
                if (!known && Object.keys(kit).length >= KIT_MAX) {
                    error('too_many', t('kit_full', { max: KIT_MAX }));
                }
                const id = known ? (m.id as string) : freeKitId(recipe, Object.keys(kit));
                kit[id] = recipe;
                this.data.kit = kit;
                return save({ id, type: kitType(id) });
            }
            case 'kit/delete': {
                const kit = { ...this.data.kit };
                if (typeof m.id !== 'string' || !Object.hasOwn(kit, m.id)) {
                    error('not_found', t('kit_missing'));
                }
                // only while no plan (nor one in the trash) has it: else it would stand there as a plain box
                const type = kitType(m.id);
                if (Object.values(this.data.plans).some(p => strings(p.building).has(type))) {
                    error('in_use', t('kit_used'));
                }
                delete kit[m.id];
                this.data.kit = kit;
                return save({});
            }
            case 'view/defaults':
                // the display every browser takes over once (#12)
                return { defaults: this.data.view_defaults ?? null };
            case 'view/defaults/save': {
                // the display of the browser that asks, as the house's default; a new stamp: every browser takes it
                // over once more
                const view = readViewDefaults({ stamp: Date.now(), prefs: m.prefs });
                if (view) {
                    this.data.view_defaults = view;
                } else {
                    delete this.data.view_defaults;
                }
                return save({ defaults: view ?? null });
            }
            case 'license/get':
                return {
                    instance: 'iobroker',
                    active: false,
                    key_hint: null,
                    licensee: null,
                    checked_at: null,
                    error: null,
                    shop_url: 'help.html',
                    packs: [],
                    offers: [],
                };
            case 'diagnostics/get':
            case 'diagnostics/delete':
            case 'diagnostics/set':
                return {
                    enabled: false,
                    last_daily: null,
                    can_delete: false,
                    preview: {},
                    endpoint: '',
                };
            case 'diagnostics/client':
                return {};
            case 'voice/settings':
                return { sentences: 'off' };
            case 'config/area_registry/list':
                return Object.values(await this.areas());
            case 'config/entity_registry/list':
                return Object.values(this.entities());
            case 'config/device_registry/list':
            case 'config/floor_registry/list':
                return [];
            case 'energy/get_prefs':
                return { energy_sources: [], device_consumption: [] };
            default:
                error('not_supported', t('not_implemented', { type: String(m.type) }));
        }
    }
}
