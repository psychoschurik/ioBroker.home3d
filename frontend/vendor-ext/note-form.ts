// The editor's fields of a note (furniture type "note"): its text, the day it is due, how often it comes back, when it
// was last done and a photo. Patch `houseNotes` in tasks.ts puts them into the form of the item.
import { html, nothing, type TemplateResult } from 'lit';
import { dayOf, NOTE_MAX, noteDone, periodOf, UNITS, validDay, type NoteData, type Unit } from './notes';

/** What the form needs of the editor. */
export interface NoteFormHost {
    admin: boolean;
    /** A text of the 3D view's i18n. */
    t(key: string): string;
    update(note: NoteData): void;
    /** The URL of a stored image, null until it is loaded. */
    photo(id: string): string | null;
    /** Stores the pictures of a file field and gives their IDs. */
    upload(e: Event, done: (ids: string[]) => void): void;
}

export function noteForm(note: NoteData, host: NoteFormHost): TemplateResult {
    const { admin, t } = host;
    const period = periodOf(note.every);
    const set = (patch: NoteData): void => host.update({ ...note, ...patch });
    const value = (e: Event): string => (e.target as HTMLInputElement).value;
    const every = (n: number, unit: Unit): void =>
        set({ every: n >= 1 ? `${Math.min(999, Math.round(n))}${unit}` : null });
    const src = note.photo ? host.photo(note.photo) : null;
    return html`<div class="fp3d-form">
        <label class="fp3d-field fp3d-wide"
            >${t('note_text')}
            <textarea
                class="fp3d-note-text"
                rows="4"
                maxlength=${NOTE_MAX}
                placeholder=${t('note_text_example')}
                ?disabled=${!admin}
                .value=${note.text ?? ''}
                @change=${(e: Event) => set({ text: value(e).trim() })}
            ></textarea>
        </label>
        <label class="fp3d-field"
            >${t('note_due')}
            <input
                type="date"
                ?disabled=${!admin}
                .value=${note.due ?? ''}
                @change=${(e: Event) => set({ due: validDay(value(e)) })}
            />
        </label>
        <label class="fp3d-field"
            >${t('note_done_on')}
            <input
                type="date"
                ?disabled=${!admin}
                .value=${note.done ?? ''}
                @change=${(e: Event) => set({ done: validDay(value(e)) })}
            />
        </label>
        <label class="fp3d-field"
            >${t('note_every')}
            <input
                type="number"
                min="1"
                max="999"
                step="1"
                placeholder=${t('note_once')}
                ?disabled=${!admin}
                .value=${period ? String(period.n) : ''}
                @change=${(e: Event) => every(Number(value(e)), period?.unit ?? 'm')}
            />
        </label>
        <label class="fp3d-field"
            >&nbsp;
            <select
                aria-label=${t('note_every')}
                ?disabled=${!admin || !period}
                @change=${(e: Event) => period && every(period.n, value(e) as Unit)}
            >
                ${UNITS.map(
                    u =>
                        html`<option
                            value=${u}
                            ?selected=${u === (period?.unit ?? 'm')}
                        >
                            ${t(`note_unit_${u}`)}
                        </option>`,
                )}
            </select>
        </label>
        ${
            admin && (note.due || period)
                ? html`<button
                      class="fp3d-btn fp3d-field-btn"
                      @click=${() => host.update(noteDone(note, dayOf(new Date())))}
                  >
                      ✓ ${t('note_done')}
                  </button>`
                : nothing
        }
        ${
            src
                ? html`<img
                      class="fp3d-note-photo fp3d-wide"
                      src=${src}
                      alt=""
                  />`
                : nothing
        }
        ${
            admin
                ? html`<div class="fp3d-actions fp3d-wide">
                      <label class="fp3d-btn fp3d-upload fp3d-note-upload"
                          >📷 ${t(note.photo ? 'note_photo_other' : 'note_photo_add')}<input
                              type="file"
                              accept="image/*"
                              hidden
                              @change=${(e: Event) => host.upload(e, ids => ids.length && set({ photo: ids[0] }))}
                      /></label>
                      ${
                          note.photo
                              ? html`<button
                                    class="fp3d-btn"
                                    @click=${() => set({ photo: null })}
                                >
                                    ✕ ${t('note_photo_del')}
                                </button>`
                              : nothing
                      }
                  </div>`
                : nothing
        }
        <p class="fp3d-sub fp3d-wide">${t('note_hint')}</p>
    </div>`;
}
