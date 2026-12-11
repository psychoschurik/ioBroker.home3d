// The editor's part of the surroundings (surroundings-data.ts): ⚙ Settings → 🗺 Surroundings (where, how far, load
// from OpenStreetMap or a file, what is shown, the shift onto the house, north from the map) and the section drawn
// faintly under the ground floor of the plan, so the plan can be laid onto it.
import { html, nothing, svg, type TemplateResult } from 'lit';
import { findAddress, loadSurroundings, surroundingsFromFile } from './surroundings-load';
import {
    alignNorth,
    alignShift,
    buildingAt,
    mapToPlan,
    onPlan,
    pairs,
    SUR_DEFAULT_RADIUS,
    SUR_MAX_RADIUS,
    SUR_MIN_RADIUS,
    SUR_PARTS,
    surroundingsCount,
    type SurPart,
    type Surroundings,
    type Vec2,
} from './surroundings-data';

/** What the form needs of the plan. */
export interface SurDoc {
    floors: { id: string; elevation: number; rooms: { points: Vec2[] }[] }[];
    settings: { north: number; surroundings?: Surroundings | null };
}

export interface SurFormOptions {
    doc: SurDoc;
    admin: boolean;
    /** The language for the address search. */
    lang: string;
    /** The system's position (null: not set). */
    home: { lat: number; lon: number } | null;
    t: (key: string, vars?: Record<string, string | number>) => string;
    /** The editor's length field: label, value (m), what to do with a new one, step. */
    len: (label: string, value: number, set: (v: number) => void, step: number) => unknown;
    /** Changes the plan (a copy of it, kept with undo). */
    edit: (fn: (doc: SurDoc) => void) => void;
    /** Draws the form again (its own state changed). */
    update: () => void;
}

/** The form's own state while the dialog is open: the place asked for, the address, a running load, its message. */
const state = {
    lat: null as number | null,
    lon: null as number | null,
    radius: null as number | null,
    address: '',
    busy: false,
    msg: '',
    bad: false,
};

/** The floor the section lies under: the one nearest the ground (elevation 0). */
export function groundFloorId(doc: SurDoc): string | null {
    let best: { id: string; elevation: number } | null = null;
    for (const f of doc.floors) {
        if (f.rooms.length && (!best || Math.abs(f.elevation) < Math.abs(best.elevation))) {
            best = f;
        }
    }
    return best?.id ?? doc.floors[0]?.id ?? null;
}

function groundRooms(doc: SurDoc): Vec2[][] {
    const id = groundFloorId(doc);
    return (doc.floors.find(f => f.id === id)?.rooms ?? []).map(r => r.points);
}

function allRooms(doc: SurDoc): Vec2[][] {
    return doc.floors.flatMap(f => f.rooms.map(r => r.points));
}

/** The map's house laid onto the plan: the building at the middle of the section, its middle on the rooms' middle. */
function aligned(doc: SurDoc, sur: Surroundings, north: number): Surroundings {
    const house = buildingAt(sur, 0, 0);
    const shift = house ? alignShift(house, groundRooms(doc), north) : null;
    return shift ? { ...sur, ...shift } : sur;
}

function place(o: SurFormOptions): { lat: number | null; lon: number | null; radius: number } {
    const sur = o.doc.settings.surroundings;
    return {
        lat: state.lat ?? sur?.lat ?? o.home?.lat ?? null,
        lon: state.lon ?? sur?.lon ?? o.home?.lon ?? null,
        radius: state.radius ?? sur?.radius ?? SUR_DEFAULT_RADIUS,
    };
}

function say(o: SurFormOptions, msg: string, bad = false): void {
    state.msg = msg;
    state.bad = bad;
    o.update();
}

function counted(o: SurFormOptions, sur: Surroundings): string {
    const n = surroundingsCount(sur);
    return o.t('sur_counts', { buildings: n.buildings, roads: n.roads, areas: n.areas, trees: n.trees });
}

