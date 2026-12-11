// The editor's fields of a row of spots (spot-rows.ts): spots per row, rows, the distances, and the colour they shine
// in – the light's own (a colour light) or a fixed one (the field `glow_color` every lamp has).
import { html, nothing, type TemplateResult } from 'lit';
import {
    isSpotRow,
    MAX_SPOT_ROWS,
    MAX_SPOTS,
    spotGrid,
    withCount,
    withGap,
    withRowGap,
    withRows,
    type SpotItem,
} from './spot-rows';

/** Light colours offered at once: whites of three temperatures and a few colours (more with the colour picker). */
export const SPOT_COLORS: readonly [string, string][] = [
    ['spot_color_warm', '#ffd9a0'],
    ['spot_color_neutral', '#fff1dc'],
    ['spot_color_cold', '#e3edff'],
    ['spot_color_red', '#ff3b30'],
    ['spot_color_amber', '#ff9f0a'],
    ['spot_color_green', '#30d158'],
    ['spot_color_blue', '#2f7bff'],
    ['spot_color_violet', '#bf5af2'],
];

export type SpotPatch = Partial<SpotItem> & { glow_color?: string | null };

export interface SpotFormOptions {
    f: SpotItem & { glow_color?: string | null };
    admin: boolean;
    t: (key: string, vars?: Record<string, string | number>) => string;
    /** The editor's number field (label, value, what to do with a new one, step, minimum). */
    num: (label: string, value: number, set: (v: number) => void, step: number, min: number) => unknown;
    /** The editor's length field (metres, or feet and inches). */
    len: (label: string, value: number, set: (v: number) => void, step: number, min: number) => unknown;
    set: (patch: SpotPatch) => void;
}

export function spotForm(o: SpotFormOptions): TemplateResult | typeof nothing {
    if (!isSpotRow(o.f.type)) {
        return nothing;
    }
    const g = spotGrid(o.f);
    const own = o.f.glow_color ?? null;
    const floor = o.f.type === 'lamp_spots_floor';
    return html`<div class="fp3d-edge-box fp3d-spots">
        <h4>💡 ${o.t(floor ? 'furn_lamp_spots_floor' : 'furn_lamp_spots')}</h4>
        <div class="fp3d-form">
            ${o.num(o.t('spots_per_row'), g.cols, v => o.set(withCount(o.f, Math.min(MAX_SPOTS, v))), 1, 1)}
            ${o.num(o.t('spots_rows_n'), g.rows, v => o.set(withRows(o.f, Math.min(MAX_SPOT_ROWS, v))), 1, 1)}
            ${o.len(o.t('spots_gap'), g.gapX, v => o.set(withGap(o.f, v)), 0.05, 0.05)}
            ${g.rows > 1 ? o.len(o.t('spots_row_gap'), g.gapZ, v => o.set(withRowGap(o.f, v)), 0.05, 0.05) : nothing}
        </div>
        <div class="fp3d-wall-all">
            <span>${o.t('spots_color')}</span>
            <input
                type="color"
                title=${o.t('spots_color_own')}
                aria-label=${`${o.t('spots_color')}: ${o.t('spots_color_own')}`}
                ?disabled=${!o.admin}
                .value=${own ?? '#ffd9a0'}
                @change=${(e: Event) => o.set({ glow_color: (e.target as HTMLInputElement).value })}
            />
            <button
                class="fp3d-btn"
                aria-pressed=${!own}
                title=${o.t('spots_color_light_hint')}
                ?disabled=${!o.admin}
                style=${!own ? 'outline:2px solid var(--fp3d-accent);outline-offset:1px' : ''}
                @click=${() => o.set({ glow_color: null })}
            >
                ${o.t('spots_color_light')}
            </button>
        </div>
        <div
            class="fp3d-swatches"
            role="group"
            aria-label=${o.t('spots_color')}
        >
            ${SPOT_COLORS.map(
                ([name, hex]) =>
                    html`<button
                        class="fp3d-swatch"
                        title=${o.t(name)}
                        aria-label=${o.t(name)}
                        aria-pressed=${own === hex}
                        style=${`background:${hex};${own === hex ? 'outline:2px solid var(--fp3d-accent);outline-offset:1px' : ''}`}
                        ?disabled=${!o.admin}
                        @click=${() => o.set({ glow_color: hex })}
                    ></button>`,
            )}
        </div>
        <p class="fp3d-sub">
            ${o.t('spots_total', { n: g.cols * g.rows })} ${o.t(floor ? 'spots_floor_hint' : 'spots_ceiling_hint')}
        </p>
    </div>`;
}
