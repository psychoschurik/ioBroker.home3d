// The editor's list of the plan check (plan-check.ts): ⚙ Settings → 🔍 Check the plan. Floor by floor what was found,
// each entry with a button that shows it in the plan, one that repairs it where that is clear, and "Leave it".
import { html, nothing, type TemplateResult } from 'lit';
import { checkPlan, type CheckPlan, type CheckTools, type Finding, type Fix } from './plan-check';

export interface CheckFormHost {
    doc: CheckPlan & { settings: { check_ok?: string[] | null } };
    tools: CheckTools;
    admin: boolean;
    /** The language of the numbers. */
    lang: string;
    /** A text of the 3D view's i18n. */
    t(key: string, vars?: Record<string, string | number>): string;
    /** Goes to the finding in the plan. */
    show(finding: Finding): void;
    /** Repairs it (one step of undo), or opens the choice of a datapoint. */
    fix(finding: Finding): void;
    /** The findings that are to stay as they are. */
    keep(keys: string[] | null): void;
}

const FIX_TEXT: Record<Fix['do'], string> = {
    remove: 'pc_fix_remove',
    unlink: 'pc_fix_unlink',
    fit: 'pc_fix_fit',
    close: 'pc_fix_close',
    area: 'pc_fix_area',
    raise: 'pc_fix_raise',
    back: 'pc_fix_back',
    datapoint: 'pc_fix_datapoint',
};

const fixText = (fix: Fix): string => (fix.do === 'area' && !fix.area ? 'pc_fix_unlink' : FIX_TEXT[fix.do]);

/** The numbers of a finding as they are written in the language (0,35 m²). */
const numbers = (vars: Finding['vars'], lang: string): Record<string, string | number> =>
    Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === 'number' ? v.toLocaleString(lang) : v]));

export function planCheckForm(host: CheckFormHost): TemplateResult {
    const { doc, t, admin } = host;
    const all = checkPlan(doc, host.tools);
    const wanted = new Set(doc.settings.check_ok ?? []);
    const found = all.filter(f => !wanted.has(f.key));
    const kept = all.filter(f => wanted.has(f.key));
    const row = (f: Finding): TemplateResult =>
        html`<div class="fp3d-plancheck-row fp3d-plancheck-${f.level}">
            <span
                class="fp3d-plancheck-dot"
                aria-hidden="true"
                >${f.level === 'error' ? '⚠' : 'ⓘ'}</span
            >
            <span class="fp3d-plancheck-text">${t(`pc_${f.kind}`, numbers(f.vars, host.lang))}</span>
            <span class="fp3d-plancheck-buttons">
                ${
                    f.floor
                        ? html`<button
                              class="fp3d-btn"
                              @click=${() => host.show(f)}
                          >
                              ${t('pc_show')}
                          </button>`
                        : nothing
                }
                ${
                    admin && f.fix
                        ? html`<button
                              class="fp3d-btn fp3d-primary"
                              @click=${() => host.fix(f)}
                          >
                              ${t(fixText(f.fix))}
                          </button>`
                        : nothing
                }
                ${
                    admin
                        ? html`<button
                              class="fp3d-link"
                              title=${t('pc_keep_hint')}
                              @click=${() => host.keep([...kept.map(k => k.key), f.key])}
                          >
                              ${t('pc_keep')}
                          </button>`
                        : nothing
                }
            </span>
        </div>`;
    const groups: { name: string; list: Finding[] }[] = [
        ...doc.floors.map(f => ({ name: f.name, list: found.filter(x => x.floor === f.id) })),
        { name: t('pc_whole'), list: found.filter(x => x.floor === null) },
    ].filter(g => g.list.length);
    return html`<div class="fp3d-plancheck">
        <p class="fp3d-sub">${t('pc_intro')}</p>
        ${found.length ? nothing : html`<p class="fp3d-plancheck-ok">✓ ${t('pc_ok')}</p>`}
        ${groups.map(
            g =>
                html`<h4 class="fp3d-lib-head">${g.name} <span class="fp3d-lib-count">${g.list.length}</span></h4>
                    ${g.list.map(row)}`,
        )}
        ${
            kept.length
                ? html`<p class="fp3d-sub">
                      ${t('pc_kept', { n: kept.length })}
                      ${
                          admin
                              ? html`<button
                                    class="fp3d-link"
                                    @click=${() => host.keep(null)}
                                >
                                    ${t('pc_kept_show')}
                                </button>`
                              : nothing
                      }
                  </p>`
                : nothing
        }
    </div>`;
}
