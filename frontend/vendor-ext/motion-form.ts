// The editor's fields for a part of a piece of furniture that moves by a datapoint (furniture-motion.ts): the
// datapoint (a desk's height, a TV lift, a bed's head section, a door or drawer contact), which door or drawer, and
// the other direction.
import { html, nothing, type TemplateResult } from 'lit';
import { motionKind, partCount, type MotionItem } from './furniture-motion';

export type MotionPatch = Partial<Pick<MotionItem, 'motion' | 'motion_invert' | 'motion_part'>>;

export interface MotionFormOptions {
    f: MotionItem;
    admin: boolean;
    t: (key: string, vars?: Record<string, string | number>) => string;
    /** The editor's datapoint picker: its label, the value, and what to do with the one chosen ("none": none). */
    picker: (label: string, value: string | null, set: (v: string | null) => void) => unknown;
    set: (patch: MotionPatch) => void;
}

export function motionForm(o: MotionFormOptions): TemplateResult | typeof nothing {
    const kind = motionKind(o.f.type);
    if (!kind) {
        return nothing;
    }
    const on = !!o.f.motion && o.f.motion !== 'none';
    const n = partCount(o.f.type, Math.max(0.05, o.f.w), Math.max(0.005, o.f.h));
    const several = on && n > 1 && (kind === 'doors' || kind === 'drawers');
    const chosen = o.f.motion_part ?? (kind === 'drawers' ? 1 : 0);
    return html`<div class="fp3d-edge-box fp3d-motion">
        <h4>↕ ${o.t('motion_title')}</h4>
        ${o.picker(o.t(`motion_${kind}`), o.f.motion ?? null, v => o.set({ motion: v && v !== 'none' ? v : null }))}
        ${
            several
                ? html`<label class="fp3d-field fp3d-wide"
                      >${o.t(kind === 'doors' ? 'motion_which_door' : 'motion_which_drawer')}
                      <select
                          ?disabled=${!o.admin}
                          @change=${(e: Event) =>
                              o.set({ motion_part: Number((e.target as HTMLSelectElement).value) || null })}
                      >
                          ${
                              kind === 'doors'
                                  ? html`<option
                                        value="0"
                                        ?selected=${chosen === 0}
                                    >
                                        ${o.t('motion_all_doors')}
                                    </option>`
                                  : nothing
                          }
                          ${Array.from(
                              { length: n },
                              (_, i) =>
                                  html`<option
                                      value=${i + 1}
                                      ?selected=${chosen === i + 1}
                                  >
                                      ${o.t(kind === 'doors' ? 'motion_door_n' : 'motion_drawer_n', { n: i + 1 })}
                                  </option>`,
                          )}
                      </select></label
                  >`
                : nothing
        }
        ${
            on
                ? html`<label class="fp3d-check fp3d-wide"
                      ><input
                          type="checkbox"
                          .checked=${!!o.f.motion_invert}
                          ?disabled=${!o.admin}
                          @change=${(e: Event) => o.set({ motion_invert: (e.target as HTMLInputElement).checked })}
                      />
                      ${o.t('awning_invert')}</label
                  >`
                : nothing
        }
        <p class="fp3d-sub">${o.t(`motion_${kind}_hint`)}</p>
    </div>`;
}
