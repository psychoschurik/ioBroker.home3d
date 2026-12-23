// 3D print in the editor: ⚙ Settings → 🧊 3D print sets the scale, the layout and what goes along, shows the size of
// the model and saves it as an STL file (stl-data.ts). Patch `stlExport` in tasks.ts puts this into the editor.
import { html, nothing, type TemplateResult } from 'lit';
import { STL_GAUGES, STL_SCALES, stlWarnings, type StlModel, type StlOptions } from './stl-data';

type T = (key: string, vars?: Record<string, string | number>) => string;

export interface StlFormHost {
    t: T;
    lang: string;
    opts: StlOptions;
    set(change: Partial<StlOptions>): void;
    /** The floors with rooms, lowest first. */
    floors: { id: string; name: string }[];
    hasRoof: boolean;
    /** null: being worked out. */
    model: StlModel | null;
    /** The inner walls' thickness (m). */
    innerWall: number;
    download(): void;
}

const check = (label: string, on: boolean, set: (on: boolean) => void): TemplateResult =>
    html`<label class="fp3d-check fp3d-wide"
        ><input
            type="checkbox"
            .checked=${on}
            @change=${(e: Event) => set((e.target as HTMLInputElement).checked)}
        />
        ${label}</label
    >`;

export function stlForm(host: StlFormHost): TemplateResult {
    const { t, opts, model } = host;
    const num = new Intl.NumberFormat(host.lang, { maximumFractionDigits: 0 });
    const warn = model?.count ? stlWarnings(model, host.innerWall, opts.scale) : null;
    const chip = (on: boolean, label: string, click: () => void): TemplateResult =>
        html`<button
            class="fp3d-chip ${on ? 'fp3d-on' : ''}"
            @click=${click}
        >
            ${label}
        </button>`;
    return html`<section class="fp3d-stl">
        <p class="fp3d-sub">${t('stl_intro')}</p>
        <h4 class="fp3d-la-floor">${t('stl_scale')}</h4>
        <div class="fp3d-sun-days">
            ${STL_SCALES.map(s =>
                chip(opts.scale === s, `1:${s}${STL_GAUGES[s] ? ` (${STL_GAUGES[s]})` : ''}`, () =>
                    host.set({ scale: s }),
                ),
            )}
        </div>
        <h4 class="fp3d-la-floor">${t('stl_layout')}</h4>
        <div class="fp3d-sun-days">
            ${chip(opts.layout === 'house', t('stl_house'), () => host.set({ layout: 'house' }))}
            ${chip(opts.layout === 'floors', t('stl_floors'), () => host.set({ layout: 'floors' }))}
        </div>
        <div class="fp3d-stl-checks">
            ${host.hasRoof ? check(t('stl_roof'), opts.roof, on => host.set({ roof: on })) : nothing}
            ${check(t('stl_furniture'), opts.furniture, on => host.set({ furniture: on }))}
            ${check(t('stl_outdoor'), opts.outdoor, on => host.set({ outdoor: on }))}
        </div>
        ${
            host.floors.length > 1
                ? html`<h4 class="fp3d-la-floor">${t('stl_floors_pick')}</h4>
                      <div class="fp3d-stl-checks">
                          ${host.floors.map(f =>
                              check(f.name, !opts.skip.includes(f.id), on =>
                                  host.set({ skip: on ? opts.skip.filter(id => id !== f.id) : [...opts.skip, f.id] }),
                              ),
                          )}
                      </div>`
                : nothing
        }
        <p class="fp3d-stl-size">
            ${
                !model
                    ? t('stl_working')
                    : !model.count
                      ? t('stl_empty')
                      : t('stl_size', {
                            w: num.format(model.size[0]),
                            d: num.format(model.size[1]),
                            h: num.format(model.size[2]),
                            n: num.format(model.count),
                        })
            }
        </p>
        ${warn?.big ? html`<p class="fp3d-warn">${t('stl_big')}</p>` : nothing}
        ${
            warn?.thin != null
                ? html`<p class="fp3d-warn">
                      ${t('stl_thin', { mm: new Intl.NumberFormat(host.lang, { maximumFractionDigits: 1 }).format(warn.thin) })}
                  </p>`
                : nothing
        }
        <div class="fp3d-actions">
            <button
                class="fp3d-btn fp3d-primary"
                ?disabled=${!model?.count}
                @click=${() => host.download()}
            >
                ⬇ ${t('stl_download')}
            </button>
        </div>
        <p class="fp3d-sub">${t('stl_hint')}</p>
    </section>`;
}