/** A new section replaces the old one; what was set by hand stays when it is the same place. */
function keep(o: SurFormOptions, next: Surroundings): void {
    o.edit(doc => {
        const old = doc.settings.surroundings;
        const same = old && Math.abs(old.lat - next.lat) < 1e-7 && Math.abs(old.lon - next.lon) < 1e-7;
        doc.settings.surroundings = same
            ? { ...next, show: old.show, off: old.off, dx: old.dx, dz: old.dz }
            : aligned(doc, { ...next, show: true }, doc.settings.north ?? 0);
    });
}

async function load(o: SurFormOptions): Promise<void> {
    const p = place(o);
    if (p.lat === null || p.lon === null) {
        say(o, o.t('sur_no_place'), true);
        return;
    }
    state.busy = true;
    say(o, o.t('sur_loading'));
    try {
        const sur = await loadSurroundings(p.lat, p.lon, p.radius);
        keep(o, sur);
        say(o, '');
    } catch (e) {
        say(o, o.t('sur_load_failed', { error: e instanceof Error ? e.message : String(e) }), true);
    } finally {
        state.busy = false;
        o.update();
    }
}

async function fromFile(o: SurFormOptions, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    const p = place(o);
    if (!file) {
        return;
    }
    if (p.lat === null || p.lon === null) {
        say(o, o.t('sur_no_place'), true);
        return;
    }
    try {
        const sur = await surroundingsFromFile(file, p.lat, p.lon, p.radius);
        const n = surroundingsCount(sur);
        if (!n.buildings && !n.roads && !n.areas && !n.trees) {
            say(o, o.t('sur_file_empty'), true);
            return;
        }
        keep(o, sur);
        say(o, '');
    } catch (e) {
        say(o, o.t('sur_file_bad', { error: e instanceof Error ? e.message : String(e) }), true);
    }
}

async function search(o: SurFormOptions): Promise<void> {
    const q = state.address.trim();
    if (!q) {
        return;
    }
    state.busy = true;
    say(o, o.t('sur_searching'));
    try {
        const hit = await findAddress(q, o.lang);
        if (!hit) {
            say(o, o.t('sur_not_found'), true);
            return;
        }
        state.lat = Math.round(hit.lat * 1e7) / 1e7;
        state.lon = Math.round(hit.lon * 1e7) / 1e7;
        say(o, o.t('sur_found', { name: hit.name }));
    } catch (e) {
        say(o, o.t('sur_load_failed', { error: e instanceof Error ? e.message : String(e) }), true);
    } finally {
        state.busy = false;
        o.update();
    }
}

function coord(
    o: SurFormOptions,
    label: string,
    value: number | null,
    set: (v: number) => void,
    lim: number,
): TemplateResult {
    return html`<label class="fp3d-field"
        >${label}
        <input
            type="number"
            inputmode="decimal"
            step="0.000001"
            min=${-lim}
            max=${lim}
            .value=${value === null ? '' : String(value)}
            ?disabled=${!o.admin}
            @change=${(e: Event) => {
                const v = parseFloat((e.target as HTMLInputElement).value.replace(',', '.'));
                if (Number.isFinite(v) && Math.abs(v) <= lim) {
                    set(Math.round(v * 1e7) / 1e7);
                    o.update();
                }
            }}
    /></label>`;
}

