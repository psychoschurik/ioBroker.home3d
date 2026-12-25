// The furniture builder in the editor (Baukasten): 🛠 at the top of the furniture library, ⚙ → 🛠, or "Change in the
// builder" at a placed piece. The kind, the measures in centimetres, fronts, base, handles and colours, with a picture
// that follows every change (kit-data.ts builds the parts). Patch `furnitureKit` in tasks.ts puts this into the editor.
import { html, nothing, type TemplateResult } from 'lit';
import {
    KIT_BASES,
    KIT_COLORS,
    KIT_HANDLES,
    KIT_INSETS,
    KIT_KINDS,
    KIT_LIGHTS,
    KIT_ROW_SPLIT,
    KIT_ROWS,
    KIT_ROWS_MAX,
    KIT_STANDS,
    KIT_TOPS,
    KIT_UNITS,
    type KitKind,
    type KitKitchen,
    type KitLight,
    type KitRecipe,
    type KitRow,
    type KitRowKind,
    type KitUnit,
    rowsUsed,
} from './kit-data';

type T = (key: string, vars?: Record<string, string | number>) => string;

export interface KitFormHost {
    t: T;
    recipe: KitRecipe;
    /** The piece being changed; null: a new one. */
    id: string | null;
    /** The project's own pieces, to open one. */
    pieces: { id: string; name: string }[];
    /** How many pieces of it stand in this plan. */
    placed: number;
    /** The picture of the piece as it is now (null while it is drawn). */
    picture: string | null;
    busy: boolean;
    error: string | null;
    /** The delete button was pressed once: it asks again. */
    sure: boolean;
    set(change: Partial<KitRecipe>): void;
    kind(kind: KitKind): void;
    light(light: KitLight): void;
    unit(unit: KitUnit): void;
    open(id: string | null): void;
    save(place: boolean): void;
    remove(): void;
}

const chip = (on: boolean, label: string, click: () => void): TemplateResult =>
    html`<button
        class="fp3d-chip ${on ? 'fp3d-on' : ''}"
        @click=${click}
    >
        ${label}
    </button>`;

function chips<V extends string>(
    t: T,
    title: string,
    list: readonly V[],
    value: V,
    key: (v: V) => string,
    set: (v: V) => void,
): TemplateResult {
    return html`<div class="fp3d-kit-row">
        <span class="fp3d-kit-label">${title}</span>
        <div class="fp3d-sun-days">${list.map(v => chip(v === value, t(key(v)), () => set(v)))}</div>
    </div>`;
}

function count(label: string, value: number, max: number, set: (v: number) => void): TemplateResult {
    return html`<label class="fp3d-field"
        >${label}
        <input
            type="number"
            min="0"
            max=${max}
            step="1"
            .value=${String(value)}
            @change=${(e: Event) => set(Math.round(Number((e.target as HTMLInputElement).value) || 0))}
    /></label>`;
}

function color(t: T, label: string, value: string, set: (v: string) => void): TemplateResult {
    const own = value.startsWith('#');
    return html`<label class="fp3d-field"
        >${label}
        <span class="fp3d-kit-color">
            <select
                @change=${(e: Event) => {
                    const v = (e.target as HTMLSelectElement).value;
                    set(v === 'own' ? '#8a6f52' : v);
                }}
            >
                ${KIT_COLORS.map(
                    c =>
                        html`<option
                            value=${c}
                            ?selected=${c === value}
                        >
                            ${t(`kit_c_${c}`)}
                        </option>`,
                )}
                <option
                    value="own"
                    ?selected=${own}
                >
                    ${t('kit_c_own')}
                </option>
            </select>
            ${
                own
                    ? html`<input
                          type="color"
                          .value=${value}
                          @change=${(e: Event) => set((e.target as HTMLInputElement).value)}
                      />`
                    : nothing
            }
        </span></label
    >`;
}

/** The labels of the two colours by kind: what the body and the front are on it. */
const COLOR_LABELS: Record<KitKind, [string, string | null]> = {
    cabinet: ['kit_body', 'kit_front'],
    kitchen: ['kit_body', 'kit_front'],
    shelf: ['kit_body', 'kit_boards'],
    table: ['kit_stand', 'kit_top'],
    lamp: ['kit_stand', 'kit_shade'],
    device: ['kit_body', null],
};

