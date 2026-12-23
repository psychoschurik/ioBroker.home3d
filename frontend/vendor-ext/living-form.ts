// The living area in the editor: ⚙ Settings → 📐 Living area lists it room by room and floor by floor (living-area.ts)
// and opens the plan on paper (plan-print.ts); the forms of a room and of a balcony or terrace show what of it counts
// and let that be set by hand, the floor's page the floor's and the house's sum. Patch `livingArea` in tasks.ts puts
// this into the editor.
import { html, nothing, type TemplateResult } from 'lit';
import {
    OUTDOOR_LIVING,
    OUTDOOR_SHARES,
    ROOM_SHARES,
    notLivingByName,
    type AreaRow,
    type PlanAreas,
} from './living-area';

type T = (key: string, vars?: Record<string, string | number>) => string;

export interface LivingHost {
    areas: PlanAreas;
    t: T;
    /** An area with its unit. */
    area(v: number): string;
    /** The name of a row (an area without a name: its kind). */
    label(row: AreaRow): string;
    /** Goes to the room or area in the plan. */
    show(row: AreaRow): void;
    print(): void;
}

/** How a row counts, in words: "in full", "half", "3.2 m² under 2 m half · 1.1 m² stairs not". */
export function rowNote(row: AreaRow, t: T, area: (v: number) => string): string {
    if (row.kind === 'outdoor') {
        return t(
            row.share === 0 ? 'la_not' : row.share === 0.5 ? 'la_half' : row.share === 0.25 ? 'la_quarter' : 'la_full',
        );
    }
    if (row.share === 0) {
        return t(row.why === 'name' ? 'la_by_name' : 'la_not');
    }
    const parts = [
        row.share === 0.5 ? t('la_half') : '',
        row.low ? t('la_low', { a: area(row.low) }) : '',
        row.none ? t('la_under1', { a: area(row.none) }) : '',
        row.stairs ? t('la_stairs', { a: area(row.stairs) }) : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : t('la_full');
}

/** ⚙ Settings → 📐 Living area. */
export function livingForm(host: LivingHost): TemplateResult {
    const { t, area, areas } = host;
    const floors = areas.floors.filter(f => f.rows.length);
    return html`<section class="fp3d-la">
        <p class="fp3d-sub">${t('la_intro')}</p>
        ${
            floors.length
                ? floors.map(
                      f =>
                          html`<h4 class="fp3d-la-floor">${f.name}</h4>
                              <div class="fp3d-la-rows">
                                  <div class="fp3d-la-row fp3d-la-headrow">
                                      <span>${t('la_col_room')}</span><span>${t('la_col_counts')}</span
                                      ><span class="fp3d-la-num">${t('la_col_net')}</span
                                      ><span class="fp3d-la-num">${t('la_col_living')}</span>
                                  </div>
                                  ${f.rows.map(
                                      r =>
                                          html`<div class="fp3d-la-row ${r.living ? '' : 'fp3d-la-zero'}">
                                              <button
                                                  class="fp3d-la-name"
                                                  title=${t('la_show')}
                                                  @click=${() => host.show(r)}
                                              >
                                                  ${host.label(r)}
                                              </button>
                                              <span class="fp3d-la-note">${rowNote(r, t, area)}</span>
                                              <span class="fp3d-la-num">${area(r.net)}</span>
                                              <span class="fp3d-la-num fp3d-la-living">${area(r.living)}</span>
                                          </div>`,
                                  )}
                                  <div class="fp3d-la-row fp3d-la-sum">
                                      <span>${t('la_floor_sum', { floor: f.name })}</span><span></span
                                      ><span class="fp3d-la-num">${area(f.net)}</span
                                      ><span class="fp3d-la-num fp3d-la-living">${area(f.living)}</span>
                                  </div>
                              </div>`,
                  )
                : html`<p class="fp3d-sub">${t('la_none')}</p>`
        }
        ${
            floors.length > 1
                ? html`<div class="fp3d-la-row fp3d-la-sum fp3d-la-total">
                      <span>${t('la_total')}</span><span></span><span class="fp3d-la-num">${area(areas.net)}</span
                      ><span class="fp3d-la-num fp3d-la-living">${area(areas.living)}</span>
                  </div>`
                : nothing
        }
        <div class="fp3d-actions">
            <button
                class="fp3d-btn fp3d-primary"
                @click=${() => host.print()}
            >
                🖨 ${t('la_print')}
            </button>
        </div>
        <p class="fp3d-sub">${t('la_print_hint')}</p>
    </section>`;
}

const shareValue = (v: string): number | null => (v === '' ? null : Number(v));

/** In the room's form: its living area and how it counts. */
export function roomLiving(
    row: AreaRow | null,
    room: { name: string; living?: number | null },
    admin: boolean,
    t: T,
    area: (v: number) => string,
    set: (share: number | null) => void,
): TemplateResult {
    const auto = notLivingByName(room.name) ? 'la_auto_no' : 'la_auto_yes';
    const names: Record<number, string> = { 1: 'la_share_full', 0.5: 'la_share_half', 0: 'la_share_none' };
    return html`<div class="fp3d-form fp3d-la-room">
        <label class="fp3d-field fp3d-wide"
            >${t('la_share')}
            <select
                ?disabled=${!admin}
                @change=${(e: Event) => set(shareValue((e.target as HTMLSelectElement).value))}
            >
                <option
                    value=""
                    ?selected=${typeof room.living !== 'number'}
                >
                    ${t(auto)}
                </option>
                ${ROOM_SHARES.map(
                    v =>
                        html`<option
                            value=${String(v)}
                            ?selected=${room.living === v}
                        >
                            ${t(names[v])}
                        </option>`,
                )}
            </select></label
        >
        ${row ? html`<p class="fp3d-sub fp3d-wide">${t('la_line', { a: area(row.living) })} · ${rowNote(row, t, area)}</p>` : nothing}
    </div>`;
}

/** In the form of a balcony or a terrace (inside its grid): its living area and how it counts. */
export function outdoorLiving(
    row: AreaRow | null,
    a: { type: string; living?: number | null },
    admin: boolean,
    t: T,
    area: (v: number) => string,
    set: (share: number | null) => void,
): TemplateResult | typeof nothing {
    if (!OUTDOOR_LIVING.includes(a.type)) {
        return nothing;
    }
    const names: Record<number, string> = { 0.25: 'la_share_quarter', 0.5: 'la_share_half_out', 0: 'la_share_none' };
    return html`<label class="fp3d-field fp3d-wide"
            >${t('la_share')}
            <select
                ?disabled=${!admin}
                @change=${(e: Event) => set(shareValue((e.target as HTMLSelectElement).value))}
            >
                ${OUTDOOR_SHARES.map(
                    v =>
                        html`<option
                            value=${v === 0.25 ? '' : String(v)}
                            ?selected=${v === 0.25 ? typeof a.living !== 'number' || a.living === 0.25 : a.living === v}
                        >
                            ${t(names[v])}
                        </option>`,
                )}
            </select></label
        >
        ${row ? html`<p class="fp3d-sub fp3d-wide">${t('la_line', { a: area(row.living) })} · ${rowNote(row, t, area)}</p>` : nothing}`;
}

/** On the floor's page: the floor's and the house's living area. */
export function floorLiving(
    floor: { living: number } | null,
    total: number,
    t: T,
    area: (v: number) => string,
    open: () => void,
): TemplateResult {
    return html`<p class="fp3d-sub fp3d-wide fp3d-la-floorline">
        ${t('la_floor_line', { a: area(floor?.living ?? 0), b: area(total) })}
        <button
            class="fp3d-linkbtn"
            @click=${open}
        >
            📐 ${t('la_title')}
        </button>
    </p>`;
}
