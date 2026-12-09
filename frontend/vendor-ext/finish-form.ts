// The editor's fields for a piece of furniture's colour and material (finish.ts): per group it is drawn with (cover or
// front, wood, light parts, metal) a row of materials and a colour of one's own, like the wall colours.
import { html, nothing, type TemplateResult } from 'lit';
import { cleanFinish, FINISH_DEFAULTS, FINISH_PRESETS, type Finish, type FinishGroup } from './finish';

export interface FinishFormOptions {
    finish: Finish | null | undefined;
    /** The groups the item is drawn with (the others would change nothing). */
    groups: readonly FinishGroup[];
    admin: boolean;
    t: (key: string) => string;
    /** The new finish (null: none). */
    set: (finish: Finish | null) => void;
}

export function finishForm(o: FinishFormOptions): TemplateResult | typeof nothing {
    if (!o.groups.length) {
        return nothing;
    }
    const now: Finish = o.finish ?? {};
    const put = (g: FinishGroup, hex: string | null): void => o.set(cleanFinish({ ...now, [g]: hex }));
    return html`<div class="fp3d-edge-box fp3d-finish">
        <h4>🎨 ${o.t('finish_title')}</h4>
        ${o.groups.map(g => {
            const own = now[g] ?? null;
            return html`<div class="fp3d-wall-all">
                    <span>${o.t(`finish_${g}`)}</span>
                    <input
                        type="color"
                        title=${o.t('finish_own')}
                        aria-label=${`${o.t(`finish_${g}`)}: ${o.t('finish_own')}`}
                        ?disabled=${!o.admin}
                        .value=${own ?? FINISH_DEFAULTS[g]}
                        @change=${(e: Event) => put(g, (e.target as HTMLInputElement).value)}
                    />
                    ${
                        o.admin && own
                            ? html`<button
                                  class="fp3d-btn"
                                  title=${o.t('color_reset')}
                                  @click=${() => put(g, null)}
                              >
                                  ↺
                              </button>`
                            : nothing
                    }
                </div>
                <div
                    class="fp3d-swatches"
                    role="group"
                    aria-label=${o.t(`finish_${g}`)}
                >
                    ${FINISH_PRESETS[g].map(
                        ([name, hex]) =>
                            html`<button
                                class="fp3d-swatch"
                                title=${o.t(`finish_${name}`)}
                                aria-label=${o.t(`finish_${name}`)}
                                aria-pressed=${own === hex}
                                style=${`background:${hex};${own === hex ? 'outline:2px solid var(--fp3d-accent);outline-offset:1px' : ''}`}
                                ?disabled=${!o.admin}
                                @click=${() => put(g, hex)}
                            ></button>`,
                    )}
                </div>`;
        })}
        <p class="fp3d-sub">${o.t('finish_hint')}</p>
    </div>`;
}