/** A measure in centimetres, to the millimetre. */
function measure(label: string, value: number, max: number, set: (v: number) => void): TemplateResult {
    return html`<label class="fp3d-field"
        >${label}
        <input
            type="number"
            min="0"
            max=${max}
            step="0.1"
            .value=${String(value)}
            @change=${(e: Event) => set(Number((e.target as HTMLInputElement).value) || 0)}
    /></label>`;
}

const row = (kind: KitRowKind, h = 0, n = 1): KitRow => ({ kind, h, n });
/** Common fronts to start from, by unit. */
const FRONTS: Record<KitUnit, KitRow[][]> = {
    base: [
        [row('drawer', 15), row('door')],
        [row('door')],
        [row('drawer', 15), row('drawer'), row('drawer')],
        Array.from({ length: 5 }, () => row('drawer')),
        [row('panel', 15), row('door', 0, 2)],
        [row('oven', 60), row('drawer')],
        [row('dishwasher')],
    ],
    wall: [[row('door')], [row('door', 0, 2)], [row('flap')], [row('flap'), row('flap')], [row('open')]],
    tall: [
        [row('flap', 40), row('door'), row('door'), row('drawer', 30)],
        [row('door'), row('door')],
        [row('door'), row('oven', 60), row('drawer', 30), row('drawer', 30)],
    ],
};

/** A front in words: "Drawer + 2 × Door". */
function frontText(t: T, rows: KitRow[]): string {
    const out: { kind: KitRowKind; n: number }[] = [];
    for (const v of rows) {
        const last = out.at(-1);
        if (last?.kind === v.kind) {
            last.n += v.n;
        } else {
            out.push({ kind: v.kind, n: v.n });
        }
    }
    return out.map(v => `${v.n > 1 ? `${v.n} × ` : ''}${t(`kit_row_${v.kind}`)}`).join(' + ');
}

const splits = (kind: KitRowKind): boolean => kind !== 'oven' && kind !== 'dishwasher' && kind !== 'open';