/** ⚙ Settings → 🗺 Surroundings. */
export function surroundingsForm(o: SurFormOptions): TemplateResult {
    const sur = o.doc.settings.surroundings ?? null;
    const p = place(o);
    const off = sur?.off ?? [];
    const set = (patch: Partial<Surroundings>): void =>
        o.edit(doc => {
            if (doc.settings.surroundings) {
                doc.settings.surroundings = { ...doc.settings.surroundings, ...patch };
            }
        });
    const toggle = (part: SurPart, shown: boolean): void =>
        set({ off: shown ? off.filter(x => x !== part) : [...new Set([...off, part])] });
    const mapLink =
        p.lat !== null && p.lon !== null
            ? `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(6)}&mlon=${p.lon.toFixed(6)}#map=18/${p.lat.toFixed(6)}/${p.lon.toFixed(6)}`
            : 'https://www.openstreetmap.org/';
    const date = sur ? new Date(sur.date) : null;
    return html`<details
        class="fp3d-section"
        open
    >
        <summary>🗺 ${o.t('sur_title')}</summary>
        <p class="fp3d-sub">${o.t('sur_hint')}</p>
        <div class="fp3d-form">
            <label class="fp3d-field fp3d-wide"
                >${o.t('sur_address')}
                <input
                    type="search"
                    .value=${state.address}
                    placeholder=${o.t('sur_address_placeholder')}
                    ?disabled=${!o.admin}
                    @input=${(e: Event) => (state.address = (e.target as HTMLInputElement).value)}
                    @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && void search(o)}
            /></label>
            <div class="fp3d-actions fp3d-wide">
                <button
                    class="fp3d-btn"
                    ?disabled=${!o.admin || state.busy}
                    @click=${() => void search(o)}
                >
                    ${o.t('sur_search')}
                </button>
                ${
                    o.home
                        ? html`<button
                              class="fp3d-btn"
                              ?disabled=${!o.admin}
                              @click=${() => {
                                  state.lat = o.home!.lat;
                                  state.lon = o.home!.lon;
                                  o.update();
                              }}
                          >
                              ${o.t('sur_use_system')}
                          </button>`
                        : nothing
                }
                <a
                    class="fp3d-btn"
                    style="text-decoration:none;display:inline-flex;align-items:center"
                    href=${mapLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    >${o.t('sur_check_map')} ↗</a
                >
            </div>
            ${coord(o, o.t('sur_lat'), p.lat, v => (state.lat = v), 90)}
            ${coord(o, o.t('sur_lon'), p.lon, v => (state.lon = v), 180)}
            ${o.len(
                o.t('sur_radius'),
                p.radius,
                v => {
                    state.radius = Math.round(Math.min(SUR_MAX_RADIUS, Math.max(SUR_MIN_RADIUS, v)));
                    o.update();
                },
                10,
            )}
        </div>
        <div class="fp3d-actions">
            <button
                class="fp3d-btn"
                ?disabled=${!o.admin || state.busy}
                @click=${() => void load(o)}
            >
                ${state.busy ? o.t('sur_loading') : o.t(sur ? 'sur_reload' : 'sur_load')}
            </button>
            <label
                class="fp3d-btn"
                style="display:inline-flex;align-items:center;cursor:pointer"
                title=${o.t('sur_file_hint')}
                >${o.t('sur_file')}
                <input
                    type="file"
                    hidden
                    accept=".osm,.xml,.json,.geojson,application/json,application/geo+json"
                    ?disabled=${!o.admin}
                    @change=${(e: Event) => void fromFile(o, e.target as HTMLInputElement)}
            /></label>
        </div>
        ${state.msg ? html`<p class="fp3d-sub ${state.bad ? 'fp3d-pack-error' : ''}">${state.msg}</p>` : nothing}
        ${
            sur
                ? html`<p class="fp3d-sub">
                          ${o.t(sur.source === 'file' ? 'sur_has_file' : 'sur_has', { date: date ? date.toLocaleDateString(o.lang) : '' })}
                          ${counted(o, sur)}
                      </p>
                      <div class="fp3d-form">
                          <label class="fp3d-check fp3d-wide"
                              ><input
                                  type="checkbox"
                                  .checked=${sur.show !== false}
                                  ?disabled=${!o.admin}
                                  @change=${(e: Event) => set({ show: (e.target as HTMLInputElement).checked })}
                              />
                              ${o.t('sur_show')}</label
                          >
                          ${SUR_PARTS.map(
                              part =>
                                  html`<label class="fp3d-check"
                                      ><input
                                          type="checkbox"
                                          .checked=${!off.includes(part)}
                                          ?disabled=${!o.admin}
                                          @change=${(e: Event) => toggle(part, (e.target as HTMLInputElement).checked)}
                                      />
                                      ${o.t(`sur_part_${part}`)}</label
                                  >`,
                          )}
                          ${o.len(o.t('sur_dx'), sur.dx ?? 0, v => set({ dx: Math.round(v * 100) / 100 }), 0.1)}
                          ${o.len(o.t('sur_dz'), sur.dz ?? 0, v => set({ dz: Math.round(v * 100) / 100 }), 0.1)}
                      </div>
                      <div class="fp3d-actions">
                          <button
                              class="fp3d-btn"
                              ?disabled=${!o.admin}
                              @click=${() => {
                                  const house = buildingAt(sur, 0, 0);
                                  if (!house) {
                                      say(o, o.t('sur_no_house'), true);
                                      return;
                                  }
                                  o.edit(doc => {
                                      if (doc.settings.surroundings) {
                                          doc.settings.surroundings = aligned(
                                              doc,
                                              doc.settings.surroundings,
                                              doc.settings.north ?? 0,
                                          );
                                      }
                                  });
                                  say(o, o.t('sur_aligned'));
                              }}
                          >
                              ${o.t('sur_align')}
                          </button>
                          <button
                              class="fp3d-btn"
                              ?disabled=${!o.admin}
                              @click=${() => {
                                  const house = buildingAt(sur, 0, 0);
                                  const north = house
                                      ? alignNorth(house, groundRooms(o.doc), o.doc.settings.north ?? 0)
                                      : null;
                                  if (north === null) {
                                      say(o, o.t('sur_no_house'), true);
                                      return;
                                  }
                                  o.edit(doc => {
                                      doc.settings.north = north;
                                      if (doc.settings.surroundings) {
                                          doc.settings.surroundings = aligned(doc, doc.settings.surroundings, north);
                                      }
                                  });
                                  say(o, o.t('sur_north_set', { north }));
                              }}
                          >
                              ${o.t('sur_north')}
                          </button>
                          <button
                              class="fp3d-btn"
                              ?disabled=${!o.admin}
                              @click=${() => {
                                  o.edit(doc => {
                                      doc.settings.surroundings = null;
                                  });
                                  say(o, '');
                              }}
                          >
                              ${o.t('sur_remove')}
                          </button>
                      </div>
                      <p class="fp3d-sub">${o.t('sur_align_hint')}</p>`
                : nothing
        }
        <p class="fp3d-sub">
            ${o.t('sur_credit')}
            <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                >© OpenStreetMap</a
            >
        </p>
    </details>`;
}

