// The editor's alignment of a robot vacuum's own map with the plan (#20, robot-map.ts): a dialog with the rooms of the
// dock's floor and the robot's map over them. The map is dragged into place (with Shift turned), turned, sized and
// mirrored by hand or laid onto the rooms by "Automatisch ausrichten"; "Übernehmen" keeps it as the dock's `robot_map`.
// The map is read once when the dialog opens (`home3d/robot/map` of the bridge), never subscribed.
import { autoAlign, overlap, toPlan, type MapGrid, type RobotMap } from './robot-map';

type Vec2 = [number, number];
type Align = Pick<RobotMap, 'rot' | 'scale' | 'mirror' | 'dx' | 'dz'>;

export interface AlignOptions {
    source: string;
    /** The alignment kept so far (null: none yet). */
    current: RobotMap | null;
    /** The rooms of the dock's floor. */
    rooms: Vec2[][];
    /** How thick the plan's interior walls are (m): the robot sees their faces, the rooms reach to their middle. */
    wall?: number;
    /** Where the dock stands in the plan: the map's charger belongs there. */
    dock: Vec2 | null;
    load(): Promise<{ grid: MapGrid; map: number | null } | null>;
    t(key: string, vars?: Record<string, string | number>): string;
    save(m: RobotMap): void;
}

let open: HTMLDialogElement | undefined;

const css = {
    dialog: 'box-sizing:border-box;width:min(980px,96vw);max-height:94vh;padding:16px 18px;border:1px solid #53697c;border-radius:14px;background:#172332;color:#eef6ff;font:14px system-ui;overflow:auto',
    row: 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0',
    button: 'padding:6px 12px;border:1px solid #53697c;border-radius:8px;background:#22344a;color:inherit;font:inherit;cursor:pointer',
    main: 'padding:6px 14px;border:1px solid #4aa3ff;border-radius:8px;background:#2b6cb0;color:#fff;font:inherit;cursor:pointer',
    input: 'width:76px;padding:4px 6px;border:1px solid #53697c;border-radius:6px;background:#0f1824;color:inherit;font:inherit',
    note: 'margin:6px 0;color:#a9bed3;font-size:13px;line-height:1.4',
};

/** The middle of the map's floor (or of its walls), in metres of the map. */
function middle(grid: MapGrid): Vec2 {
    const pts = grid.floor.length ? grid.floor : grid.walls;
    if (!pts.length) {
        return [0, 0];
    }
    let x = 0;
    let y = 0;
    for (const p of pts) {
        x += p[0];
        y += p[1];
    }
    return [x / pts.length, y / pts.length];
}

/** The same alignment changed so that the point `at` of the map stays where it is in the plan. */
function around(a: Align, at: Vec2, change: Partial<Align>): Align {
    const fixed = toPlan(at, a);
    const next = { ...a, ...change, dx: 0, dz: 0 };
    const moved = toPlan(at, next);
    return { ...next, dx: fixed[0] - moved[0], dz: fixed[1] - moved[1] };
}

/** A first guess without a kept alignment: mirrored (the map's y points up), the charger on the dock, else the middles. */
function firstGuess(grid: MapGrid, rooms: Vec2[][], dock: Vec2 | null): Align {
    const a: Align = { rot: 0, scale: 1, mirror: true, dx: 0, dz: 0 };
    const from = grid.charger && dock ? grid.charger : middle(grid);
    let to = dock;
    if (!grid.charger || !dock) {
        const pts = rooms.flat();
        to = pts.length
            ? [
                  (Math.min(...pts.map(p => p[0])) + Math.max(...pts.map(p => p[0]))) / 2,
                  (Math.min(...pts.map(p => p[1])) + Math.max(...pts.map(p => p[1]))) / 2,
              ]
            : [0, 0];
    }
    const at = toPlan(from, a);
    return { ...a, dx: to![0] - at[0], dz: to![1] - at[1] };
}

