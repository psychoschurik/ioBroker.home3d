import { t } from './lang.js';

export interface TreeItem {
    id: string;
    path: string;
    label?: string;
    role?: string;
    type?: string;
    room?: string;
    value?: unknown;
    /** `common.unit` of the datapoint, shown after a numeric value */
    unit?: string;
    disabled?: boolean;
    /** Its own icon (`common.icon`). */
    icon?: string;
}
/**
 * A device, channel or folder of ioBroker above the datapoints, or an adapter or instance: its name, object type and
 * icon (`common.icon`; an adapter and its instances: the instance's), shown at its row.
 */
export interface FolderInfo {
    name: string;
    type: string;
    icon?: string;
}
/** Where the page finds the files of an adapter's admin folder: web serves them under /adapter/, the page is /home3d/. */
const ADAPTER_FILES = '../adapter/';
/** Icons that did not load (not asked again on the next render). */
const broken = new Set<string>();
/**
 * An object's icon as the object browser of ioBroker finds it: an emoji as text, a data:image as it is, else a file
 * in the admin folder of the object's adapter (the first part of its id). Never an address of another host.
 */
export function iconOf(id: string, icon: string | undefined): { text: string } | { src: string } | null {
    const i = icon?.trim();
    if (!i) {
        return null;
    }
    if (i.length <= 2) {
        return { text: i };
    }
    if (/^data:image\//i.test(i)) {
        return { src: i };
    }
    const adapter = id.split('.')[0];
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(i) || !/^[a-z0-9_-]+$/i.test(adapter)) {
        return null;
    }
    return { src: `${ADAPTER_FILES}${adapter}/${i.replace(/^\/+/, '')}` };
}
export interface TreeNode {
    id: string;
    /** The last part of its id. */
    label: string;
    children: Map<string, TreeNode>;
    count: number;
    item?: TreeItem;
    /** The device, channel or folder object of this id, when there is one. */
    folder?: FolderInfo;
}
export interface TreeRow {
    node: TreeNode;
    depth: number;
}
/** Value of a datapoint as text; objects and arrays as JSON; a number with its unit ("21.5 °C", "60 %") */
export function display(value: unknown, unit?: string): string {
    if (value !== null && typeof value === 'object') {
        return JSON.stringify(value);
    }
    const text = String(value);
    const numeric =
        typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value);
    return unit && numeric ? `${text} ${unit}` : text;
}
export function makeTree(items: TreeItem[], folders?: ReadonlyMap<string, FolderInfo>): TreeNode {
    const root: TreeNode = { id: '', label: '', children: new Map(), count: 0 };
    for (const item of items) {
        let node = root,
            id = '';
        for (const part of item.path.split('.')) {
            id = id ? `${id}.${part}` : part;
            if (!node.children.has(part)) {
                const folder = folders?.get(id);
                node.children.set(part, {
                    id,
                    label: part,
                    children: new Map(),
                    count: 0,
                    ...(folder ? { folder } : {}),
                });
            }
            node = node.children.get(part)!;
            node.count++;
        }
        node.item = item;
    }
    return root;
}
/** What a row shows in bold: a datapoint's name, a device's or channel's name as ioBroker shows it, else its id part. */
export function titleOf(node: TreeNode): string {
    return node.item ? node.item.label || node.item.path : node.folder?.name || node.label;
}
/** The names of the devices, channels and folders above a datapoint ("Plug Wohnzimmer"), for the search. */
export function folderNames(path: string, folders: ReadonlyMap<string, FolderInfo>): string {
    const parts = path.split('.');
    const names: string[] = [];
    for (let i = 1; i < parts.length; i++) {
        const name = folders.get(parts.slice(0, i).join('.'))?.name;
        if (name) {
            names.push(name);
        }
    }
    return names.join(' ');
}
/** Whether a datapoint fits the search (every word in its id, name, role, type or the names above it), role and room. */
export function matches(item: TreeItem, query: string, role: string, room: string, above = ''): boolean {
    const text = `${item.path} ${item.label} ${item.role || ''} ${item.type || ''} ${above}`.toLowerCase();
    return (
        query
            .trim()
            .toLowerCase()
            .split(/\s+/)
            .every(w => text.includes(w)) &&
        (!role || item.role === role) &&
        (!room || item.room === room)
    );
}
/** The rows shown, each level sorted by what it shows (a device by its name, as the eye looks for it). */
export function visibleNodes(tree: TreeNode, expanded: Set<string>, auto = false, depth = 0): TreeRow[] {
    const result: TreeRow[] = [];
    for (const node of [...tree.children.values()].sort(
        (a, b) =>
            titleOf(a).localeCompare(titleOf(b), 'de', { numeric: true, sensitivity: 'base' }) ||
            a.label.localeCompare(b.label, 'de', { numeric: true }),
    )) {
        result.push({ node, depth });
        if (node.children.size && (auto || expanded.has(node.id))) {
            result.push(...visibleNodes(node, expanded, auto, depth + 1));
        }
    }
    return result;
}
/** The icon of a row: the datapoint's own, else the device's, channel's or instance's; an empty place without one. */
function iconElement(node: TreeNode): HTMLElement {
    const pic = iconOf(node.item?.path ?? node.id, node.item?.icon || node.folder?.icon);
    if (pic && 'src' in pic && !broken.has(pic.src)) {
        const img = document.createElement('img');
        img.className = 'object-icon';
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => {
            broken.add(pic.src);
            img.classList.add('is-broken');
        };
        img.src = pic.src;
        return img;
    }
    const span = document.createElement('span');
    span.className = 'object-icon';
    span.setAttribute('aria-hidden', 'true');
    if (pic && 'text' in pic) {
        span.textContent = pic.text;
    }
    return span;
}
export class ObjectTree {
    host: HTMLElement;
    onSelect: (item: TreeItem, checked: boolean) => void;
    expanded = new Set<string>();
    selected = new Set<string>();
    items: TreeItem[] = [];
    limit = 250;
    query = '';
    role = '';
    room = '';
    /** The devices, channels and folders by id (their names at their rows and in the search). */
    folders: ReadonlyMap<string, FolderInfo> = new Map();
    /** The names above each datapoint, worked out once per set of folders. */
    private above = new Map<string, string>();
    /** Called after each render with the datapoints that are shown (for loading their values). */
    onRows?: (items: TreeItem[]) => void;

