// The furniture builder in the editor (Baukasten): 🛠 at the top of the furniture library, ⚙ → 🛠, or "Change in the
// builder" at a placed piece. The kind, the measures in centimetres, fronts, base, handles and colours, with a picture
// that follows every change (kit-data.ts builds the parts). Patch `furnitureKit` in tasks.ts puts this into the editor.
import { html, nothing, type TemplateResult } from 'lit';
import {
    KIT_BASES,
    KIT_COLORS,
    KIT_HANDLES,
    KIT_KINDS,
    KIT_LIGHTS,
    KIT_STANDS,
    KIT_TOPS,
    type KitKind,
    type KitLight,
    type KitRecipe,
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
    shelf: ['kit_body', 'kit_boards'],
    table: ['kit_stand', 'kit_top'],
    lamp: ['kit_stand', 'kit_shade'],
    device: ['kit_body', null],
};

export function kitForm(host: KitFormHost): TemplateResult {
    const { t, recipe: r } = host;
    const size = (key: 'w' | 'd' | 'h', max: number): TemplateResult =>
        html`<label class="fp3d-field"
            >${t(`kit_${key}`)}
            <input
                type="number"
                min="2"
                max=${max}
                step="1"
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
                    r.kind === 'cabinet' && r.doors + r.drawers > 0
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
