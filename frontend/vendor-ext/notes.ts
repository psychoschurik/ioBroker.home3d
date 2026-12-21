// Notes in the house (furniture type "note"): a pin at a place with a text, a photo and, where it is a task, the day it
// is due and how often it comes back. Pure: when a note is due, what "Erledigt" makes of it and how it reads. The 3D
// view (notes-module.ts), the editor (note-form.ts), "Was ist los?" and the process (src/notes.ts) all ask here.

export const NOTE_TYPE = 'note';
/** The longest text of a note. */
export const NOTE_MAX = 2000;
/** The longest title: a note without a name takes the first line of its text. */
const TITLE_MAX = 60;

/** What a note holds, the field `note` of its item in the plan. Days are local: "2026-12-24". */
export interface NoteData {
    text?: string;
    due?: string | null;
    /** A task that comes back: "2w", "6m", "1y" (days, weeks, months, years). */
    every?: string | null;
    /** The day it was last done. */
    done?: string | null;
    /** The ID of its photo among the plan's images. */
    photo?: string | null;
}

export type Unit = 'd' | 'w' | 'm' | 'y';
export const UNITS: readonly Unit[] = ['d', 'w', 'm', 'y'];

interface NoteItem {
    id: string;
    type: string;
    x: number;
    z: number;
    name?: string | null;
    note?: NoteData | null;
}
interface NoteFloor {
    id: string;
    rooms?: { id: string; name?: string; points: [number, number][] }[];
    furniture?: NoteItem[];
}

const two = (n: number): string => String(n).padStart(2, '0');

/** The local day of a moment. */
export function dayOf(at: Date): string {
    return `${String(at.getFullYear()).padStart(4, '0')}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** Noon of a day: a change of the clocks never moves it to another day. Null: no such day. */
function noonOf(day: unknown): Date | null {
    const m = typeof day === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
    if (!m) {
        return null;
    }
    const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    return dayOf(at) === day ? at : null;
}

/** The day as it is kept, null when it is none ("2026-02-31", an empty field). */
export const validDay = (day: unknown): string | null => (noonOf(day) ? (day as string) : null);

/** Days from today to a day: 0 today, negative when it has passed; null without a day. */
export function daysUntil(day: string | null | undefined, today: string): number | null {
    const a = noonOf(day);
    const b = noonOf(today);
    return a && b ? Math.round((a.getTime() - b.getTime()) / 86400_000) : null;
}

/** Whether something is to be done: from its day on, until it is done. */
export function isDue(note: NoteData | null | undefined, today: string): boolean {
    const days = daysUntil(note?.due, today);
    return days !== null && days <= 0;
}

/** Milliseconds to the next local day (a little into it). */
export function untilTomorrow(now: Date): number {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    return Math.max(1000, next.getTime() - now.getTime());
}

/** How often a task comes back; null: once. */
export function periodOf(every: unknown): { n: number; unit: Unit } | null {
    const m = typeof every === 'string' ? /^([1-9]\d{0,2})([dwmy])$/.exec(every) : null;
    return m ? { n: Number(m[1]), unit: m[2] as Unit } : null;
}

/** The day one period later; the 31st becomes the last day of a shorter month. */
export function addPeriod(day: string, every: string): string | null {
    const at = noonOf(day);
    const p = periodOf(every);
    if (!at || !p) {
        return null;
    }
    if (p.unit === 'd' || p.unit === 'w') {
        at.setDate(at.getDate() + p.n * (p.unit === 'w' ? 7 : 1));
        return dayOf(at);
    }
    const months = p.n * (p.unit === 'y' ? 12 : 1);
    const last = new Date(at.getFullYear(), at.getMonth() + months + 1, 0, 12);
    last.setDate(Math.min(at.getDate(), last.getDate()));
    return dayOf(last);
}

/** The note once it is done today: a repeating one is due again a period from today, any other no more. */
export function noteDone(note: NoteData | null | undefined, today: string): NoteData {
    return { ...note, done: today, due: note?.every ? addPeriod(today, note.every) : null };
}

/** What a note is called: its name, else the first line of its text; empty for an empty note. */
export function noteTitle(item: Pick<NoteItem, 'name' | 'note'>): string {
    const line =
        item.name?.trim() ||
        (item.note?.text ?? '')
            .split('\n')
            .map(l => l.trim())
            .find(Boolean) ||
        '';
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line;
}

export interface PlacedNote {
    id: string;
    floorId: string;
    room: { id: string; name: string } | null;
    title: string;
    note: NoteData;
    x: number;
    z: number;
}

/** The notes of a plan with the room they are in. */
export function notesOf(
    building: { floors: NoteFloor[] },
    inside: (p: [number, number], points: [number, number][]) => boolean,
): PlacedNote[] {
    const out: PlacedNote[] = [];
    for (const floor of building.floors) {
        for (const f of floor.furniture ?? []) {
            if (f.type !== NOTE_TYPE) {
                continue;
            }
            const room = (floor.rooms ?? []).find(r => r.points?.length >= 3 && inside([f.x, f.z], r.points));
            out.push({
                id: f.id,
                floorId: floor.id,
                room: room ? { id: room.id, name: room.name ?? '' } : null,
                title: noteTitle(f),
                note: f.note ?? {},
                x: f.x,
                z: f.z,
            });
        }
    }
    return out;
}

/** The notes that are due, the longest overdue first. */
export function dueNotes(notes: readonly PlacedNote[], today: string): PlacedNote[] {
    return notes
        .filter(n => isDue(n.note, today))
        .sort((a, b) => a.note.due!.localeCompare(b.note.due!) || a.title.localeCompare(b.title));
}

/** "heute", "in 5 Tagen", "vor 3 Tagen"; from two months on in months. */
export function whenText(days: number, language: string): string {
    const f = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    return Math.abs(days) < 60 ? f.format(days, 'day') : f.format(Math.round(days / 30.44), 'month');
}

const UNIT_NAME = { d: 'day', w: 'week', m: 'month', y: 'year' } as const;

/** "6 Monate"; empty for once. */
export function periodText(every: unknown, language: string): string {
    const p = periodOf(every);
    return p
        ? new Intl.NumberFormat(language, { style: 'unit', unit: UNIT_NAME[p.unit], unitDisplay: 'long' }).format(p.n)
        : '';
}

/** "24.12.2026". */
export function dateText(day: string | null | undefined, language: string): string {
    return noonOf(day)?.toLocaleDateString(language, { day: '2-digit', month: '2-digit', year: 'numeric' }) ?? '';
}