    constructor(host: HTMLElement, onSelect: (item: TreeItem, checked: boolean) => void) {
        this.host = host;
        this.onSelect = onSelect;
    }
    setItems(items: TreeItem[], selected = new Set<string>()): void {
        this.items = items;
        this.selected = selected;
        this.limit = 250;
        this.render();
    }
    /** The names of the devices, channels and folders (loaded with the datapoints); shown at once. */
    setFolders(folders: ReadonlyMap<string, FolderInfo>): void {
        this.folders = folders;
        this.above.clear();
        this.render();
    }
    private namesAbove(path: string): string {
        let names = this.above.get(path);
        if (names === undefined) {
            names = folderNames(path, this.folders);
            this.above.set(path, names);
        }
        return names;
    }
    filter(query: string, role = '', room = ''): void {
        Object.assign(this, { query, role, room, limit: 250 });
        this.render();
    }
    render(): void {
        const searching = Boolean(this.query.trim());
        const filtered = this.items.filter(i =>
            matches(i, this.query, this.role, this.room, searching ? this.namesAbove(i.path) : ''),
        );
        const rows = visibleNodes(
            makeTree(filtered, this.folders),
            this.expanded,
            Boolean(this.query || this.role || this.room),
        );
        this.host.replaceChildren();
        const tree = document.createElement('div');
        tree.setAttribute('role', 'tree');
        tree.setAttribute('aria-label', t('tree_aria'));
        const header = document.createElement('div');
        header.className = 'object-head';
        for (const text of [t('col_id'), t('col_role'), t('col_value')]) {
            const cell = document.createElement('span');
            cell.textContent = text;
            header.append(cell);
        }
        this.host.append(header, tree);
        for (const { node, depth } of rows.slice(0, this.limit)) {
            const row = document.createElement('div');
            row.className = `object-row ${node.item ? 'is-state' : 'is-folder'}`;
            row.setAttribute('role', 'treeitem');
            row.setAttribute('aria-level', String(depth + 1));
            row.style.setProperty('--depth', String(depth));
            const first = document.createElement('div');
            first.className = 'object-label';
            if (node.children.size) {
                const expanded = Boolean(this.query || this.role || this.room || this.expanded.has(node.id));
                row.setAttribute('aria-expanded', String(expanded));
                const button = document.createElement('button');
                button.className = 'tree-expand';
                button.textContent = expanded ? '▾' : '▸';
                button.setAttribute('aria-label', t(expanded ? 'collapse' : 'expand', { id: node.id }));
                button.onclick = () => {
                    this.expanded.has(node.id) ? this.expanded.delete(node.id) : this.expanded.add(node.id);
                    this.render();
                };
                first.append(button);
            } else {
                const spacer = document.createElement('span');
                spacer.className = 'tree-expand';
                spacer.textContent = '·';
                first.append(spacer);
            }
            if (node.item) {
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.checked = Boolean(node.item.disabled) || this.selected.has(node.item.id);
                input.disabled = Boolean(node.item.disabled);
                input.setAttribute('aria-label', t('select_aria', { name: node.item.label ?? '', id: node.item.path }));
                input.onchange = () => {
                    this.onSelect(node.item!, input.checked);
                    this.render();
                };
                first.append(input);
                row.setAttribute('aria-selected', String(input.checked));
                row.ondblclick = () => {
                    if (!input.disabled) {
                        input.checked = !input.checked;
                        input.dispatchEvent(new Event('change'));
                    }
                };
            }
            first.append(iconElement(node));
            const labels = document.createElement('span'),
                title = document.createElement('strong');
            title.textContent = titleOf(node);
            labels.append(title);
            const detail = document.createElement('small');
            detail.textContent = node.item ? node.item.path : `${node.id} · ${node.count}`;
            labels.append(detail);
            first.append(labels);
            const meta = document.createElement('span');
            meta.className = 'object-meta';
            const kind = node.folder?.type;
            meta.textContent = node.item
                ? `${node.item.role || '—'} / ${node.item.type || 'state'}`
                : kind === 'device' || kind === 'channel' || kind === 'folder'
                  ? t(`kind_${kind}`)
                  : depth === 0
                    ? t('adapter')
                    : depth === 1
                      ? t('instance')
                      : t('device_channel');
            const value = document.createElement('span');
            value.className = 'object-value';
            value.textContent =
                node.item?.value === undefined ? '—' : display(node.item.value, node.item.unit).slice(0, 100);
            row.append(first, meta, value);
            tree.append(row);
        }
        if (!filtered.length) {
            const p = document.createElement('p');
            p.className = 'tree-empty';
            p.textContent = t('no_match');
            tree.append(p);
        }
        if (rows.length > this.limit) {
            const more = document.createElement('button');
            more.textContent = t('show_more', { n: rows.length - this.limit });
            more.onclick = () => {
                this.limit += 250;
                this.render();
            };
            tree.append(more);
        }
        this.onRows?.(
            rows
                .slice(0, this.limit)
                .map(r => r.node.item)
                .filter((i): i is TreeItem => Boolean(i)),
        );
    }
}