/** The section drawn faintly under the plan, in metres; made anew only when the section or its turn changes. */
let planCache: { key: string; body: TemplateResult } | null = null;

const PLAN_AREA: Record<string, string> = {
    farm: '#b8bd72',
    grass: '#6fae5a',
    pitch: '#6fae5a',
    wood: '#3f8a4a',
    sand: '#d6c28a',
    paved: '#9aa0aa',
    water: '#4f8fd0',
};
const PLAN_ROAD: Record<string, string> = {
    water: '#4f8fd0',
    rail: '#8a7f99',
    major: '#a6aebb',
    minor: '#a6aebb',
    path: '#b9a98a',
};

function pathOf(rings: Vec2[][]): string {
    return rings.map(r => `M${r.map(([x, z]) => `${x.toFixed(2)} ${z.toFixed(2)}`).join('L')}Z`).join('');
}

function planBody(doc: SurDoc, sur: Surroundings): TemplateResult {
    const north = doc.settings.north ?? 0;
    const dx = sur.dx ?? 0;
    const dz = sur.dz ?? 0;
    const off = sur.off ?? [];
    const toPlan = (flat: number[]): Vec2[] => pairs(flat).map(([e, n]) => mapToPlan(e, n, north, dx, dz));
    const areas = new Map<string, Vec2[][]>();
    if (!off.includes('areas')) {
        for (const a of sur.areas) {
            const list = areas.get(a.k) ?? [];
            list.push(toPlan(a.p), ...(a.holes ?? []).map(toPlan));
            areas.set(a.k, list);
        }
    }
    // the roads of one kind and width as one path: where they meet they are not painted twice (no darker spots)
    const roadPaths = new Map<string, { d: string; w: number; k: string }>();
    if (!off.includes('roads')) {
        for (const r of sur.roads) {
            const key = `${r.k}|${r.w}`;
            const d = `M${toPlan(r.p)
                .map(([x, z]) => `${x.toFixed(2)} ${z.toFixed(2)}`)
                .join('L')}`;
            roadPaths.set(key, { d: (roadPaths.get(key)?.d ?? '') + d, w: r.w, k: r.k });
        }
    }
    const roads = [...roadPaths.values()];
    const rooms = allRooms(doc);
    const houses: Vec2[][] = [];
    const others: Vec2[][] = [];
    if (!off.includes('buildings')) {
        for (const b of sur.buildings) {
            (onPlan(b, rooms, north, dx, dz) ? houses : others).push(toPlan(b.p));
        }
    }
    return svg`<g class="fp3d-sur-plan" pointer-events="none">
        <circle cx=${dx} cy=${dz} r=${sur.radius} fill="none" stroke="#8a94a8" stroke-opacity="0.5" stroke-dasharray="6 6" vector-effect="non-scaling-stroke" />
        ${[...areas].map(([k, rings]) => svg`<path d=${pathOf(rings)} fill=${PLAN_AREA[k] ?? '#888'} fill-opacity="0.16" fill-rule="evenodd" />`)}
        ${roads.map(r => svg`<path d=${r.d} fill="none" stroke=${PLAN_ROAD[r.k] ?? '#999'} stroke-opacity="0.28" stroke-width=${r.w} stroke-linecap="round" stroke-linejoin="round" />`)}
        <path d=${pathOf(others)} fill="#8a94a8" fill-opacity="0.2" stroke="#8a94a8" stroke-opacity="0.65" vector-effect="non-scaling-stroke" />
        <path d=${pathOf(houses)} fill="none" stroke="#ffb454" stroke-opacity="0.9" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />
    </g>`;
}

