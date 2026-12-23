// Sun hours in the editor: ⚙ Settings → ☀ Sun hours lists, for a day to choose, how long the sun shines through the
// windows of each room and onto the areas outside (sun-hours.ts), floor by floor, each with a strip of its day. Patch
// `sunHours` in tasks.ts puts this into the editor.
import { html, nothing, svg, type TemplateResult } from 'lit';
import { compassOf, type SunDay, type SunResult, type SunWindow } from './sun-hours';

type T = (key: string, vars?: Record<string, string | number>) => string;

export interface SunRow {
    kind: 'room' | 'outdoor';
    floor: string;
    id: string;
    name: string;
    /** Where its windows look ("s", "w" …), and whether it has a roof window or a deck hatch. */
    dirs: string[];
    roof: boolean;
    hatch: boolean;
    /** A room open to the sky, counted like an area outside. */
    open: boolean;
    /** null: a room without a window to the outside. */
    day: SunDay | null;
}

export interface SunFloorRows {
    id: string;
    name: string;
    rows: SunRow[];
}

interface FloorLike {
    id: string;
    name: string;
    rooms: { id: string; name: string; outdoor?: boolean }[];
    outdoor: { id: string; type: string; name?: string | null }[];
}

const ORDER = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

/** The rows of the dialog: the rooms with their windows' sun, then the areas outside; rooms without a window last. */
export function sunRows(
    floors: readonly FloorLike[],
    windows: readonly SunWindow[],
    result: SunResult,
    north: number,
    areaName: (a: { type: string; name?: string | null }) => string,
): SunFloorRows[] {
    return floors
        .map(f => {
            const rooms: SunRow[] = f.rooms
                .filter(r => !r.outdoor)
                .map(r => {
                    const own = windows.filter(w => w.floor === f.id && w.room === r.id);
                    const dirs = [
                        ...new Set(own.filter(w => !w.roof).map(w => compassOf([w.out[0], w.out[2]], north))),
                    ];
                    dirs.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
                    return {
                        kind: 'room' as const,
                        floor: f.id,
                        id: r.id,
                        name: r.name,
                        dirs,
                        roof: own.some(w => w.roof && !w.hatch),
                        hatch: own.some(w => w.hatch),
                        open: result.open.has(`${f.id}:${r.id}`),
                        day: result.rooms.get(`${f.id}:${r.id}`) ?? null,
                    };
                });
            const areas: SunRow[] = f.outdoor
                .filter(a => result.areas.has(a.id))
                .map(a => ({
                    kind: 'outdoor' as const,
                    floor: f.id,
                    id: a.id,
                    name: areaName(a),
                    dirs: [],
                    roof: false,
                    hatch: false,
                    open: true,
                    day: result.areas.get(a.id) ?? null,
                }));
            return {
                id: f.id,
                name: f.name,
                rows: [...rooms.filter(r => r.day), ...areas, ...rooms.filter(r => !r.day)],
            };
        })
        .filter(f => f.rows.length);
}

/** "5 h 40 min", "3 h", "35 min", "no sun": to 10 minutes, or to the minute. */
export function duration(minutes: number, t: T, exact = false): string {
    if (minutes <= 0) {
        return t('sun_none');
    }
    const m = exact ? Math.round(minutes) : Math.round(minutes / 10) * 10;
    const h = Math.floor(m / 60);
    return !h ? t('sun_m', { m }) : m % 60 ? t('sun_hm', { h, m: m % 60 }) : t('sun_h', { h });
}

