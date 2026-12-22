// Plan versions in the editor (⚙ Settings → 💾 Backup): a plan version saved with a name ("Vor dem Umbau") stays until
// it is deleted, the automatic restore points beside it; each can be compared with the plan as it is now (plan-diff.ts):
// the list of what differs, floor by floor, and the old state drawn over the plan (`versionsOverlay`). The store keeps
// them (`history/*` of frontend/store.ts); patch `planVersions` in tasks.ts puts this into the editor.
import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { placeOf, type Difference, type PlanDiff, type Shape, type Vec2 } from './plan-diff';

export interface Version {
    id: string;
    revision: number;
    /** Unix time in seconds. */
    saved_at: number;
    floors: number;
    rooms: number;
    furniture: number;
    name?: string;
}

export interface VersionsHost {
    /** The versions and points, newest first; null while loading. */
    list: Version[] | null;
    /** How many automatic points stay, how many named versions there may be. */
    limits: [number, number];
    admin: boolean;
    busy: boolean;
    /** The language of the numbers and times. */
    lang: string;
    t(key: string, vars?: Record<string, string | number>): string;
    /** The name being typed for a new version. */
    name: string;
    setName(name: string): void;
    save(): void;
    /** The version whose name is being changed, and the name typed. */
    editing: { id: string; name: string } | null;
    edit(editing: { id: string; name: string } | null): void;
    rename(v: Version, name: string | null): void;
    remove(v: Version): void;
    restore(v: Version): void;
    /** The version compared with the plan (its ID), with what differs; null: none (or still loading). */
    compared: { id: string; diff: PlanDiff | null } | null;
    compare(v: Version | null): void;
    /** The floors of the plan and of the version (for the headings), by ID. */
    floorName(id: string): string;
    /** Shows the differences in the plan; with one, goes to it. */
    show(d: Difference | null): void;
}

const ICON: Record<Difference['change'], string> = {
    added: '＋',
    removed: '−',
    renamed: '✎',
    reshaped: '⤢',
    moved: '↔',
    turned: '⟳',
    changed: '⚙',
};
/** The colour group of a change, the same in the list and in the plan. */
export const TONE: Record<Difference['change'], 'new' | 'gone' | 'other'> = {
    added: 'new',
    removed: 'gone',
    renamed: 'other',
    reshaped: 'other',
    moved: 'other',
    turned: 'other',
    changed: 'other',
};

const num = (v: number, lang: string, digits = 2): string =>
    v.toLocaleString(lang, { minimumFractionDigits: 0, maximumFractionDigits: digits });
const size = (v: number | number[], lang: string): string =>
    Array.isArray(v) ? v.map(x => num(x, lang)).join(' × ') : num(v, lang);

/** What a difference is about: the room, the door, the sofa … */
export function thingText(d: Difference, t: VersionsHost['t']): string {
    switch (d.thing) {
        case 'floor':
            return t('pv_floor', { name: d.label });
        case 'room':
            return t('pv_room', { name: d.label || '?' });
        case 'wall':
            return t('pv_wall');
        case 'house':
            return t('pv_house');
        case 'energy':
            return t('pv_energy');
        default:
            return d.label;
    }
}

/** The numbers of a difference: the area, the size before and now, how far. */
export function detailText(d: Difference, lang: string, t: VersionsHost['t']): string {
    if (d.change === 'renamed' && d.was !== undefined) {
        return t('pv_was', { name: d.was || '?' });
    }
    if (d.change === 'moved' && d.by !== undefined) {
        return `${num(d.by, lang)} ${t('pv_unit_m')}`;
    }
    if (d.change === 'turned' && d.by !== undefined) {
        return `${num(d.by, lang, 0)}°`;
    }
    const unit = t(d.thing === 'room' ? 'pv_unit_m2' : 'pv_unit_m');
    if (d.before !== undefined && d.after !== undefined) {
        return `${size(d.before, lang)} → ${size(d.after, lang)} ${unit}`;
    }
    const one = d.after ?? d.before;
    return one !== undefined ? `${size(one, lang)} ${unit}` : '';
}