/** The map's floor and walls as a picture, a pixel per cell, rows from the lowest y; with the corner it starts at. */
function picture(grid: MapGrid): { canvas: HTMLCanvasElement; x0: number; y0: number } | null {
    const all = [...grid.floor, ...grid.walls];
    if (!all.length) {
        return null;
    }
    const c = grid.cell;
    let i0 = Infinity;
    let j0 = Infinity;
    let i1 = -Infinity;
    let j1 = -Infinity;
    for (const [x, y] of all) {
        const i = Math.round(x / c);
        const j = Math.round(y / c);
        i0 = Math.min(i0, i);
        j0 = Math.min(j0, j);
        i1 = Math.max(i1, i);
        j1 = Math.max(j1, j);
    }
    const w = i1 - i0 + 1;
    const h = j1 - j0 + 1;
    if (w * h > 16_000_000) {
        return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const put = (pts: Vec2[], r: number, g: number, b: number, alpha: number): void => {
        for (const [x, y] of pts) {
            const k = ((Math.round(y / c) - j0) * w + (Math.round(x / c) - i0)) * 4;
            img.data[k] = r;
            img.data[k + 1] = g;
            img.data[k + 2] = b;
            img.data[k + 3] = alpha;
        }
    };
    put(grid.floor, 74, 163, 255, 120);
    put(grid.walls, 255, 255, 255, 235);
    ctx.putImageData(img, 0, 0);
    // the picture's pixel (0, 0) covers the cell (i0, j0): its corner lies half a cell before that cell's middle
    return { canvas, x0: (i0 - 0.5) * c, y0: (j0 - 0.5) * c };
}

/** Opens the dialog; nothing happens while one is open. */
export async function alignRobotMap(o: AlignOptions): Promise<void> {
    if (open) {
        return;
    }
    const t = o.t;
    const d = document.createElement('dialog');
    open = d;
    d.style.cssText = css.dialog;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, style = '', text = ''): HTMLElementTagNameMap[K] => {
        const e = document.createElement(tag);
        e.style.cssText = style;
        e.textContent = text;
        return e;
    };
    const head = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:16px');
    head.append(
        el('h2', 'margin:0;font-size:18px', t('robot_map_title')),
        el('code', 'color:#a9bed3;font-size:12px', o.source),
    );
    const status = el('p', css.note, t('robot_map_loading'));
    d.append(head, status);
    d.addEventListener(
        'close',
        () => {
            d.remove();
            if (open === d) {
                open = undefined;
            }
        },
        { once: true },
    );
    document.body.append(d);
    d.showModal();

    const cancelOnly = (): void => {
        const row = el('div', `${css.row};justify-content:flex-end`);
        const close = el('button', css.button, t('robot_map_cancel'));
        close.onclick = () => d.close();
        row.append(close);
        d.append(row);
    };
    let loaded: { grid: MapGrid; map: number | null } | null;
    try {
        loaded = await o.load();
    } catch (e) {
        status.textContent = (e as Error).message || String(e);
        cancelOnly();
        return;
    }
    if (!loaded || (!loaded.grid.floor.length && !loaded.grid.walls.length)) {
        status.textContent = t('robot_map_empty');
        cancelOnly();
        return;
    }
    const { grid } = loaded;
    const pic = picture(grid);
    const mid = middle(grid);
    let a: Align = o.current ? { ...o.current } : firstGuess(grid, o.rooms, o.dock);

    // ---- the controls ----
    const tools = el('div', css.row);
    const auto = el('button', css.main, t('robot_map_auto'));
    const turn = (deg: number, text: string): HTMLButtonElement => {
        const b = el('button', css.button, text);
        b.onclick = () => set(around(a, mid, { rot: a.rot + deg }));
        return b;
    };
    const rot = el('input', css.input);
    rot.type = 'number';
    rot.step = '0.5';
    const size = el('input', css.input);
    size.type = 'number';
    size.step = '0.5';
    size.min = '10';
    const mirrorBox = el('input');
    mirrorBox.type = 'checkbox';
    const label = (text: string, input: HTMLElement): HTMLLabelElement => {
        const l = el('label', 'display:inline-flex;align-items:center;gap:6px', text);
        l.append(input);
        return l;
    };
    tools.append(
        auto,
        turn(-90, '⟲ 90°'),
        turn(-1, '⟲ 1°'),
        turn(1, '⟳ 1°'),
        turn(90, '⟳ 90°'),
        label(t('robot_map_turn'), rot),
        label(t('robot_map_size'), size),
        label(t('robot_map_mirror'), mirrorBox),
    );
    rot.onchange = () => {
        const v = Number(rot.value);
        if (Number.isFinite(v)) {
            set(around(a, mid, { rot: v }));
        }
    };
    size.onchange = () => {
        const v = Number(size.value);
        if (Number.isFinite(v) && v >= 10) {
            set(around(a, mid, { scale: v / 100 }));
        }
    };
    mirrorBox.onchange = () => set(around(a, mid, { mirror: mirrorBox.checked }));

    const canvas = el(
        'canvas',
        'display:block;width:100%;height:min(58vh,560px);border-radius:10px;background:#0f1824;touch-action:none;cursor:grab',
    );
    canvas.tabIndex = 0;
    const cover = el('p', css.note);
    const help = el('p', css.note, t('robot_map_help'));
    const floorNote = el('p', css.note, loaded.map === null ? '' : t('robot_map_floor', { n: loaded.map }));
    const buttons = el('div', `${css.row};justify-content:flex-end`);
    const cancel = el('button', css.button, t('robot_map_cancel'));
    cancel.onclick = () => d.close();
    const apply = el('button', css.main, t('robot_map_apply'));
    apply.onclick = () => {
        const r = (n: number, f: number): number => Math.round(n * f) / f;
        o.save({
            source: o.source,
            map: loaded.map,
            rot: r(((a.rot % 360) + 360) % 360, 100),
            scale: r(a.scale, 10000),
            mirror: a.mirror,
            dx: r(a.dx, 1000),
            dz: r(a.dz, 1000),
        });
        d.close();
    };
    buttons.append(cancel, apply);
    status.textContent = '';
    status.style.display = 'none';
    d.append(tools, canvas, cover, floorNote, help, buttons);

    // ---- the view: plan metres to the canvas ----
    const view = { cx: 0, cz: 0, s: 40 };
    const fit = (): void => {
        const pts: Vec2[] = [...o.rooms.flat()];
        for (const p of [...grid.floor, ...grid.walls].filter((_, i) => i % 97 === 0)) {
            pts.push(toPlan(p, a));
        }
        if (!pts.length) {
            return;
        }
        const xs = pts.map(p => p[0]);
        const zs = pts.map(p => p[1]);
        const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        view.cx = (x0 + x1) / 2;
        view.cz = (z0 + z1) / 2;
        const w = canvas.clientWidth || 900;
        const h = canvas.clientHeight || 500;
        view.s = Math.min(w / Math.max(1, x1 - x0 + 1), h / Math.max(1, z1 - z0 + 1));
    };
    const screen = (p: Vec2): Vec2 => [
        (p[0] - view.cx) * view.s + canvas.clientWidth / 2,
        (p[1] - view.cz) * view.s + canvas.clientHeight / 2,
    ];
    const planAt = (sx: number, sy: number): Vec2 => [
        (sx - canvas.clientWidth / 2) / view.s + view.cx,
        (sy - canvas.clientHeight / 2) / view.s + view.cz,
    ];

    const draw = (): void => {
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        // the rooms of the floor: filled under the map, their outlines over it
        const roomPaths = o.rooms
            .filter(room => room.length >= 3)
            .map(room => {
                const path = new Path2D();
                room.forEach((p, i) => {
                    const [x, y] = screen(p);
                    if (i) {
                        path.lineTo(x, y);
                    } else {
                        path.moveTo(x, y);
                    }
                });
                path.closePath();
                return path;
            });
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        for (const path of roomPaths) {
            ctx.fill(path);
        }
        // the map: picture → map metres → plan metres → canvas
        if (pic) {
            const k = a.scale;
            const c = Math.cos((a.rot * Math.PI) / 180);
            const s = Math.sin((a.rot * Math.PI) / 180);
            const m = a.mirror ? -1 : 1;
            const toScreen = new DOMMatrix([dpr, 0, 0, dpr, 0, 0])
                .translate(w / 2, h / 2)
                .scale(view.s)
                .translate(-view.cx, -view.cz)
                .multiply(new DOMMatrix([k * c, k * s, -k * s * m, k * c * m, a.dx, a.dz]))
                .translate(pic.x0, pic.y0)
                .scale(grid.cell);
            ctx.save();
            ctx.setTransform(toScreen);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(pic.canvas, 0, 0);
            ctx.restore();
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffd479';
        for (const path of roomPaths) {
            ctx.stroke(path);
        }
        const dot = (p: Vec2, color: string, r: number): void => {
            const [x, y] = screen(p);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.strokeStyle = '#0f1824';
            ctx.lineWidth = 2;
            ctx.stroke();
        };
        if (o.dock) {
            // a ring: the charger of a well laid map sits in it
            const [x, y] = screen(o.dock);
            ctx.beginPath();
            ctx.arc(x, y, 10, 0, Math.PI * 2);
            ctx.strokeStyle = '#ff9f43';
            ctx.lineWidth = 3;
            ctx.stroke();
        }
        if (grid.charger) {
            dot(toPlan(grid.charger, a), '#3ddc84', 5);
        }
        if (grid.robot) {
            const at = toPlan([grid.robot.x, grid.robot.y], a);
            dot(at, '#f5f7fa', 6);
            if (grid.robot.angle !== null) {
                const r = ((a.mirror ? -grid.robot.angle : grid.robot.angle) + a.rot) * (Math.PI / 180);
                const [x, y] = screen(at);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + Math.cos(r) * 16, y + Math.sin(r) * 16);
                ctx.strokeStyle = '#f5f7fa';
                ctx.lineWidth = 2.5;
                ctx.stroke();
            }
        }
        // what the colours are
        ctx.font = '12px system-ui';
        ctx.textBaseline = 'middle';
        let lx = 12;
        for (const [color, text] of [
            ['#ff9f43', t('robot_map_dock')],
            ['#3ddc84', t('robot_map_charger')],
            ['#f5f7fa', t('robot_map_robot')],
        ] as const) {
            ctx.beginPath();
            ctx.arc(lx + 5, h - 14, 5, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.fillStyle = '#c9d6e3';
            ctx.fillText(text, lx + 14, h - 14);
            lx += 26 + ctx.measureText(text).width;
        }
    };

    let coverTimer: ReturnType<typeof setTimeout> | undefined;
    const showCover = (): void => {
        clearTimeout(coverTimer);
        coverTimer = setTimeout(() => {
            const { share, inRooms } = overlap(grid, o.rooms, a);
            // little in common may only mean that the robot cleans some of the rooms: then its map still lies in them
            const low = share < 0.5 && inRooms < 0.85;
            cover.textContent = `${t('robot_map_cover', { p: Math.round(share * 100) })}${low ? ` · ${t('robot_map_low')}` : ''}`;
            cover.style.color = low ? '#ffb86b' : '#a9bed3';
        }, 200);
    };
    function set(next: Align): void {
        a = next;
        rot.value = String(Math.round((((a.rot % 360) + 360) % 360) * 100) / 100);
        size.value = String(Math.round(a.scale * 10000) / 100);
        mirrorBox.checked = a.mirror;
        draw();
        showCover();
    }
    auto.onclick = () => {
        auto.disabled = true;
        cover.textContent = t('robot_map_searching');
        // after the text is shown: the search takes a moment
        setTimeout(() => {
            const fitted = autoAlign(
                grid,
                o.rooms,
                { mirror: a.mirror, scale: a.scale },
                grid.charger && o.dock ? { from: grid.charger, to: o.dock } : undefined,
                o.wall,
            );
            auto.disabled = false;
            if (fitted) {
                set({ ...a, ...fitted.map });
                fit();
                draw();
            } else {
                showCover();
            }
        }, 30);
    };

    // ---- dragging: move, with Shift turn around the map's middle; the right button or Ctrl moves the view ----
    let drag: { x: number; y: number; a: Align; view: typeof view; turn: boolean; pan: boolean } | null = null;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        drag = {
            x: e.offsetX,
            y: e.offsetY,
            a: { ...a },
            view: { ...view },
            turn: e.shiftKey,
            pan: e.button === 2 || e.ctrlKey,
        };
    });
    canvas.addEventListener('pointermove', e => {
        if (!drag) {
            return;
        }
        if (drag.pan) {
            view.cx = drag.view.cx - (e.offsetX - drag.x) / view.s;
            view.cz = drag.view.cz - (e.offsetY - drag.y) / view.s;
            draw();
            return;
        }
        if (drag.turn) {
            const pivot = screen(toPlan(mid, drag.a));
            const a0 = Math.atan2(drag.y - pivot[1], drag.x - pivot[0]);
            const a1 = Math.atan2(e.offsetY - pivot[1], e.offsetX - pivot[0]);
            set(around(drag.a, mid, { rot: drag.a.rot + ((a1 - a0) * 180) / Math.PI }));
            return;
        }
        set({
            ...drag.a,
            dx: drag.a.dx + (e.offsetX - drag.x) / view.s,
            dz: drag.a.dz + (e.offsetY - drag.y) / view.s,
        });
    });
    const end = (): void => {
        drag = null;
        canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener(
        'wheel',
        e => {
            e.preventDefault();
            const before = planAt(e.offsetX, e.offsetY);
            view.s = Math.min(800, Math.max(4, view.s * Math.exp(-e.deltaY * 0.0015)));
            const after = planAt(e.offsetX, e.offsetY);
            view.cx += before[0] - after[0];
            view.cz += before[1] - after[1];
            draw();
        },
        { passive: false },
    );
    canvas.addEventListener('keydown', e => {
        const step = e.shiftKey ? 0.5 : 0.05;
        const move: Record<string, Vec2> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        };
        const m = move[e.key];
        if (m) {
            e.preventDefault();
            set({ ...a, dx: a.dx + m[0], dz: a.dz + m[1] });
        }
    });
    const resize = new ResizeObserver(() => draw());
    resize.observe(canvas);
    d.addEventListener('close', () => resize.disconnect(), { once: true });

    fit();
    set(a);
    // a map not aligned yet: laid onto the rooms at once
    if (!o.current) {
        auto.click();
    }
}

/** For the tests: how the dialog turns the map (`around` keeps a point in place) and where it starts. */
export const alignTools = { around, firstGuess, middle };