/** A kitchen unit's own fields: its front row by row, plinth, worktop, fillers. */
function kitchenFields(host: KitFormHost, k: KitKitchen): TemplateResult {
    const { t } = host;
    const set = (change: Partial<KitKitchen>): void => host.set({ kitchen: { ...k, ...change } });
    const change = (i: number, v: Partial<KitRow>): void =>
        set({ rows: k.rows.map((old, j) => (j === i ? { ...old, ...v } : old)) });
    const up = (i: number): void => {
        const rows = [...k.rows];
        [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
        set({ rows });
    };
    const now = JSON.stringify(k.rows);
    const { used, room } = rowsUsed(host.recipe);
    return html`<div class="fp3d-kit-row">
            <span class="fp3d-kit-label">${t('kit_rows')}</span>
            <div class="fp3d-sun-days">
                ${FRONTS[k.unit].map(rows => chip(JSON.stringify(rows) === now, frontText(t, rows), () => set({ rows })))}
            </div>
        </div>
        <div class="fp3d-kit-rows">
            ${k.rows.length ? html`<span>${t('kit_kind')}</span><span>${t('kit_h')}</span><span>${t('kit_row_n')}</span>` : nothing}
            ${k.rows.map(
                (v, i) =>
                    html`<select
                            aria-label=${t('kit_kind')}
                            @change=${(e: Event) => change(i, { kind: (e.target as HTMLSelectElement).value as KitRowKind })}
                        >
                            ${KIT_ROWS.map(
                                kind =>
                                    html`<option
                                        value=${kind}
                                        .selected=${kind === v.kind}
                                    >
                                        ${t(`kit_row_${kind}`)}
                                    </option>`,
                            )}
                        </select>
                        <input
                            type="number"
                            min="0"
                            max="300"
                            step="0.1"
                            aria-label=${t('kit_h')}
                            title=${t('kit_h')}
                            placeholder=${t('kit_row_rest')}
                            .value=${v.h ? String(v.h) : ''}
                            @change=${(e: Event) => change(i, { h: Number((e.target as HTMLInputElement).value) || 0 })}
                        />
                        <select
                            aria-label=${t('kit_row_n')}
                            title=${t('kit_row_n')}
                            ?disabled=${!splits(v.kind)}
                            @change=${(e: Event) => change(i, { n: Number((e.target as HTMLSelectElement).value) })}
                        >
                            ${Array.from(
                                { length: KIT_ROW_SPLIT },
                                (_, n) =>
                                    html`<option
                                        value=${n + 1}
                                        .selected=${n + 1 === v.n}
                                    >
                                        ${n + 1} ×
                                    </option>`,
                            )}
                        </select>
                        <button
                            class="fp3d-btn"
                            title=${t('kit_row_up')}
                            aria-label=${t('kit_row_up')}
                            ?disabled=${!i}
                            @click=${() => up(i)}
                        >
                            ↑
                        </button>
                        <button
                            class="fp3d-btn"
                            title=${t('kit_delete')}
                            aria-label=${t('kit_delete')}
                            @click=${() => set({ rows: k.rows.filter((_, j) => j !== i) })}
                        >
                            ✕
                        </button>`,
            )}
            <button
                class="fp3d-btn fp3d-kit-add"
                ?disabled=${k.rows.length >= KIT_ROWS_MAX}
                @click=${() => set({ rows: [...k.rows, row('drawer')] })}
            >
                + ${t('kit_row_add')}
            </button>
            ${
                k.rows.length
                    ? html`<p class="fp3d-sub fp3d-kit-used ${used > room ? 'fp3d-warn' : ''}">
                          ${t('kit_rows_used')}: ${used} / ${room} cm
                      </p>`
                    : nothing
            }
        </div>
        ${
            k.unit === 'base'
                ? chips(
                      t,
                      t('kit_top_color'),
                      ['own', 'none'] as const,
                      k.ownTop ? 'own' : 'none',
                      v => `kit_plate_${v}`,
                      v => set({ ownTop: v === 'own' }),
                  )
                : nothing
        }
        ${k.ownTop ? nothing : html`<p class="fp3d-sub">${t('kit_plate_hint')}</p>`}
        ${
            k.plinth
                ? chips(
                      t,
                      t('kit_plinth_color'),
                      ['own', 'none'] as const,
                      k.ownPlinth ? 'own' : 'none',
                      v => `kit_foot_${v}`,
                      v => set({ ownPlinth: v === 'own' }),
                  )
                : nothing
        }
        ${k.ownPlinth ? nothing : html`<p class="fp3d-sub">${t('kit_foot_hint')}</p>`}
        ${
            k.unit === 'base' && k.ownTop
                ? chips(
                      t,
                      t('kit_inset'),
                      KIT_INSETS,
                      k.inset,
                      v => `kit_inset_${v}`,
                      v => set({ inset: v }),
                  )
                : nothing
        }
        <div class="fp3d-form">
            ${
                k.unit === 'wall'
                    ? measure(t('kit_y'), k.y, 300, v => set({ y: v }))
                    : measure(t('kit_plinth'), k.plinth, 40, v => set({ plinth: v }))
            }
            ${
                k.plinth && k.ownPlinth
                    ? html`${measure(`${t('kit_plinth_color')}: ${t('kit_over_l')}`, k.plinthL, 300, v => set({ plinthL: v }))}
                      ${measure(`${t('kit_plinth_color')}: ${t('kit_over_r')}`, k.plinthR, 300, v => set({ plinthR: v }))}`
                    : nothing
            }
            ${
                k.unit === 'base'
                    ? html`${measure(t('kit_worktop'), k.worktop, 15, v => set({ worktop: v }))}
                      ${measure(t('kit_overhang'), k.overhang, 40, v => set({ overhang: v }))}
                      ${
                          k.ownTop
                              ? html`${measure(t('kit_over_l'), k.overL, 300, v => set({ overL: v }))}
                                ${measure(t('kit_over_r'), k.overR, 300, v => set({ overR: v }))}`
                              : nothing
                      }`
                    : nothing
            }
            ${
                k.inset === 'sink'
                    ? html`${measure(t('kit_drain_l'), k.drainL, 150, v => set({ drainL: v }))}
                      ${measure(t('kit_drain_r'), k.drainR, 150, v => set({ drainR: v }))}`
                    : nothing
            }
            ${measure(t('kit_fill_l'), k.fillL, 60, v => set({ fillL: v }))}
            ${measure(t('kit_fill_r'), k.fillR, 60, v => set({ fillR: v }))}
            ${k.plinth && k.ownPlinth ? color(t, t('kit_plinth_color'), k.plinthColor, v => set({ plinthColor: v })) : nothing}
            ${k.worktop && k.ownTop ? color(t, t('kit_top_color'), k.topColor, v => set({ topColor: v })) : nothing}
        </div>
        <p class="fp3d-sub">${t('kit_fill_hint')}</p>`;
}

/** How the handles of a kitchen unit's doors sit. */
function gripFields(host: KitFormHost, k: KitKitchen): TemplateResult {
    const { t } = host;
    const doors = k.rows.filter(v => v.kind === 'door');
    const set = (change: Partial<KitKitchen>): void => host.set({ kitchen: { ...k, ...change } });
    return html`${
        doors.length
            ? chips(
                  t,
                  t('kit_grip'),
                  ['upright', 'across'] as const,
                  k.gripAcross ? 'across' : 'upright',
                  v => `kit_grip_${v}`,
                  v => set({ gripAcross: v === 'across' }),
              )
            : nothing
    }
    ${
        !k.gripAcross && doors.some(v => v.n === 1)
            ? chips(
                  t,
                  t('kit_grip_side'),
                  ['left', 'right'] as const,
                  k.gripLeft ? 'left' : 'right',
                  v => `kit_grip_${v}`,
                  v => set({ gripLeft: v === 'left' }),
              )
            : nothing
    }`;
}

export function kitForm(host: KitFormHost): TemplateResult {
    const { t, recipe: r } = host;
    const size = (key: 'w' | 'd' | 'h', max: number): TemplateResult =>
        html`<label class="fp3d-field"
            >${t(`kit_${key}`)}
            <input
                type="number"
                min="2"
                max=${max}
                step=${r.kind === 'kitchen' ? '0.1' : '1'}
                .value=${String(r[key])}
                @change=${(e: Event) => host.set({ [key]: Number((e.target as HTMLInputElement).value) || r[key] })}
        /></label>`;
    const [bodyKey, frontKey] = COLOR_LABELS[r.kind];
    return html`<section class="fp3d-kit">
        <p class="fp3d-sub">${t('kit_intro')}</p>
        ${
            host.pieces.length
                ? html`<div class="fp3d-kit-row">
                      <span class="fp3d-kit-label">${t('kit_mine')}</span>
                      <div class="fp3d-sun-days">
                          ${chip(!host.id, `+ ${t('kit_new')}`, () => host.open(null))}
                          ${host.pieces.map(p => chip(p.id === host.id, p.name, () => host.open(p.id)))}
                      </div>
                  </div>`
                : nothing
        }
        <div class="fp3d-kit-body">
            <div class="fp3d-kit-pic">
                ${
                    host.picture
                        ? html`<img
                              src=${host.picture}
                              alt=""
                          />`
                        : nothing
                }
            </div>
            <div class="fp3d-kit-fields">
                ${chips(
                    t,
                    t('kit_kind'),
                    KIT_KINDS,
                    r.kind,
                    k => `kit_kind_${k}`,
                    k => host.kind(k),
                )}
                ${
                    r.kind === 'lamp'
                        ? chips(
                              t,
                              t('kit_kind_lamp'),
                              KIT_LIGHTS,
                              r.light,
                              l => `kit_light_${l}`,
                              l => host.light(l),
                          )
                        : nothing
                }
                ${
                    r.kitchen
                        ? chips(
                              t,
                              t('kit_unit'),
                              KIT_UNITS,
                              r.kitchen.unit,
                              u => `kit_unit_${u}`,
                              u => host.unit(u),
                          )
                        : nothing
                }
                <div class="fp3d-form">
                    <label class="fp3d-field fp3d-wide"
                        >${t('kit_name')}
                        <input
                            type="text"
                            maxlength="60"
                            .value=${r.name}
                            placeholder=${t(`kit_kind_${r.kind}`)}
                            @change=${(e: Event) => host.set({ name: (e.target as HTMLInputElement).value })}
                    /></label>
                    ${size('w', 400)} ${size('d', 200)} ${size('h', 300)}
                    ${
                        r.kind === 'cabinet'
                            ? html`${count(t('kit_doors'), r.doors, 6, v => host.set({ doors: v }))}
                              ${count(t('kit_drawers'), r.drawers, 6, v => host.set({ drawers: v }))}`
                            : nothing
                    }
                    ${r.kind === 'shelf' ? count(t('kit_boards'), r.boards, 12, v => host.set({ boards: v })) : nothing}
                </div>
                ${r.kitchen ? kitchenFields(host, r.kitchen) : nothing}
                ${
                    r.kind === 'cabinet' || r.kind === 'shelf'
                        ? chips(
                              t,
                              t('kit_base'),
                              KIT_BASES,
                              r.base,
                              b => `kit_base_${b}`,
                              b => host.set({ base: b }),
                          )
                        : nothing
                }
                ${
                    (r.kind === 'cabinet' && r.doors + r.drawers > 0) || r.kind === 'kitchen'
                        ? chips(
                              t,
                              t('kit_handle'),
                              KIT_HANDLES,
                              r.handle,
                              h => `kit_handle_${h}`,
                              h => host.set({ handle: h }),
                          )
                        : nothing
                }
                ${r.kitchen && r.handle !== 'none' ? gripFields(host, r.kitchen) : nothing}
                ${
                    r.kind === 'table'
                        ? html`${chips(
                              t,
                              t('kit_top'),
                              KIT_TOPS,
                              r.top,
                              v => `kit_top_${v}`,
                              v => host.set({ top: v }),
                          )}
                          ${chips(
                              t,
                              t('kit_stand'),
                              KIT_STANDS,
                              r.stand,
                              v => `kit_stand_${v}`,
                              v => host.set({ stand: v }),
                          )}`
                        : nothing
                }
                ${
                    r.kind === 'shelf'
                        ? html`<label class="fp3d-check"
                              ><input
                                  type="checkbox"
                                  .checked=${r.back}
                                  @change=${(e: Event) => host.set({ back: (e.target as HTMLInputElement).checked })}
                              />
                              ${t('kit_back')}</label
                          >`
                        : nothing
                }
                ${
                    r.kind === 'device'
                        ? html`<label class="fp3d-check"
                                  ><input
                                      type="checkbox"
                                      .checked=${r.screen}
                                      @change=${(e: Event) => host.set({ screen: (e.target as HTMLInputElement).checked })}
                                  />
                                  ${t('kit_screen')}</label
                              ><label class="fp3d-check"
                                  ><input
                                      type="checkbox"
                                      .checked=${r.wall}
                                      @change=${(e: Event) => host.set({ wall: (e.target as HTMLInputElement).checked })}
                                  />
                                  ${t('kit_wall')}</label
                              >`
                        : nothing
                }
                <div class="fp3d-form">
                    ${color(t, t(bodyKey), r.body, v => host.set({ body: v }))}
                    ${frontKey ? color(t, t(frontKey), r.front, v => host.set({ front: v })) : nothing}
                </div>
            </div>
        </div>
        ${host.id && host.placed ? html`<p class="fp3d-sub">${t('kit_placed', { n: host.placed })}</p>` : nothing}
        ${host.error ? html`<p class="fp3d-warn">${host.error}</p>` : nothing}
        <div class="fp3d-actions">
            ${
                host.id
                    ? html`<button
                          class="fp3d-btn ${host.sure ? 'fp3d-danger' : ''}"
                          ?disabled=${host.busy}
                          @click=${() => host.remove()}
                      >
                          ${host.sure ? t('kit_delete_sure') : t('kit_delete')}
                      </button>`
                    : nothing
            }
            <button
                class="fp3d-btn"
                ?disabled=${host.busy}
                @click=${() => host.save(false)}
            >
                ${t('kit_save')}
            </button>
            <button
                class="fp3d-btn fp3d-primary"
                ?disabled=${host.busy}
                @click=${() => host.save(true)}
            >
                ${t('kit_place')}
            </button>
        </div>
    </section>`;
}