function when(v: Version, lang: string): string {
    return new Date(v.saved_at * 1000).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' });
}

function diffList(host: VersionsHost, diff: PlanDiff): TemplateResult {
    const { t, lang } = host;
    const [before, after] = diff.area;
    const delta = Math.round((after - before) * 10) / 10;
    const groups = new Map<string | null, Difference[]>();
    for (const d of diff.list) {
        groups.set(d.floor, [...(groups.get(d.floor) ?? []), d]);
    }
    const row = (d: Difference): TemplateResult =>
        html`<div class="fp3d-pv-diff-row">
            <span
                class="fp3d-pv-tag fp3d-pv-${TONE[d.change]}"
                title=${t(`pv_${d.change}`)}
                ><span aria-hidden="true">${ICON[d.change]}</span> ${t(`pv_${d.change}`)}</span
            >
            <span class="fp3d-pv-diff-text"
                >${thingText(d, t)}
                ${(() => {
                    const detail = detailText(d, lang, t);
                    return detail ? html`<span class="fp3d-muted">· ${detail}</span>` : nothing;
                })()}</span
            >
            ${
                d.floor && placeOf(d) && !(d.thing === 'floor' && d.change === 'removed')
                    ? html`<button
                          class="fp3d-link"
                          @click=${() => host.show(d)}
                      >
                          ${t('pv_show_one')}
                      </button>`
                    : nothing
            }
        </div>`;
    return html`<div class="fp3d-pv-diff">
        ${
            diff.list.length
                ? html`<p class="fp3d-sub">
                          ${t('pv_count', { n: diff.list.length })}
                          ${
                              before || after
                                  ? html`·
                                    ${t('pv_area', {
                                        before: num(before, lang, 1),
                                        after: num(after, lang, 1),
                                    })}${delta ? ` (${delta > 0 ? '+' : '−'}${num(Math.abs(delta), lang, 1)} ${t('pv_unit_m2')})` : ''}`
                                  : nothing
                          }
                      </p>
                      <div class="fp3d-actions">
                          <button
                              class="fp3d-btn fp3d-primary"
                              @click=${() => host.show(null)}
                          >
                              ${t('pv_show')}
                          </button>
                      </div>
                      ${[...groups].map(
                          ([floor, list]) =>
                              html`<h5 class="fp3d-pv-floor">
                                      ${floor ? host.floorName(floor) : t('pv_whole')}
                                      <span class="fp3d-lib-count">${list.length}</span>
                                  </h5>
                                  ${list.map(row)}`,
                      )}`
                : html`<p class="fp3d-plancheck-ok">✓ ${t('pv_same')}</p>`
        }
    </div>`;
}