/** Local midnight of a day "YYYY-MM-DD". */
export function dayStart(value: string): number | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) {
        return null;
    }
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** The day of a local midnight as "YYYY-MM-DD" (the date field). */
export function dayValue(start: number): string {
    const d = new Date(start);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today(now = Date.now()): number {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

export interface SunFormHost {
    t: T;
    lang: string;
    /** Local midnight of the day shown. */
    day: number;
    setDay(start: number): void;
    /** null: no place known (latitude and longitude). */
    floors: SunFloorRows[] | null;
    /** Sunrise and sunset; `up` false: the sun does not rise that day (true without both: it does not set). */
    rise: number | null;
    set: number | null;
    up: boolean;
    /** Houses and trees of the surroundings: null without any, else whether they count. */
    surroundings: boolean | null;
    setSurroundings(on: boolean): void;
    /** A boat's heading from its compass (°), counted as if it kept it all day; null: none. */
    heading: number | null;
    show(row: SunRow): void;
}

/** The day's strip: night dark, the daylight light, the sun yellow by its share; lines at 6, 12 and 18 o'clock. */
function strip(row: SunRow, host: SunFormHost, steps: SunResult['steps'] | null): TemplateResult {
    const x = (t: number): number => (t - host.day) / 300_000;
    const day = row.day;
    const light =
        host.rise !== null || host.set !== null
            ? [x(host.rise ?? host.day), x(host.set ?? host.day + 86_400_000)]
            : host.up
              ? [0, 288]
              : null;
    return html`<svg
        class="fp3d-sun-strip"
        viewBox="0 0 288 12"
        preserveAspectRatio="none"
        aria-hidden="true"
    >
        <rect
            class="fp3d-sun-night"
            x="0"
            y="0"
            width="288"
            height="12"
        />
        ${light ? svg`<rect class="fp3d-sun-light" x=${light[0]} y="0" width=${Math.max(0, light[1] - light[0])} height="12" />` : nothing}
        ${
            day && steps
                ? day.slots.map((v, i) =>
                      v > 0
                          ? svg`<rect class="fp3d-sun-lit" x=${x(steps[i].t) - 1} y="1.5" width="2.05" height="9" opacity=${(0.25 + 0.75 * v).toFixed(2)} />`
                          : nothing,
                  )
                : nothing
        }
        ${[72, 144, 216].map(h => svg`<line class="fp3d-sun-tick" x1=${h} y1="0" x2=${h} y2="12" />`)}
    </svg>`;
}

/** ⚙ Settings → ☀ Sun hours. */
export function sunForm(host: SunFormHost, result: SunResult | null): TemplateResult {
    const { t } = host;
    const clock = new Intl.DateTimeFormat(host.lang, { hour: '2-digit', minute: '2-digit' });
    const dayName = new Intl.DateTimeFormat(host.lang, { day: 'numeric', month: 'long' });
    const year = new Date(host.day).getFullYear();
    const now = today();
    const presets: [number, string][] = [
        [now, t('sun_today')],
        ...[
            [2, 21],
            [5, 21],
            [11, 21],
        ].map(([m, d]): [number, string] => {
            const start = new Date(year, m, d).getTime();
            return [start, dayName.format(start)];
        }),
    ];
    const len = host.rise !== null && host.set !== null ? duration((host.set - host.rise) / 60_000, t, true) : null;
    const sky = !host.up
        ? t('sun_polar_night')
        : host.rise === null || host.set === null
          ? t('sun_midnight_sun')
          : t('sun_rise_set', { rise: clock.format(host.rise), set: clock.format(host.set), len: len ?? '' });
    return html`<section class="fp3d-sun">
        <p class="fp3d-sub">${t('sun_intro')}</p>
        <div class="fp3d-sun-days">
            ${presets.map(
                ([start, label]) =>
                    html`<button
                        class="fp3d-chip ${start === host.day ? 'fp3d-on' : ''}"
                        @click=${() => host.setDay(start)}
                    >
                        ${label}
                    </button>`,
            )}
            <input
                type="date"
                .value=${dayValue(host.day)}
                aria-label=${t('sun_day')}
                @change=${(e: Event) => {
                    const start = dayStart((e.target as HTMLInputElement).value);
                    if (start !== null) {
                        host.setDay(start);
                    }
                }}
            />
        </div>
        ${
            host.floors === null
                ? html`<p class="fp3d-warn">${t('sun_no_place')}</p>`
                : html`<p class="fp3d-sun-sky">☀ ${sky}</p>
                      ${host.heading === null ? nothing : html`<p class="fp3d-sub">${t('sun_heading', { deg: host.heading })}</p>`}
                      ${
                          host.surroundings === null
                              ? nothing
                              : html`<label class="fp3d-check fp3d-wide"
                                    ><input
                                        type="checkbox"
                                        .checked=${host.surroundings}
                                        @change=${(e: Event) => host.setSurroundings((e.target as HTMLInputElement).checked)}
                                    />
                                    ${t('sun_surroundings')}</label
                                >`
                      }
                      ${
                          host.floors.length
                              ? host.floors.map(
                                    f =>
                                        html`<h4 class="fp3d-la-floor">${f.name}</h4>
                                            <div class="fp3d-sun-rows">
                                                <div class="fp3d-sun-row fp3d-la-headrow">
                                                    <span>${t('la_col_room')}</span><span>${t('sun_col_windows')}</span
                                                    ><span class="fp3d-la-num">${t('sun_col_sun')}</span
                                                    ><span class="fp3d-sun-hours"
                                                        ><span>0</span><span>6</span><span>12</span><span>18</span
                                                        ><span>24</span></span
                                                    >
                                                </div>
                                                ${f.rows.map(
                                                    r =>
                                                        html`<div
                                                            class="fp3d-sun-row ${r.day?.minutes ? '' : 'fp3d-la-zero'}"
                                                        >
                                                            <button
                                                                class="fp3d-la-name"
                                                                title=${t('la_show')}
                                                                @click=${() => host.show(r)}
                                                            >
                                                                ${r.name}
                                                            </button>
                                                            <span class="fp3d-la-note"
                                                                >${
                                                                    r.open
                                                                        ? t('sun_outside')
                                                                        : !r.day
                                                                          ? t('sun_no_window')
                                                                          : [
                                                                                ...r.dirs.map(d => t(`compass_${d}`)),
                                                                                ...(r.roof
                                                                                    ? [t('sun_roof_window')]
                                                                                    : []),
                                                                                ...(r.hatch ? [t('sun_hatch')] : []),
                                                                            ].join(', ')
                                                                }</span
                                                            >
                                                            <span
                                                                class="fp3d-la-num fp3d-la-living"
                                                                title=${
                                                                    r.day?.first != null && r.day.last != null
                                                                        ? t('sun_from_to', {
                                                                              from: clock.format(r.day.first - 300_000),
                                                                              to: clock.format(r.day.last + 300_000),
                                                                          })
                                                                        : ''
                                                                }
                                                                >${r.day ? duration(r.day.minutes, t) : ''}</span
                                                            >
                                                            ${strip(r, host, result?.steps ?? null)}
                                                        </div>`,
                                                )}
                                            </div>`,
                                )
                              : html`<p class="fp3d-sub">${t('sun_no_rooms')}</p>`
                      }`
        }
        <p class="fp3d-sub">${t('sun_hint')}</p>
    </section>`;
}
