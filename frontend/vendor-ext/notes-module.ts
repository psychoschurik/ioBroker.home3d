// The notes in 3D (furniture type "note"): a pin at each, yellow, from the day it is due on orange with its title (then
// also over the whole house), and the window a tap opens: the text, the photo, when it is due and "Erledigt". A module
// built into this page, registered in modules.ts beside the pool's (patch `houseNotes` in tasks.ts).
import { dateText, dayOf, daysUntil, isDue, NOTE_TYPE, noteTitle, periodText, whenText, type NoteData } from './notes';

interface Item {
    id: string;
    type: string;
    x: number;
    z: number;
    name?: string | null;
    note?: NoteData | null;
}

/** What the module needs of the 3D view. */
export interface NoteHost {
    building(): { floors: { id: string; furniture: Item[] }[] } | null;
    language(): string;
    /** The user may change the plan, and it is not the past that is shown. */
    canEdit(): boolean;
    /** The URL of a stored image, null until it is loaded (then the window is drawn again). */
    imageUrl(id: string): string | null;
    t(key: string, vars?: Record<string, string | number>): string;
    noteDone(id: string): void;
}

/** A push pin as a line icon (24 × 24). */
const PIN = 'M12 16v6M8 3h8l-1 6.5 3 3.5v3H6v-3l3-3.5L8 3z';
const ORANGE: [number, number, number] = [1, 0.55, 0.16];

/** The ID of a note's pin among the 3D view's symbols: the search and "Was ist los?" fly to it by this. */
export const notePin = (id: string): string => `module:note:${id}`;

const notes = (host: NoteHost): { floorId: string; item: Item }[] =>
    (host.building()?.floors ?? []).flatMap(f =>
        f.furniture.filter(item => item.type === NOTE_TYPE).map(item => ({ floorId: f.id, item })),
    );

function scene(host: NoteHost): unknown[] {
    const today = dayOf(new Date());
    return notes(host).map(({ floorId, item }) => {
        const title = noteTitle(item) || host.t('furn_note');
        const due = isDue(item.note, today);
        const days = daysUntil(item.note?.due, today);
        return {
            kind: 'marker',
            id: `note:${item.id}`,
            floorId,
            furnitureId: item.id,
            path: PIN,
            text: due ? title : '',
            name: days === null ? title : `${title} · ${whenText(days, host.language())}`,
            color: ORANGE,
            active: due,
            popup: `note:${item.id}`,
        };
    });
}

function sections(host: NoteHost, item: Item): unknown[] {
    const { text, due, every, done, photo } = item.note ?? {};
    const lang = host.language();
    const out: unknown[] = [];
    const src = photo ? host.imageUrl(photo) : null;
    if (src) {
        out.push({ kind: 'image', src });
    }
    // without a name its first line is the title already
    const body = item.name?.trim() ? text : text?.trim().split('\n').slice(1).join('\n');
    if (body?.trim()) {
        out.push({ kind: 'text', text: body.trim() });
    }
    // when it is due, how often it comes back and when it was done: one paragraph, a line each
    const facts: string[] = [];
    const days = daysUntil(due, dayOf(new Date()));
    if (days !== null) {
        facts.push(host.t('note_due_when', { when: `${dateText(due, lang)} (${whenText(days, lang)})` }));
    }
    const period = periodText(every, lang);
    if (period) {
        facts.push(host.t('note_repeats', { period }));
    }
    if (dateText(done, lang)) {
        facts.push(host.t('note_last', { date: dateText(done, lang) }));
    }
    if (facts.length) {
        out.push({ kind: 'text', text: facts.join('\n') });
    }
    if ((days !== null || period) && host.canEdit()) {
        out.push({
            kind: 'form',
            id: 'done',
            open: false,
            button: `✓ ${host.t('note_done')}`,
            onOpen: () => host.noteDone(item.id),
            onCancel: () => undefined,
            fields: [],
            submit: '',
            onSubmit: () => undefined,
        });
    }
    return out;
}

function popups(host: NoteHost): unknown[] {
    return notes(host).map(({ item }) => ({
        id: `note:${item.id}`,
        icon: '📌',
        title: noteTitle(item) || host.t('furn_note'),
        // asked only for the window that is open: a photo is loaded then
        get sections() {
            return sections(host, item);
        },
    }));
}

/** The module as the 3D frontend's module interface wants it. */
export const notesModule = { api: 1, id: 'home3d.notes', scene, popups };