/**
 * The section under a floor of the plan (only under the one nearest the ground): `toScreen` is the editor's
 * plan-to-screen mapping; the shapes are kept in metres and only their transform follows pan and zoom.
 */
export function surroundingsPlan(
    doc: SurDoc,
    floorId: string | null | undefined,
    toScreen: (p: Vec2) => [number, number],
): TemplateResult | typeof nothing {
    const sur = doc.settings.surroundings;
    if (!sur || sur.show === false || !floorId || floorId !== groundFloorId(doc)) {
        return nothing;
    }
    const rooms = allRooms(doc).reduce((s, r) => s + r.length + (r[0] ? r[0][0] * 3 + r[0][1] : 0), 0);
    const key = [
        sur.date,
        sur.lat,
        sur.lon,
        sur.radius,
        sur.dx ?? 0,
        sur.dz ?? 0,
        (sur.off ?? []).join('+'),
        doc.settings.north ?? 0,
        rooms.toFixed(2),
    ].join('|');
    if (planCache?.key !== key) {
        planCache = { key, body: planBody(doc, sur) };
    }
    const o = toScreen([0, 0]);
    const ex = toScreen([1, 0]);
    const ez = toScreen([0, 1]);
    const m = [ex[0] - o[0], ex[1] - o[1], ez[0] - o[0], ez[1] - o[1], o[0], o[1]].map(v => v.toFixed(4)).join(' ');
    return svg`<g transform=${`matrix(${m})`}>${planCache.body}</g>`;
}