/** The plan versions and restore points, with the comparison of one. */
export function versionsForm(host: VersionsHost): TemplateResult {
    const { t, lang, admin, list } = host;
    const [autoMax, namedMax] = host.limits;
    const named = (list ?? []).filter(v => v.name);
    const auto = (list ?? []).filter(v => !v.name);
    const row = (v: Version): TemplateResult => {
        const open = host.compared?.id === v.id;
        const editing = host.editing?.id === v.id ? host.editing : null;
        return html`<div class="fp3d-pv-row ${open ? 'fp3d-pv-open' : ''}">
                ${
                    editing
                        ? html`<input
                                  class="fp3d-pv-name"
                                  maxlength="60"
                                  .value=${editing.name}
                                  placeholder=${t('pv_name_ph')}
                                  @input=${(e: Event) =>
                                      host.edit({ id: v.id, name: (e.target as HTMLInputElement).value })}
                                  @keydown=${(e: KeyboardEvent) => {
                                      if (e.key === 'Enter') {
                                          host.rename(v, editing.name.trim() || null);
                                      } else if (e.key === 'Escape') {
                                          host.edit(null);
                                      }
                                  }}
                              />
                              <span class="fp3d-pv-buttons">
                                  <button
                                      class="fp3d-btn fp3d-primary"
                                      ?disabled=${host.busy}
                                      @click=${() => host.rename(v, editing.name.trim() || null)}
                                  >
                                      ${t('pv_ok')}
                                  </button>
                                  <button
                                      class="fp3d-link"
                                      @click=${() => host.edit(null)}
                                  >
                                      ${t('pv_cancel')}
                                  </button>
                              </span>`
                        : html`<span class="fp3d-pv-text">
                                  ${v.name ? html`<b>📌 ${v.name}</b> · ` : nothing}${when(v, lang)}
                                  <span class="fp3d-muted"
                                      >· ${t('backup_summary', { rooms: v.rooms, furniture: v.furniture })}</span
                                  >
                              </span>
                              <span class="fp3d-pv-buttons">
                                  <button
                                      class="fp3d-link"
                                      aria-pressed=${open ? 'true' : 'false'}
                                      @click=${() => host.compare(open ? null : v)}
                                  >
                                      ${t(open ? 'pv_compare_end' : 'pv_compare')}
                                  </button>
                                  ${
                                      admin
                                          ? html`<button
                                                    class="fp3d-link"
                                                    ?disabled=${host.busy}
                                                    @click=${() => host.restore(v)}
                                                >
                                                    ${t('backup_restore')}
                                                </button>
                                                <button
                                                    class="fp3d-link"
                                                    title=${t(v.name ? 'pv_rename' : 'pv_keep')}
                                                    aria-label=${t(v.name ? 'pv_rename' : 'pv_keep')}
                                                    ?disabled=${host.busy || (!v.name && named.length >= namedMax)}
                                                    @click=${() => host.edit({ id: v.id, name: v.name ?? '' })}
                                                >
                                                    ${v.name ? '✎' : '📌'}
                                                </button>
                                                ${
                                                    v.name
                                                        ? html`<button
                                                              class="fp3d-link"
                                                              title=${t('pv_delete')}
                                                              aria-label=${t('pv_delete')}
                                                              ?disabled=${host.busy}
                                                              @click=${() => host.remove(v)}
                                                          >
                                                              ✕
                                                          </button>`
                                                        : nothing
                                                }`
                                          : nothing
                                  }
                              </span>`
                }
            </div>
            ${
                open
                    ? host.compared?.diff
                        ? diffList(host, host.compared.diff)
                        : html`<p class="fp3d-sub">${t('loading')}</p>`
                    : nothing
            }`;
    };
    return html`<div class="fp3d-pv">
        <h4 class="fp3d-lib-head">${t('pv_title')}</h4>
        <p class="fp3d-sub">${t('pv_intro', { max: namedMax })}</p>
        ${
            admin
                ? html`<div class="fp3d-pv-new">
                      <input
                          class="fp3d-pv-name"
                          maxlength="60"
                          .value=${host.name}
                          placeholder=${t('pv_name_ph')}
                          @input=${(e: Event) => host.setName((e.target as HTMLInputElement).value)}
                          @keydown=${(e: KeyboardEvent) => {
                              if (e.key === 'Enter' && host.name.trim()) {
                                  host.save();
                              }
                          }}
                      />
                      <button
                          class="fp3d-btn fp3d-primary"
                          ?disabled=${host.busy || !host.name.trim() || named.length >= namedMax}
                          @click=${() => host.save()}
                      >
                          📌 ${t('pv_save')}
                      </button>
                  </div>`
                : nothing
        }
        ${
            list === null
                ? html`<p class="fp3d-sub">${t('loading')}</p>`
                : named.length
                  ? named.map(row)
                  : html`<p class="fp3d-sub">${t('pv_none')}</p>`
        }
        <h4 class="fp3d-lib-head">${t('backup_history')}</h4>
        <p class="fp3d-sub">${t('pv_auto_hint', { max: autoMax })}</p>
        ${list === null ? nothing : auto.length ? auto.map(row) : html`<p class="fp3d-sub">${t('pv_none')}</p>`}
    </div>`;
}

/** The bar over the plan while the old state is drawn: what it is compared with, the colours, back and end. */
export function versionsBar(t: VersionsHost['t'], name: string, back: () => void, end: () => void): TemplateResult {
    return html`<div
        class="fp3d-pv-bar"
        role="status"
    >
        <b>${t('pv_bar', { name })}</b>
        <span class="fp3d-pv-tag fp3d-pv-new">${t('pv_added')}</span>
        <span class="fp3d-pv-tag fp3d-pv-gone">${t('pv_removed')}</span>
        <span class="fp3d-pv-tag fp3d-pv-other">${t('pv_other')}</span>
        <button
            class="fp3d-btn fp3d-primary"
            @click=${back}
        >
            ${t('pv_back')}
        </button>
        <button
            class="fp3d-btn"
            @click=${end}
        >
            ${t('pv_end')}
        </button>
    </div>`;
}

/**
 * The old state over the plan, for one floor: what is gone dashed in red, what is new in green, what changed in
 * violet (dashed where it was, a line to where it is now); `focus` (a difference's key) drawn stronger.
 */
export function versionsOverlay(
    diff: PlanDiff,
    floor: string | undefined,
    toScreen: (p: Vec2) => Vec2,
    scale: number,
    focus: string | null,
): SVGTemplateResult | typeof nothing {
    const list = diff.list.filter(d => d.floor === floor);
    if (!floor || !list.length) {
        return nothing;
    }
    const draw = (s: Shape, cls: string): SVGTemplateResult => {
        switch (s.kind) {
            case 'poly':
                return svg`<polygon class=${cls} points=${s.points.map(p => toScreen(p).join(',')).join(' ')} />`;
            case 'line': {
                const [x1, y1] = toScreen(s.a);
                const [x2, y2] = toScreen(s.b);
                return svg`<line class=${`${cls} fp3d-pv-thick`} x1=${x1} y1=${y1} x2=${x2} y2=${y2} />`;
            }
            case 'box': {
                const [x, y] = toScreen([s.x, s.z]);
                const w = Math.max(s.w * scale, 4);
                const h = Math.max(s.d * scale, 4);
                return svg`<rect class=${cls} x=${-w / 2} y=${-h / 2} width=${w} height=${h} transform="translate(${x} ${y}) rotate(${s.rotation})" />`;
            }
            case 'dot': {
                const [x, y] = toScreen([s.x, s.z]);
                return svg`<circle class=${cls} cx=${x} cy=${y} r="9" />`;
            }
        }
    };
    const centre = (s: Shape): Vec2 =>
        s.kind === 'poly'
            ? toScreen([
                  s.points.reduce((a, p) => a + p[0], 0) / (s.points.length || 1),
                  s.points.reduce((a, p) => a + p[1], 0) / (s.points.length || 1),
              ])
            : s.kind === 'line'
              ? toScreen([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2])
              : toScreen([s.x, s.z]);
    // the areas first, the small things over them; the one looked at last
    const order = (d: Difference): number =>
        (d.key === focus ? 10 : 0) + (d.thing === 'room' || d.thing === 'outdoor' ? 0 : 1);
    return svg`<g class="fp3d-pv-layer" pointer-events="none">${[...list]
        .sort((a, b) => order(a) - order(b))
        .map(d => {
            const tone = TONE[d.change];
            const strong = d.key === focus ? ' fp3d-pv-focus' : '';
            const parts: SVGTemplateResult[] = [];
            if (d.old && tone !== 'new') {
                parts.push(draw(d.old, `fp3d-pv-shape fp3d-pv-${tone} fp3d-pv-was${strong}`));
            }
            if (d.now && tone !== 'gone') {
                parts.push(draw(d.now, `fp3d-pv-shape fp3d-pv-${tone} fp3d-pv-is${strong}`));
            }
            if (d.old && d.now && (d.change === 'moved' || d.change === 'turned' || d.change === 'reshaped')) {
                const [x1, y1] = centre(d.old);
                const [x2, y2] = centre(d.now);
                if (Math.hypot(x2 - x1, y2 - y1) > 3) {
                    parts.push(svg`<line class="fp3d-pv-path" x1=${x1} y1=${y1} x2=${x2} y2=${y2} />`);
                }
            }
            return parts;
        })}</g>`;
}
